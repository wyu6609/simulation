import {test,expect} from '@playwright/test'

test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
test.beforeEach(async({page})=>{
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({json:{current:{weather_code:0,temperature_2m:60,cloud_cover:10}}}))
  await page.route('https://www.yuwilliam.com/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Portfolio</title><h1>William Yu</h1>'}))
})
const ready={timeout:90000}
async function enter(page){
  await page.goto('./?quality=low&view=garage',{waitUntil:'domcontentloaded'})
  await expect(page.locator('#floor')).toHaveText('B1',ready)
  await expect(page.locator('#pose')).toHaveAccessibleName('Return to Apartment Desk',ready)
}
function record(page,corrupt=false){
  return page.evaluate(corrupt=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('simulation-geometry',1)
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      if(!db.objectStoreNames.contains('models')){db.close();resolve(null);return}
      const tx=db.transaction('models',corrupt?'readwrite':'readonly')
      const store=tx.objectStore('models'),get=store.get('garage-low-lod')
      let result=null
      get.onsuccess=()=>{
        const record=get.result
        if(!record)return
        const entries=record.data
        const entry=entries.find(e=>e.indices&&e.vertices<65535)
        if(!entry)return
        if(corrupt){
          if(corrupt==='signature')entry.signature='valid record with unrelated source layout'
          else entry.indices[0]=entry.vertices
          store.put(record,'garage-low-lod')
        }
        result={entries:entries.length,bytes:entries.reduce((n,e)=>n+(e.indices?.byteLength??0)+(e.offsets?.byteLength??0),0),
          valid:entry.indices[0]<entry.vertices,signature:entry.signature}
      }
      tx.oncomplete=()=>{db.close();resolve(result)}
      tx.onerror=()=>{db.close();reject(tx.error)}
    }
  }),corrupt)
}
test('Low B1 stores compact render-only indices across reload and repairs invalid cached data',async({page})=>{
  test.setTimeout(240000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    // Force the B1 cache read to complete after the original 80 ms deadline
    // but before the scene needs it. Only delay the game's first read.
    if(sessionStorage.getItem('test:delayGarageCache')) {
      let held=false, delayed=false
      const raf=window.requestAnimationFrame
      window.requestAnimationFrame=function(cb) {
        if(!held && document.querySelector('#loadingStage')?.textContent==='Building the parking bay') {
          held=true
          return raf.call(this,t=>setTimeout(()=>cb(t),240))
        }
        return raf.call(this,cb)
      }
      const get=IDBObjectStore.prototype.get
      const event=Object.getOwnPropertyDescriptor(IDBRequest.prototype,'onsuccess')
      IDBObjectStore.prototype.get=function(key) {
        const request=get.call(this,key)
        if(key==='garage-low-lod' && !delayed) {
          delayed=true
          Object.defineProperty(request,'onsuccess',{set(fn) {
            event.set.call(this,e=>setTimeout(()=>fn.call(this,e),140))
          }})
        }
        return request
      }
    }
    window.garageWrites=0
    const put=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,key){
      if(key==='garage-low-lod')window.garageWrites++
      return put.call(this,value,key)
    }
  })
  await enter(page)
  if(!await record(page))await enter(page)
  await expect.poll(()=>record(page),{timeout:10000}).toMatchObject({valid:true})
  const before=await record(page)
  expect(before.entries).toBeGreaterThan(20)
  expect(before.bytes).toBeLessThan(4*1024*1024)
  await enter(page)
  expect(await page.evaluate(()=>window.garageWrites)).toBe(0)
  expect(await record(page)).toEqual(before)
  expect((await record(page,true)).valid).toBe(false)
  await page.evaluate(()=>sessionStorage.setItem('test:delayGarageCache','1'))
  await enter(page)
  await expect.poll(()=>record(page),{timeout:10000}).toEqual(before)
  // An otherwise valid record can belong to a different source layout.
  // Repair it too, without rewriting ordinary cache hits on every visit.
  await page.evaluate(()=>sessionStorage.removeItem('test:delayGarageCache'))
  const mismatch=await record(page,'signature')
  expect(mismatch.valid).toBe(true)
  expect(mismatch.signature).not.toBe(before.signature)
  await enter(page)
  await expect.poll(()=>record(page),{timeout:10000}).toEqual(before)
  expect(await page.evaluate(()=>window.garageWrites)).toBe(1)
  await enter(page)
  expect(await page.evaluate(()=>window.garageWrites)).toBe(0)
  await page.locator('#pose').tap()
  await expect(page.locator('#floor')).toHaveText('Floor 38',ready)
  expect(errors).toEqual([])
})
test('B1 and apartment remain usable when storage is unavailable',async({page})=>{
  test.setTimeout(120000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{Object.defineProperty(indexedDB,'open',{value(){throw Error('storage denied')}})})
  await enter(page)
  await page.locator('#pose').tap()
  await expect(page.locator('#floor')).toHaveText('Floor 38',ready)
  expect(errors).toEqual([])
})
