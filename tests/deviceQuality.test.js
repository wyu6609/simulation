import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendGraphics } from '../src/deviceQuality.js'

const phone = {
  touch:true, dpr:3, screenWidth:440, screenHeight:956, cores:4,
  maxTexture:8192, maxRenderbuffer:8192, hdr:true, maxTouchPoints:5,
  userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile Safari/604.1',
}
const tier = hints => recommendGraphics(hints).tier

test('privacy-limited modern large iPhone is eligible for High on Safari and iOS Chrome', () => {
  for (const userAgent of [phone.userAgent, phone.userAgent.replace('Version/26.0','CriOS/142.0')]) {
    for (const cores of [undefined,4,6]) {
      const result = recommendGraphics({...phone,userAgent,cores})
      assert.equal(result.tier,3)
      assert.equal(result.ceiling,3)
      assert.equal(result.reason,'strong-apple-capabilities')
      assert.equal(tier({...phone,userAgent,cores,screenWidth:956,screenHeight:440}),3)
    }
  }
})

test('older and smaller Apple devices start Medium instead of being permanently capped by privacy hints', () => {
  const older = {...phone,screenWidth:375,screenHeight:812,userAgent:phone.userAgent.replace('26_0','16_7')}
  assert.equal(tier(older),2)
  assert.equal(recommendGraphics(older).ceiling,3)
  assert.equal(tier({...phone,screenWidth:390,screenHeight:844}),2)
  assert.equal(tier({...phone,cores:2}),2)
  assert.equal(tier({...phone,maxTexture:undefined,maxRenderbuffer:undefined}),2)
})

test('iPad desktop user agent is recognized without assuming every large tablet has a fast GPU', () => {
  const tablet = {...phone,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    platform:'MacIntel',dpr:2,screenWidth:1024,screenHeight:1366,maxTexture:16384,maxRenderbuffer:16384}
  assert.equal(tier({...tablet,cores:8}),3)
  assert.equal(tier({...tablet,cores:4}),2)
  assert.equal(recommendGraphics({...tablet,cores:4}).ceiling,3)
  assert.equal(tier({...tablet,cores:8,touch:false,maxTouchPoints:0}),3)
})

test('real graphics limits and explicitly low memory still protect weak hardware', () => {
  assert.equal(tier({...phone,hdr:false}),1)
  assert.equal(recommendGraphics({...phone,hdr:false}).maximum,1)
  assert.equal(recommendGraphics({...phone,hdr:false}).ceiling,1)
  assert.equal(tier({...phone,maxRenderbuffer:4096}),0)
  assert.equal(tier({...phone,memory:2}),0)
  const android = {touch:true,cores:8,memory:4,dpr:2,maxTexture:8192,maxRenderbuffer:8192,userAgent:'Android'}
  assert.equal(tier(android),0)
  assert.equal(recommendGraphics(android).ceiling,1)
  assert.equal(tier({...android,cores:4,memory:2}),0)
  assert.equal(tier({touch:false,maxTexture:4096}),0)
})

test('generic hardware can earn High from measured performance without a GPU name or DPR penalty', () => {
  assert.equal(tier({touch:true}),2)
  assert.equal(tier({touch:false,maxTexture:16384}),3)
  const unknown = {touch:true,maxTexture:8192,cores:4,dpr:3}
  assert.equal(tier(unknown),1)
  assert.equal(tier({...unknown,dpr:1}),1)
  assert.equal(recommendGraphics(unknown).ceiling,3)
})
