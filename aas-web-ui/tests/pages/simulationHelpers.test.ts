import { describe, expect, it } from 'vitest'
import { labLine, packOf, packsOf, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { alongOf, pointAt, stanceOf, staysOf, VEHICLE } from '../../src/pages/modules/Production/simulation/helpers'
import { armAngles, armAt } from '../../src/pages/modules/Production/simulation/mobileRobot'

describe('who refills the modules', () => {
  const stays = [{ place: 'W2' as const, t0: 30, t1: 36 }, { place: 'E3' as const, t0: 100, t1: 106 }]
  const alone = stanceOf(stays, 33)!

  it('stands before the module on its outer side while refilling it', () => {
    expect(alone).toMatchObject({ x: -0.72, z: expect.closeTo(-0.36), walking: false, reach: 1 })
    expect(stanceOf(stays, 103)).toMatchObject({ x: 1.44, z: expect.closeTo(-0.6) })
    expect(pointAt(alongOf('N2'))).toEqual({ x: expect.closeTo(0.36), z: -1.68 })
  })

  it('walks in with the pieces and out without, and is away in between', () => {
    expect(stanceOf(stays, 5)).toBeUndefined()
    expect(stanceOf(stays, 29)).toMatchObject({ walking: true, carries: true })
    expect(stanceOf(stays, 37)).toMatchObject({ walking: true, carries: false })
    expect(stanceOf(stays, 60)).toBeUndefined()
    expect(stanceOf(stays, 120)).toBeUndefined()
  })

  it('never jumps', () => {
    const close = [...stays, { place: 'N1' as const, t0: 109, t1: 115 }]
    let last = stanceOf(close, 90)
    for (let t = 90; t < 130; t += 0.05) {
      const now = stanceOf(close, t)
      if (last && now) {
        expect(Math.hypot(now.x - last.x, now.z - last.z)).toBeLessThan(0.06)
      }
      last = now
    }
  })

  it('drives alongside the module, the arm level with it, and turns round away from the line', () => {
    const there = stanceOf(stays, 33, VEHICLE)!
    expect(there).toMatchObject({ x: -0.72, z: expect.closeTo(-0.6675), turn: Math.PI })
    expect(stanceOf(stays, 33, VEHICLE, true)!.x).toBeCloseTo(-1.14)
    let last = stanceOf(stays, 20, VEHICLE)
    for (let t = 20; t < 60; t += 0.05) {
      const now = stanceOf(stays, t, VEHICLE)
      if (last && now) {
        expect(Math.hypot(now.x - last.x, now.z - last.z)).toBeLessThan(0.07)
        expect(Math.abs(Math.sin((now.turn - last.turn) / 2))).toBeLessThan(0.09)
        expect(now.x).toBeLessThan(-0.7)
      }
      last = now
    }
    const halfway = stanceOf(stays, 37.45, VEHICLE)!
    expect(Math.sin(halfway.turn)).toBeLessThan(-0.9) // its front outwards
  })

  it('reaches with the arm where it is told to, without a jump of its joints', () => {
    // Forward again, as the arm is built: the point between the fingertips.
    const [q1, q2, q3, q4] = armAngles({ at: [0.17, 0.02, 0.44], lean: 0, along: 1 }) as [number, number, number, number]
    const radial = -0.425 * Math.sin(q2) - 0.3922 * Math.sin(q2 + q3) + 0.0997
    const high = 0.1625 + 0.425 * Math.cos(q2) + 0.3922 * Math.cos(q2 + q3) - 0.0996 - 0.214
    expect(q2 + q3 + q4).toBeCloseTo(-Math.PI / 2)
    expect(radial * Math.cos(q1) + 0.1333 * Math.sin(q1)).toBeCloseTo(0.17)
    expect(-radial * Math.sin(q1) + 0.1333 * Math.cos(q1)).toBeCloseTo(0.44)
    expect(high).toBeCloseTo(0.02)
    let last = armAt(0).angles
    for (let act = 0; act <= 3; act += 0.01) {
      const { angles } = armAt(act)
      expect(Math.max(...angles.map((angle, i) => Math.abs(angle - last[i]!)))).toBeLessThan(0.3)
      last = angles
    }
    expect([armAt(0.3).holds, armAt(1.5).holds, armAt(2.9).holds]).toEqual([false, true, false])
  })

  it('comes for what a live run says is on its way', () => {
    const found = staysOf([{ at: 'Stoppering', stock: 'stoppers', by: 'Operator', t0: 30, t1: 36 }], id => id === 'Stoppering' ? 'W2' : 'N1',
      [{ id: 'Capping', stock: 'caps', left: 1, capacity: 10, low: 3, coming: { by: 'Mobile robot', at: 50 } }, { id: 'Stoppering', stock: 'stoppers', left: 1, capacity: 10, low: 3, coming: { by: 'Operator', at: 30 } }])
    expect([...found]).toEqual([['Operator', [{ place: 'W2', t0: 30, t1: 36 }]], ['Mobile robot', [{ place: 'N1', t0: 50, t1: 55 }]]])
  })
})

describe('what a line is packed in', () => {
  it('is its product\'s, unless one or two are chosen', () => {
    expect(['urn:x:cartridge_3ml', 'Prefilled syringe 1 ml', 'Small vial', 'Vial 2R', 'aspirin'].map(name => packOf(name))).toEqual(['cartridge', 'syringe', 'small-vial', 'vial', 'vial'])
    expect(packsOf({})).toEqual(['vial'])
    expect(packsOf({ product: { id: 'urn:1', name: 'Insulin cartridge' } })).toEqual(['cartridge'])
    expect(packsOf({ packs: ['syringe', 'vial'] })).toEqual(['syringe', 'vial'])
  })

  it('is read back only when it can be made', () => {
    expect(parseLine({ ...labLine(), packs: ['syringe', 'cartridge'] })?.packs).toEqual(['syringe', 'cartridge'])
    expect(parseLine({ ...labLine(), packs: ['bottle'] })).toBeUndefined()
    expect(parseLine({ ...labLine(), packs: [] })).toBeUndefined()
  })
})
