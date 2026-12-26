import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { ferrySchedule, jerseyBerth, manhattanBerth } from '../src/sky/ferrySchedule.js'
import { createBoatTraffic } from '../src/boats.js'
import { weatherNoise } from '../src/sky/sky.js'

const clear = { night: 0, dusk: 0, clouds: 0, fog: 0 }
const river = -(2 + 37 * 3.2)
function setup() {
  const scene = new T.Group()
  const noiseMap = { value: weatherNoise() }
  const update = createBoatTraffic(scene, river, noiseMap)
  update(0, clear)
  return { boats: scene.children, update, noiseMap }
}

test('fully covered boats skip animation work and reappear at current river time', () => {
  const {boats,update} = setup()
  const hidden = boats[0]
  const first = hidden.material.uniforms.time.value
  update(6,clear,box=>box.containsPoint(hidden.position))
  assert.equal(hidden.visible,false)
  assert.equal(hidden.material.uniforms.time.value,first)
  assert.ok(boats.slice(1).some(b=>b.visible))
  update(7,clear)
  const control = setup()
  control.update(7,clear)
  assert.ok(hidden.visible)
  assert.deepEqual(hidden.position,control.boats[0].position)
  assert.equal(hidden.material.uniforms.time.value,control.boats[0].material.uniforms.time.value)
  assert.deepEqual(hidden.material.uniforms.motion.value,control.boats[0].material.uniforms.motion.value)
})

test('each boat fits its hull, cabin, navigation lights and widening wake in one draw', () => {
  const { boats } = setup()
  assert.equal(boats.length, 4)
  let triangles = 0
  for (const boat of boats) {
    assert.ok(boat.isMesh && boat.frustumCulled && boat.material.forceSinglePass)
    const { index, attributes } = boat.geometry
    const { position, color, effect } = attributes
    assert.equal(color.count, position.count)
    assert.equal(effect.count, position.count)
    triangles += index.count / 3
    const face = new T.Triangle()
    for (let i = 0; i < index.count; i += 3) {
      face.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2))
      assert.ok(face.getArea() > 0, boat.name)
    }
    const hull = new T.Box3(), tail = new T.Box3()
    let lights = 0
    for (let i = 0; i < position.count; i++) {
      const vertex = new T.Vector3().fromBufferAttribute(position, i)
      const trail = effect.getZ(i)
      if (!trail) {
        hull.expandByPoint(vertex)
        if (effect.getX(i) > 1) lights++
      } else {
        assert.ok(vertex.y > 0 && vertex.y < 0.25)
        assert.ok(effect.getY(i) > 0 && effect.getY(i) < 1)
        if (trail > 1) tail.expandByPoint(vertex)
      }
    }
    assert.ok(lights > 0 && hull.min.y < 0 && hull.max.y > 5)
    assert.ok(tail.max.x < hull.min.x && tail.min.z < hull.min.z && tail.max.z > hull.max.z)
  }
  assert.ok(triangles < 1200)
})

test('wake, bow and projected cabin patches share the river tile and weather response', () => {
  const { boats, update, noiseMap } = setup()
  for (const boat of boats) {
    const { uniforms } = boat.material
    assert.equal(uniforms.noiseMap, noiseMap)
    assert.equal(uniforms.roughness.value, 0)
    const { effect } = boat.geometry.attributes
    const surfaces = new Set()
    for (let i = 0; i < effect.count; i++) surfaces.add(effect.getZ(i))
    assert.deepEqual(surfaces, new Set([-2, -1, 0, 1, 2]))
  }
  update(5, { ...clear, rain: 1 })
  const { roughness } = boats[0].material.uniforms
  assert.ok(roughness.value > 0 && roughness.value < 1)
  update(5, { ...clear, rain: 1, windSpeed: 14 })
  assert.ok(boats.every(boat => boat.material.uniforms.roughness.value === 1))
})

