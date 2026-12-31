import { describe, expect, it } from 'vitest'
import { labLine, packOf, packsOf, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { alongOf, pointAt, stanceOf, staysOf } from '../../src/pages/modules/Production/simulation/helpers'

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
