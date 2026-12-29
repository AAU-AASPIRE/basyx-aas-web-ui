import type { Placed } from '../../src/pages/modules/Production/simulation/realLine'
import type { Real } from '../../src/pages/modules/Production/simulation/useField'
import type { Reading } from '../../src/pages/modules/Production/useHealth'
import { describe, expect, it } from 'vitest'
import routes from '../../src/pages/modules/Production/routes'
import { sections } from '../../src/pages/modules/Production/sections'
import { ago, cycleOf, lineCycle, modulesOf, realModulesOf, realOf, slowest, toldOf, troublesOf } from '../../src/pages/modules/Production/simulation/realLine'

const real = (name: string, kind: string, more: Partial<Real> = {}): Real => ({ aas: `aas/${name}`, name, kind, connected: true, why: '', state: 6, doing: null, took: null, sensors: {}, ...more })
const service = (name: string, health?: object, error?: string) => ({ service: { id: `aas/${name}`, name: name.replace('Module', '') }, health, error }) as unknown as Reading
const placed = (name: string, kind: string, place?: Placed['place']): Placed => ({ aas: `aas/${name}Module`, name, kind, where: place ?? 'KUKA', place })
/** Steps of 5 s that ended then. */
const ended = (...at: number[]): Real['steps'] => at.map(to => [to - 5, to, true])

describe('a module of the real line', () => {
  const filling = service('FillingModule', { module: { state: 'Execute', skills: { Home: 'Idle', Dispense: 'Running', Filling: 'Running' }, inputs: { LinearAxis: { ActualPosition: 12 } } }, problems: ['The disk is full'] })

  it('is told of by its own service', () => {
    expect(realOf(filling)).toMatchObject({ aas: 'aas/FillingModule', kind: 'filling', connected: true, state: 6, doing: 'Filling', sensors: { 'LinearAxis/ActualPosition': 12 } })
    expect(realOf(service('Stoppering2Module', { module: { state: 'Aborted' } }))).toMatchObject({ kind: 'stoppering', state: 9, doing: null })
    expect(realOf(service('CappingModule', undefined, 'timed out'))).toBeUndefined()
  })

  it('is told of over OPC UA where that answers', () => {
    const followed = [real('FillingModule', 'filling', { state: 4, took: { mean: 10, spread: 0, n: 3 } }), real('CappingModule', 'capping', { connected: false })]
    const told = toldOf(followed, [filling, service('CappingModule', { module: { state: 'Stopped' } }), service('InspectionModule', { module: { state: 'Idle' } })])
    expect(told.map(({ aas, connected, state }) => [aas, connected, state])).toEqual([['aas/FillingModule', true, 4], ['aas/CappingModule', true, 2], ['aas/InspectionModule', true, 4]])
    expect(toldOf([followed[1]!], [])[0]!.connected).toBe(false)
  })

  it('says what should be looked at', () => {
    expect(troublesOf(real('A', 'filling'), filling)).toEqual(['The disk is full'])
    expect(troublesOf(real('A', 'filling', { state: 9 }))).toEqual(['Aborted: it needs a reset'])
    expect(troublesOf(real('A', 'filling'), service('A', undefined, 'timed out'))).toEqual(['Its service does not answer: nothing is known of its Pi'])
    expect(troublesOf(undefined, service('A', undefined, 'timed out'))).toEqual(['Out of reach: neither its controller nor its service answers'])
  })

  it('stands in the way of a vial, the others last', () => {
    const line = realModulesOf([placed('Rejecting', 'rejecting'), placed('Unloading', 'unloading'), placed('Capping', 'capping', 'N1'), placed('Loading', 'loading'), placed('Filling', 'filling', 'N2')], [real('FillingModule', 'filling')], [], [])
    expect(line.map(({ name }) => name)).toEqual(['Loading', 'Filling', 'Capping', 'Unloading', 'Rejecting'])
    expect(line.map(({ state }) => state)).toEqual(['Out of reach', 'Execute', 'Out of reach', 'Out of reach', 'Out of reach'])
    expect(modulesOf(line)).toEqual([{ kind: 'filling', place: 'N2', aas: 'aas/FillingModule' }, { kind: 'capping', place: 'N1', aas: 'aas/CappingModule' }])
  })
})

describe('the cycle time of the real line', () => {
  it('is the middle one of the last times between two vials, a pause left out', () => {
    expect(cycleOf([{ steps: ended(10, 25, 40, 400, 415, 430), since: 0 }])).toEqual({ count: 6, last: 430, every: 15 })
    expect(cycleOf([{ steps: ended(10), since: 0 }])).toEqual({ count: 1, last: 10 })
    expect(cycleOf([{}])).toEqual({ count: 0 })
  })

  it('counts neither what failed nor what only one of two modules was followed for', () => {
    expect(cycleOf([{ steps: [[5, 10, true], [20, 25, false], [35, 40, true]], since: 0 }])).toMatchObject({ count: 2, every: 30 })
    expect(cycleOf([{ steps: ended(10, 40, 70), since: 0 }, { steps: ended(55, 85), since: 30 }])).toMatchObject({ count: 4, every: 15 })
  })

  it('is that of the last thing seen done to a vial', () => {
    const line = (...reals: Real[]) => realModulesOf(reals.map(({ aas, name, kind }) => ({ aas, name, kind, where: '' })), reals, [], [])
    const capping = real('CappingModule', 'capping', { steps: ended(20, 35), since: 0, took: { mean: 9, spread: 0, n: 2 } })
    const unloading = real('UnloadingModule', 'unloading', { steps: ended(30, 46), since: 0 })
    expect(lineCycle(line(capping, unloading))).toMatchObject({ at: 'Unloading', every: 16 })
    expect(lineCycle(line(capping, { ...unloading, steps: [] }))).toMatchObject({ at: 'Capping', every: 15 })
    expect(lineCycle(line())).toEqual({ count: 0 })
    const stoppering = (n: number) => real(`Stoppering${n}Module`, 'stoppering', { took: { mean: 16, spread: 0, n: 2 } })
    expect(slowest(line(capping, stoppering(1)))).toEqual({ name: 'Stoppering', seconds: 16, shared: 1 })
    expect(slowest(line(capping, stoppering(1), stoppering(2)))).toMatchObject({ name: 'Capping', seconds: 9 }) // two share the vials
  })

  it('is told of in words', () => {
    expect([-1, 5.4, 90, 7300].map(seconds => ago(seconds))).toEqual(['0 s ago', '5 s ago', '2 min ago', '2 h ago'])
  })
})

describe('Live and Simulation', () => {
  it('are one page, for the picture to stay when going from one to the other', () => {
    const of = (path: string) => routes.children.find(route => route.path === path)!
    expect(of('live').component).toBe(of('live/simulation').component)
    expect(sections.filter(section => /live|simulation/.test(section.path)).map(section => section.path)).toEqual(['live'])
  })
})