test('hulls, foam and reflections keep seven metres clear of the 208m pier for the full route', () => {
  const { boats, update } = setup()
  const reaches = boats.map(boat => {
    const { position, effect } = boat.geometry.attributes
    const v = new T.Vector3()
    let farthest = -Infinity
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i)
      if (effect.getZ(i) !== -2) farthest = Math.max(farthest, v.applyQuaternion(boat.quaternion).z)
    }
    return farthest
  })
  for (let tick = 0; tick < 2500; tick++) {
    update(tick / 5, clear)
    boats.forEach((boat, i) => {
      if (!boat.visible) return
      const depth = -boat.position.z
      assert.ok(depth - reaches[i] >= 215, boat.name)
      // The highest point reflects nearest the shore. Bound both ends of
      // the tilted cabin and include the back of the room as an eye point.
      const { x: length, y: beam } = boat.material.uniforms.vessel.value
      const edge = depth - 1.12*length*Math.abs(Math.sin(boat.rotation.y)) - .75*beam
      const height = beam*2.1
      assert.ok(edge - (edge+12)*height/(height-river) >= 215, boat.name)
    })
  }
})

test('vessels face their travel direction, stay in separate lanes and fade before looping', () => {
  const { boats, update } = setup()
  const headings = boats.map(boat => new T.Vector3(1, 0, 0).applyQuaternion(boat.quaternion))
  assert.deepEqual(new Set(headings.map(v => Math.sign(v.x))), new Set([-1, 1]))
  const opacity = boat => boat.visible ? boat.material.uniforms.opacity.value : 0
  const passes = boats.map(() => 0)
  // The slowest route takes just under eight minutes to traverse.
  for (let tick = 1; tick <= 2500; tick++) {
    const previous = boats.map(boat => boat.position.clone())
    const alphas = boats.map(opacity)
    update(tick / 5, clear)
    boats.forEach((boat, i) => {
      assert.ok(Math.abs(opacity(boat) - alphas[i]) < 0.05)
      if (!boat.visible) return
      assert.equal(boat.position.y, river)
      for (let j = 0; j < i; j++) {
        if (boats[j].visible) assert.ok(boats[j].position.z - boat.position.z > 20)
      }
      if (!alphas[i]) passes[i]++
      else {
        const step = boat.position.clone().sub(previous[i])
        assert.ok(step.length() < 3 && step.normalize().dot(headings[i]) > 0.999)
      }
    })
  }
  assert.ok(passes.every(count => count >= 1))
})

test('dusk, fog and wind change lighting, visibility and bobbing without moving the lanes', () => {
  const { boats, update } = setup()
  const positions = boats.map(boat => boat.position.clone())
  const near = boats[0].material.uniforms
  const calm = Math.abs(near.motion.value.x)
  const daylight = near.lighting.value.x
  update(0, { ...clear, dusk: 1, windSpeed: 12 })
  assert.ok(near.night.value > 0 && near.night.value < 1)
  assert.ok(near.lighting.value.x < daylight && near.lighting.value.z < near.lighting.value.x)
  const swell = Math.abs(near.motion.value.x)
  assert.ok(swell > calm)
  update(0, { ...clear, night: 1, windSpeed: 100 })
  assert.equal(near.night.value, 1)
  assert.ok(near.lighting.value.z > near.lighting.value.x)
  assert.equal(Math.abs(near.motion.value.x), swell)
  assert.deepEqual(boats.map(boat => boat.position), positions)
  update(0, { ...clear, fog: 1 })
  assert.ok(boats[0].visible && near.opacity.value < 1)
  assert.ok(!boats.at(-1).visible)
  update(1, clear)
  assert.ok(boats.every(boat => boat.visible))
  assert.equal(near.time.value, 1)
  assert.equal(near.opacity.value, 1)
  assert.notEqual(Math.abs(near.motion.value.x), calm)
})

test('wake sampling staggers by lane and each range retains lights and surface effects', () => {
  const scene = new T.Group()
  const update = createBoatTraffic(scene, river, { value: weatherNoise() }, true)
  update(0,clear)
  const times = new Set()
  let full = 0, submitted = 0
  for (const {geometry:g,material:m} of scene.children) {
    const [low,medium,high] = g.userData.lod
    assert.ok(low<medium && medium<high && high===g.index.count)
    const surface = new Set()
    let lights = 0
    for (let i=0;i<low;i++) {
      const v = g.index.getX(i)
      surface.add(g.attributes.effect.getZ(v))
      if (g.attributes.effect.getX(v)>1) lights++
    }
    assert.deepEqual(surface,new Set([-2,-1,0,1,2]))
    assert.ok(lights>0)
    full += high
    submitted += g.drawRange.count
    times.add(m.uniforms.time.value)
  }
  assert.equal(times.size,4)
  assert.ok(submitted < .85*full)
  const taxi = scene.getObjectByName('Hudson water taxi')
  const {color} = taxi.geometry.attributes
  assert.ok(Array.from({length:color.count},(_,i)=>i).some(i=>color.getX(i)>.98 && color.getY(i)>.4 && color.getZ(i)<.1))
  const start = taxi.position.clone()
  const t = taxi.material.uniforms.time.value
  update(.001,clear)
  assert.equal(taxi.material.uniforms.time.value,t)
  assert.notDeepEqual(taxi.position,start)
  update(60,clear)
  assert.equal(taxi.geometry.drawRange.count,taxi.geometry.userData.lod[0])
})

