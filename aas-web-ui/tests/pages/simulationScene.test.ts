import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { creased, createNest, createRobot, createShuttle, CUP_HEIGHT, GRIP, handHigher, holderAt, NEST_FOOT, STROKE, strokeOf } from '../../src/pages/modules/Production/simulation/scene'

/** A small plate (m), turned by ``angle`` round z, ``up`` above the origin. */
function plate (angle: number, up: number) {
  const [x, y] = [0.002 * Math.cos(angle), 0.002 * Math.sin(angle)]
  return [0, up, 0, 0, up, 0.002, x, up + y, 0]
}
const geometryOf = (...plates: number[][]) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(plates.flat(), 3))
function normalsOf (geometry: THREE.BufferGeometry) {
  const normals = geometry.getAttribute('normal')
  return Array.from({ length: normals.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(normals, i))
}

describe('the shading of a part from the CAD', () => {
  it('is not smeared over what lies within a centimetre', () => {
    const normals = normalsOf(creased(geometryOf(plate(0, 0.001), plate(0.35, 0.004))))
    for (const normal of normals.slice(0, 3)) {
      expect(normal.angleTo(new THREE.Vector3(0, 1, 0))).toBeCloseTo(0, 3)
    }
    for (const normal of normals.slice(3)) {
      expect(normal.angleTo(new THREE.Vector3(-Math.sin(0.35), Math.cos(0.35), 0))).toBeCloseTo(0, 3)
    }
  })

  it('is round where two faces meet at a small angle', () => {
    const normals = normalsOf(creased(geometryOf(plate(0, 0.001), plate(0.35, 0.001))))
    expect(normals[0]!.angleTo(new THREE.Vector3(-Math.sin(0.175), Math.cos(0.175), 0))).toBeCloseTo(0, 3)
    expect(normals[2]!.angleTo(new THREE.Vector3(0, 1, 0))).toBeCloseTo(0, 3)
  })

  it('leaves the size and the geometry it was given', () => {
    const given = geometryOf(plate(0, 0.001))
    const before = [...given.getAttribute('position').array]
    const made = creased(given)
    expect([...given.getAttribute('position').array]).toEqual(before)
    for (const [i, value] of [...made.getAttribute('position').array].entries()) {
      expect(value).toBeCloseTo(before[i]!, 8)
    }
  })
})

describe('the holder that a robot reaches for', () => {
  const [away, there] = [createShuttle(), createShuttle()]
  away.put(0.3, 0.12, 0, 0)

  it('is where the shuttle before it has it, by its turn', () => {
    there.put(0.12, 0.12, 0, 0)
    const north = holderAt([away, there], [0.12, 0.12])!
    there.put(0.12, 0.12, Math.PI, 0)
    const south = holderAt([away, there], [0.12, 0.12])!
    expect(north).toEqual([expect.closeTo(0.12), expect.closeTo(CUP_HEIGHT), expect.closeTo(-0.153, 4)])
    expect(south).toEqual([expect.closeTo(0.12), expect.closeTo(CUP_HEIGHT), expect.closeTo(-0.087, 4)])
  })

  it('holds one packaging at a time, in its own holder', () => {
    const seen = () => there.vial.object.children.filter(({ visible }) => visible)
    const [vial] = seen()
    for (const pack of ['small-vial', 'cartridge', 'syringe'] as const) {
      there.be(pack)
      expect(seen()).toHaveLength(1)
      expect(seen()[0]).not.toBe(vial)
    }
    there.be('vial')
    expect(seen()).toEqual([vial])
  })

  it('is nowhere while none stands there', () => {
    there.put(0.12, 0.15, 0, 0)
    expect(holderAt([away, there], [0.12, 0.12])).toBeUndefined()
    there.put(0.12, 0.12, 0, 0)
    there.object.visible = false // of a run with fewer shuttles
    expect(holderAt([away, there], [0.12, 0.12])).toBeUndefined()
  })
})

describe('the packagings', () => {
  const foot = (product: THREE.Object3D) => product.children.find(({ visible }) => visible)!.getWorldPosition(new THREE.Vector3()).y

  it.each(['vial', 'small-vial', 'cartridge', 'syringe'] as const)('are where the hand has them when it takes one from a shuttle: %s', pack => {
    const [shuttle, robot] = [createShuttle(), createRobot(0)]
    shuttle.be(pack)
    robot.vial.be(pack)
    robot.reach(0.3, 0.1, 0)
    const hand = foot(robot.vial.object) - robot.vial.object.getWorldPosition(new THREE.Vector3()).y // the hand is told where a big vial's foot would be
    expect(CUP_HEIGHT + handHigher(pack, 'shuttle') + hand).toBeCloseTo(CUP_HEIGHT + foot(shuttle.vial.object) - shuttle.vial.object.getWorldPosition(new THREE.Vector3()).y, 6)
    const nest = createNest('empty', pack)
    nest.show(0, 1)
    expect(NEST_FOOT + handHigher(pack, 'nest') + hand).toBeCloseTo(nest.object.children.at(-25)!.position.y, 6)
    expect(robot.vial.object.position.y).toBeCloseTo(-GRIP, 6)
  })

  it('are met by the heads at their own heights', () => {
    expect(strokeOf('filling', 'vial')).toBeCloseTo(STROKE.filling, 6)
    expect(strokeOf('filling', 'small-vial')).toBeCloseTo(STROKE.filling + 0.0198, 4)
    expect(strokeOf('capping', 'syringe')).toBeCloseTo(STROKE.capping - 0.01895, 4)
    expect(strokeOf('inspection', 'syringe')).toBe(0)
  })
})
