import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { creased, createShuttle, CUP_HEIGHT, holderAt } from '../../src/pages/modules/Production/simulation/scene'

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

  it('holds a vial or a cartridge, never both', () => {
    const [vial, cartridge] = there.vial.object.children
    expect([vial!.visible, cartridge!.visible]).toEqual([true, false])
    there.vial.be('cartridge')
    expect([vial!.visible, cartridge!.visible]).toEqual([false, true])
    there.vial.be('vial')
  })

  it('is nowhere while none stands there', () => {
    there.put(0.12, 0.15, 0, 0)
    expect(holderAt([away, there], [0.12, 0.12])).toBeUndefined()
    there.put(0.12, 0.12, 0, 0)
    there.object.visible = false // of a run with fewer shuttles
    expect(holderAt([away, there], [0.12, 0.12])).toBeUndefined()
  })
})
