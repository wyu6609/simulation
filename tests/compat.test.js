import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../src/compat.js',import.meta.url),'utf8')

test('Array.at fallback preserves negative, fractional, missing and out-of-range behavior',()=>{
  const result=runInNewContext(`
    'use strict'; delete Array.prototype.at
    ${source}
    JSON.stringify({
      values:[undefined,-1,-3,-4,3,1.8,-1.8,NaN,Infinity,-Infinity].map(i=>[3,5,9].at(i)),
      generic:Array.prototype.at.call({0:'x',1:'y',length:2},-1),
      enumerable:Object.getOwnPropertyDescriptor(Array.prototype,'at').enumerable,
      length:Array.prototype.at.length,
      rejectsNull:(()=>{try {Array.prototype.at.call(null,0)} catch(e){return e instanceof TypeError}})()
    })
  `)
  assert.deepEqual(JSON.parse(result),{
    values:[3,9,3,null,null,5,9,3,null,null],generic:'y',enumerable:false,length:1,rejectsNull:true,
  })
})
test('native Array.at is not overwritten',()=>{
  assert.equal(runInNewContext(`const native=Array.prototype.at; ${source}; Array.prototype.at===native`),true)
})
