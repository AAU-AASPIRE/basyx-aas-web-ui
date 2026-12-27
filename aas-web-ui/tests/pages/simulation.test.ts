import type { LineConfig, LineModule } from '../../src/pages/modules/Production/simulation/engine/config'
import { describe, expect, it } from 'vitest'
import { labLine, lacks, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { against, gather, search, ways } from '../../src/pages/modules/Production/simulation/engine/experiment'
import { poseAt, stepAt } from '../../src/pages/modules/Production/simulation/engine/play'
import { run } from '../../src/pages/modules/Production/simulation/engine/run'
import { travel } from '../../src/pages/modules/Production/simulation/engine/table'
import reference from './simulation.reference.json'

const several = (config: LineConfig, seeds: number) => gather(config, Array.from({ length: seeds }, (_, i) => run(config, i + 1)))
/** Many shuttles, a stopped module, rejects. */
const crowded: LineConfig = {
  ...labLine(),
  modules: [{ kind: 'capping', place: 'W3' }, { kind: 'filling', place: 'N2' }, { kind: 'inspection', place: 'N1' }, { kind: 'stoppering', place: 'W2', faultEvery: 3, repair: 30 }, { kind: 'stoppering', place: 'E2' }],
  shuttles: 6,
  reject: 0.2,
}

describe('the simulated line', () => {
  it('runs as it did when it was last changed (25 Dec 2026: one booking a step; without the ready places the agents have)', () => {
    for (const { config, seed, span, flow, exposed, messages } of reference) {
      const result = run({ ...labLine(), ...config } as LineConfig, seed)
      expect(result.ok).toBe(true)
      expect(result.span).toBeCloseTo(span, 4)
      expect(result.flow).toBeCloseTo(flow, 4)
      expect(result.exposed).toBeCloseTo(exposed, 4)
      expect(result.messages).toBe(messages)
    }
  })

  it('moves the shuttles as the controller does', () => {
    expect(travel(480, 500, 2000)).toBeCloseTo(1.21, 9)
    for (const config of [labLine(), crowded]) {
      const { log, span } = run(config, 2, true)
      const { shuttles, motion } = log!
      for (const { start, moves } of shuttles) {
        let at = start
        for (const { a, b, h, g } of moves) {
          expect(a).toEqual(at)
          expect([a[0] !== b[0], a[1] !== b[1], h !== g].filter(Boolean)).toHaveLength(1) // along X, along Y, or a turn
          if (h !== g) {
            expect([a[0] % 240, a[1] % 240]).toEqual([120, 120]) // on a tile's middle
          }
          at = b
        }
      }
      let nearest = Infinity
      for (let t = 0; t < span; t += 0.05) {
        const poses = shuttles.map(shuttle => poseAt(shuttle, t, motion))
        for (const [i, [x, y]] of poses.entries()) {
          for (const [otherX, otherY] of poses.slice(0, i)) {
            nearest = Math.min(nearest, Math.max(Math.abs(x - otherX), Math.abs(y - otherY)))
          }
        }
      }
      expect(nearest).toBeGreaterThan(119.9) // a shuttle is 120 mm wide: none touches another
    }
  })

  it('works on a vial while its shuttle stands at the module', () => {
    const { log } = run(crowded, 3, true)
    const { moduleSteps, units, shuttles, docks, motion } = log!
    for (const { id, steps } of moduleSteps) {
      for (const [i, { unit, t0, t1 }] of steps.entries()) {
        expect(t0).toBeGreaterThanOrEqual(steps[i - 1]?.t1 ?? 0)
        expect(poseAt(shuttles[units[unit - 1]!.shuttle - 1]!, t0 + 0.01, motion).slice(0, 2)).toEqual(docks[id]!.slice(0, 2))
        expect(stepAt(log!, id, (t0 + t1) / 2)?.unit).toBe(unit)
      }
    }
    expect(moduleSteps.some(({ steps }) => steps.some(step => step.fault))).toBe(true)
    for (const { steps, rejected } of units) {
      expect(steps.map(step => step.kind)).toEqual(crowded.recipe)
      expect(rejected).toBeTypeOf('boolean')
    }
  })

  it('goes on when a shuttle is told to stand aside at once again', () => {
    const modules: LineModule[] = [{ kind: 'capping', place: 'W3' }, { kind: 'filling', place: 'N2' }, { kind: 'inspection', place: 'N1' }, { kind: 'stoppering', place: 'W2' }, { kind: 'stoppering', place: 'E2' }]
    expect(run({ ...labLine(), modules, shuttles: 6 }).ok).toBe(true)
  })

  it('counts good vials only, and messages by who runs the line', () => {
    const rejecting = run({ ...labLine(), reject: 0.3 }, 2, true)
    const good = rejecting.log!.units.filter(unit => !unit.rejected).length
    expect(good).toBeLessThan(12)
    expect(rejecting.rate).toBeCloseTo(3600 * good / rejecting.span, 6)
    const agents = several(labLine(), 4).means!
    expect(several({ ...labLine(), control: 'central' }, 4).means!.messages.mean).toBeLessThan(0.3 * agents.messages.mean)
    expect(several({ ...labLine(), network: 'slow' }, 4).means!.span.mean).toBeGreaterThan(agents.span.mean + 10)
    expect(several({ ...labLine(), network: 'lossy' }, 4).failed).toBe(0)
  })

  it('says what a line lacks', () => {
    const { modules } = labLine()
    const without = { ...labLine(), modules: modules.filter(module => module.kind !== 'capping') }
    expect(lacks(without)).toEqual(['No module does capping'])
    expect(run(without)).toMatchObject({ ok: false, why: 'No module does capping' })
    expect(lacks({ modules, recipe: [] })).toEqual(['The vial has no steps'])
  })

  it('takes a line from a file only when it is one', () => {
    expect(parseLine(structuredClone(labLine()))).toEqual(labLine())
    const [first, second] = labLine().modules
    for (const wrong of [null, 3, {}, { modules: 'none' }, { modules: [{ kind: 'mixing', place: 'W2' }] }, { modules: [first, { ...second, place: first!.place }] }, { ...labLine(), shuttles: 40 }, { ...labLine(), network: 'fast' }, { ...labLine(), motion: { speed: '1' } }]) {
      expect(parseLine(wrong)).toBeUndefined()
    }
  })
})

describe('the search for the best line', () => {
  it('tries every placement once', () => {
    const placements = ways(labLine())
    expect(placements).toHaveLength(360) // five modules, two of them alike, on six places
    expect(new Set(placements.map(({ modules }) => modules.map(module => module.kind + module.place).toSorted().join(' '))).size).toBe(360)
    expect(ways(labLine(), { shuttles: [2, 3], keep: true })).toHaveLength(2)
  })

  it('ends with the best of what it tried', async () => {
    const candidates = ways(labLine()).filter((_, i) => i % 24 === 0)
    const said: number[] = []
    const { best, all, runs } = await search(candidates, { keepers: 4, seeds: 5, say: (done, of) => said.push(done / of) })
    expect(all).toHaveLength(15)
    expect(said.at(-1)).toBe(1)
    expect(best[0]!.runs).toBe(5)
    expect(best[0]!.means!.rate.mean).toBeGreaterThanOrEqual(best[1]!.means!.rate.mean)
    expect(against(best[3]!, best[0]!)!.mean).toBeGreaterThan(-0.5)
    expect(runs).toBe(all.reduce((sum, outcome) => sum + outcome.runs, 0))
  })
})