test('moored ferry keeps the transfer plate clear and projects a reflection without prop wash', () => {
  const scene = new T.Group()
  const update = createBoatTraffic(scene,river,{value:weatherNoise()},false,true)
  const ship = scene.getObjectByName('Exchange Place ferry')
  update(0,clear)
  assert.equal(scene.children.length,5)
  const {position,effect} = ship.geometry.attributes
  const hull = new T.Box3(), effects = new Set()
  for (let i=0;i<position.count;i++) {
    effects.add(effect.getZ(i))
    if (effect.getZ(i)===0) hull.expandByPoint(new T.Vector3().fromBufferAttribute(position,i))
  }
  assert.deepEqual(effects,new Set([-2,-1,0,1,2]))
  hull.translate(ship.position)
  assert.ok(Math.abs(hull.max.z+160.6)<.001 && hull.min.z>-177)
  assert.ok(hull.min.x>50 && hull.max.x<92)
  const { motion, night, wash, occupied } = ship.material.uniforms
  for (const time of [0,1,4,10,20,22,260,281]) {
    update(time,{...clear,night:1,windSpeed:14})
    assert.equal(night.value,1)
    assert.ok(Math.abs(motion.value.x-.052*Math.sin(time*.86))<1e-6)
    assert.equal(Math.abs(motion.value.y),0)
    assert.equal(ship.position.x,68)
    assert.equal(wash.value,0)
    if (time===10) assert.equal(occupied.value,0)
    if (time>=20) assert.equal(occupied.value,6)
  }
})

test('the shuttle clears the pier, other routes and both terminals over the entire traffic cycle', () => {
  const scene = new T.Group()
  const update = createBoatTraffic(scene,river,{value:weatherNoise()},true,true)
  const ferry = scene.getObjectByName('Exchange Place ferry')
  const u = ferry.material.uniforms
  const { dwell, period } = ferrySchedule
  let last
  for (let tick=0;tick<=20*period;tick++) {
    const time = tick/10
    update(time,clear)
    const phase = time%period
    const { x, z } = ferry.position
    const yaw = ferry.rotation.y
    if (last) assert.ok(ferry.position.distanceTo(last)<1.2)
    last = ferry.position.clone()
    if (phase%(period/2)<=dwell) {
      const port = phase < period/2 ? jerseyBerth : manhattanBerth
      assert.equal(x,port.x)
      assert.equal(-z,port.depth)
      assert.equal(u.wash.value,0)
      assert.equal(yaw,port===jerseyBerth ? 0 : Math.PI)
    } else {
      assert.equal(u.occupied.value,6)
      if (-z>320 && -z<800) {
        assert.ok(u.wash.value>.95)
        assert.ok((phase<period/2 ? 1 : -1)*Math.sin(yaw)>.95)
      }
    }
    for (const boat of scene.children) {
      if (boat===ferry || !boat.visible) continue
      assert.ok(boat.position.distanceTo(ferry.position)>70,boat.name)
    }
    for (const side of [-4.75,4.75]) for (const end of [-17,17]) {
      const east = x+end*Math.cos(yaw)-side*Math.sin(yaw)
      const depth = -z+end*Math.sin(yaw)+side*Math.cos(yaw)
      assert.ok(depth>=160.599 && depth<=1039.401)
      assert.ok(east>56 || depth>208 || depth<185)
    }
  }
  update(130,{...clear,fog:1})
  assert.ok(!ferry.visible)
  assert.equal(ferry.geometry.drawRange.count,ferry.geometry.userData.lod[0])
  update(260,clear)
  assert.ok(ferry.visible && ferry.geometry.drawRange.count===ferry.geometry.index.count)
})
