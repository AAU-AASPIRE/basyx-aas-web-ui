import type { ProcessEdge, ProcessStep, Unit, UnitsView } from '../../src/pages/modules/Production/units'
import { describe, expect, it } from 'vitest'
import { labelOf, lasting, placeOf, resourceRows, route, solveLabel, stepsAround, viewOf, waiting } from '../../src/pages/modules/Production/units'
import vial from './units.process.json'

const LAB = 'https://smartproductionlab.aau.dk/aas/'
const SEM = 'https://smartproductionlab.aau.dk/semantics/'
const product = { id: 'https://smartproductionlab.aau.dk/aas/Vial2mL', name: 'Vial 2 mL', type: 'https://smartproductionlab.aau.dk/Product/VialProduct' }
// The process graph of an order of vials on the lab's line (Order0080), as bt-controller tells it.
const process = route(vial.steps as ProcessStep[], vial.edges as ProcessEdge[])

const assigned = { ...Object.fromEntries(['Loading', 'Filling', 'Stoppering', 'Capping', 'Inspection', 'Unloading', 'Rejecting'].map(name => [`${name}Module`, `${LAB}${name}Module`])) }
function unit (ordinal: number, more: Partial<Unit>): Unit {
  return { unit: `urn:unit:${ordinal}`, task: `t${ordinal}`, ordinal, state: 'running', assigned: { ...assigned, PlanarShuttle: `${LAB}PlanarShuttle${ordinal}` }, done: [], outcomes: {}, open: [], ...more }
}
function view (more: Partial<UnitsView>): UnitsView {
  return { at: 100, state: 'EXECUTE', product, units: [], to_come: 0, next: [], turns: {}, held: {}, solves: [], ...more }
}
const LOADED = ['Occupying_PlanarShuttle1', 'Occupying_LoadingModule', 'MoveToPosition', 'Loading']

describe('BT orchestrator: the process as a person follows it', () => {
  it('is the product\'s steps and what is done at a module, without the claims and moves', () => {
    expect(process.stops.map(stop => [stop.column, stop.name])).toEqual([
      [0, 'Loading'], [1, 'Filling'], [2, 'Stoppering'], [3, 'Capping'], [4, 'Inspection'], [5, 'Rejecting'], [5, 'Unloading'],
    ])
    expect([...process.carriers]).toEqual(['PlanarShuttle'])
  })

  it('shows the claims and moves around a step where asked, in their order', () => {
    const around = (name: string) => stepsAround(process, process.stops.find(stop => stop.name === name)!).map(step => step.name)
    expect(around('Loading')).toEqual(['Occupying_PlanarShuttle1', 'Occupying_LoadingModule', 'MoveToPosition', 'Loading', 'Releasing_LoadingModule'])
    expect(around('Stoppering')).toContain('Occupying_StopperingModule')
    expect(around('Stoppering')).not.toContain('Occupying_FillingModule')
    expect(around('Rejecting')).toContain('Occupying_RejectingModule')
    const all = new Set(process.stops.flatMap(stop => around(stop.name)))
    expect(vial.steps.filter(step => !all.has(step.name))).toEqual([])
  })

  it('takes a resource that is told it is not needed any more as let go', () => {
    const steps = (vial.steps as ProcessStep[]).map(step => step.role === 'PlanarShuttle' && step.capability === `${SEM}Releasing` ? { ...step, capability: `${SEM}Dismissing` } : step)
    expect(steps).not.toEqual(vial.steps)
    const found = route(steps, vial.edges as ProcessEdge[])
    expect(found.stops.map(stop => stop.name)).toEqual(process.stops.map(stop => stop.name))
    expect([...found.carriers]).toEqual(['PlanarShuttle'])
  })

  it('tells a step that ends several branches by the step before it, and any other by its name', () => {
    const step = (name: string, of = name) => ({ name, capability: `${SEM}${of}`, role: `${of}Module`, refines: true })
    const steps = [step('Filling'), step('Rejecting'), step('Inspection'), step('Rejecting_2', 'Rejecting'), step('Unloading')]
    const edge = (first: string, second: string, outcome: string) => ({ first, second, outcome: `${SEM}${outcome}` })
    const edges = [edge('Filling', 'Rejecting', 'OutOfTolerance'), edge('Filling', 'Inspection', 'InTolerance'), edge('Inspection', 'Rejecting_2', 'Failed'), edge('Inspection', 'Unloading', 'Passed')]
    const found = route(steps, edges)
    expect(found.stops.map(stop => [stop.name, stop.label])).toEqual([
      ['Filling', 'Filling'], ['Rejecting', 'Rejecting after Filling'], ['Inspection', 'Inspection'], ['Rejecting_2', 'Rejecting after Inspection'], ['Unloading', 'Unloading'],
    ])
    expect([labelOf(found, 'Rejecting_2'), labelOf(found, 'MoveToPosition_8')]).toEqual(['Rejecting after Inspection', 'MoveToPosition_8'])
    // two outcomes of one step that both reject: the step before does not tell them apart
    const both = route(steps, [...edges.slice(0, 1), edge('Filling', 'Rejecting_2', 'Broken')])
    expect(both.stops.filter(stop => stop.name.startsWith('Rejecting')).map(stop => stop.label)).toEqual(['Rejecting', 'Rejecting_2'])
    expect(process.stops.every(stop => stop.label === stop.name)).toBe(true)
  })

  it('needs no carrier, no claim and no name it knows', () => {
    const steps = [{ name: 'Milling', capability: 'urn:Milling', role: 'Mill', refines: true }, { name: 'Taking', capability: 'urn:Taking', role: 'Arm' }, { name: 'Pressing', capability: 'urn:Pressing', role: 'Press', refines: true }]
    const found = route(steps, [{ first: 'Milling', second: 'Taking' }, { first: 'Taking', second: 'Pressing' }])
    expect(found.stops.map(stop => stop.name)).toEqual(['Milling', 'Pressing'])
    expect(route().stops).toEqual([])
  })

  it('places a vial in its step, or on its way to the one it has claimed or comes to next', () => {
    expect(placeOf(unit(1, { done: LOADED, open: [{ step: 'Filling', resource: `${LAB}FillingModule`, since: 90 }] }), process)).toMatchObject({ kind: 'at', stop: { name: 'Filling' } })
    expect(placeOf(unit(1, { done: LOADED, open: [{ step: 'Levitating', resource: '', since: 90 }] }), process)).toMatchObject({ kind: 'to', stop: { name: 'Filling' }, there: false })
    expect(placeOf(unit(1, { done: [...LOADED, 'Occupying_FillingModule'] }), process)).toMatchObject({ kind: 'to', stop: { name: 'Filling' }, there: true })
    expect(placeOf(unit(1, {}), process)).toMatchObject({ kind: 'to', stop: { name: 'Loading' } })
  })

  it('sends a vial out of tolerance to the rejects, and one that passed to the unloading', () => {
    const filled = [...LOADED, 'Occupying_FillingModule', 'Filling']
    expect(placeOf(unit(1, { done: filled, outcomes: { Filling: 'OutOfTolerance' } }), process)).toMatchObject({ kind: 'to', stop: { name: 'Rejecting' } })
    expect(placeOf(unit(1, { done: filled, outcomes: { Filling: 'InTolerance' } }), process)).toMatchObject({ kind: 'to', stop: { name: 'Stoppering' } })
    const inspected = [...filled, 'Stoppering', 'Capping', 'Inspection']
    const passed = vial.edges.find(edge => edge.first === 'Inspection' && edge.outcome && !/fail|reject/i.test(edge.outcome))!.outcome!.split('/').at(-1)!
    expect(placeOf(unit(1, { done: inspected, outcomes: { Filling: 'InTolerance', Inspection: passed } }), process)).toMatchObject({ kind: 'to', stop: { name: 'Unloading' } })
    expect(placeOf(unit(1, { done: [...inspected, 'Unloading'], outcomes: { Filling: 'InTolerance', Inspection: passed } }), process)).toEqual({ kind: 'past' })
  })
})

describe('BT orchestrator: a controller without a batch', () => {
  it('has no tasks, no steps and nothing that waits', () => {
    const none = viewOf({ at: 100, state: 'STOPPED' }) // all it tells after its start
    const nothing = route(none.steps, none.edges)
    expect(none).toMatchObject({ at: 100, state: 'STOPPED', units: [], next: [], solves: [] })
    expect([nothing.stops, waiting(none, nothing), resourceRows(none, nothing)]).toEqual([[], [], []])
  })
})

describe('BT orchestrator: what a vial waits for', () => {
  const filler = `${LAB}FillingModule`
  const turn = (task: string) => ({ step: 'Occupying_FillingModule', resource: filler, since: 90, waits: { for: 'turn' as const, resource: filler, task, since: 94 } })

  it('says who is there and who goes first', () => {
    const units = [unit(2, {}), unit(3, { open: [turn('t2')] })]
    expect(waiting(view({ units, held: { [filler]: 't2' } }), process)).toMatchObject([{ text: 'waits for FillingModule: vial 2 is there', since: 94, unit: { ordinal: 3 } }])
    units[1]!.open = [turn('t1')]
    expect(waiting(view({ units: [unit(1, {}), ...units], held: { [filler]: 't2' } }), process)[0]!.text).toBe('waits for FillingModule: vial 1 goes first, vial 2 is there now')
  })

  it('says to whom a module of the order goes, and that it can be handed over and taken back', () => {
    const units = [unit(2, {}), unit(3, { open: [turn('Kim')] })]
    const goes = view({ units, held: { [filler]: 't2' }, keeps: [filler], handed: { [filler]: { by: 'Kim', given: false } } })
    expect(waiting(goes, process)[0]!.text).toBe('waits for FillingModule: it goes to Kim once vial 2 is done')
    const given = view({ units: units.slice(1), keeps: [filler], handed: { [filler]: { by: 'Kim', given: true } } })
    expect(waiting(given, process)[0]!.text).toBe('waits for FillingModule: handed over to Kim')
    const row = (of: UnitsView) => resourceRows(of, process).find(row => row.id === filler)
    expect(row(given)).toMatchObject({ kept: true, handed: { by: 'Kim', given: true } })
    expect(resourceRows(goes, process).filter(row => row.kept).map(row => row.name)).toEqual(['FillingModule'])
    expect(row(view({ units }))).toMatchObject({ kept: false, handed: undefined })
  })

  it('says who has a module that is not free, another order\'s too, and what else the line does not show yet', () => {
    const condition = (step: string, resource: string, evidence: unknown[]) => ({ step, resource, since: 90, waits: { for: 'condition' as const, check: step.startsWith('Occ') ? 'Pre' : 'Await', query: 'ASK {}', subjects: [resource], since: 95, evidence: evidence as [] } })
    const claim = condition('Occupying_FillingModule', filler, [{ subject: filler, property: `${SEM}OccupiedBy`, value: 'urn:elsewhere' }])
    const units = [unit(3, { open: [claim] }), unit(4, { open: [condition('MoveToPosition_2', `${LAB}PlanarShuttle4`, [{ subject: `${LAB}PlanarShuttle4`, property: `${SEM}Location`, value: `${LAB}Dock` }])] })]
    const lines = waiting(view({ units }), process)
    expect(lines.map(line => line.text)).toEqual(['waits for FillingModule: another task is there', 'waits until the line shows what MoveToPosition_2 has done'])
    expect(lines[1]!.details).toEqual(['PlanarShuttle4: Location = Dock'])
    expect(waiting(view({ units, held: { [filler]: 't4' } }), process)[0]!.text).toBe('waits for FillingModule: vial 4 is there')
  })

  it('puts the longest wait first and says what the next vial starts on', () => {
    const units = [unit(3, { open: [turn('t2')] }), unit(2, { open: [{ ...turn('t2'), waits: { ...turn('t2').waits, since: 80 } }] })]
    const lines = waiting(view({ units, next: [{ task: 'n', starts_on: [`${LAB}PlanarShuttle1`, filler] }], held: { [`${LAB}PlanarShuttle1`]: 't3' } }), process)
    expect(lines.map(line => line.unit?.ordinal)).toEqual([2, 3, undefined])
    expect(lines[2]!.text).toBe('The next vial starts once it has PlanarShuttle1 (vial 3 is on it).')
  })

  it('says why a failed vial is still on the line', () => {
    expect(waiting(view({ units: [unit(1, { state: 'releasing', error: 'no answer', release_waits: '1 call(s) on their way' })] }), process))
      .toMatchObject([{ text: 'has failed; what it holds is let go after 1 call(s) on their way', details: ['no answer'] }])
  })
})

describe('BT orchestrator: the resources and the schedules', () => {
  it('lists the modules in the order of the process, then the shuttles, with who is there and who comes', () => {
    const filler = `${LAB}FillingModule`
    const units = [unit(1, { open: [{ step: 'Filling', resource: filler, since: 90 }] }), unit(2, {})]
    const rows = resourceRows(view({ units, held: { [filler]: 't1' }, turns: { [filler]: ['t2', 'a', 'b', 'c'] } }), process, [{ agent: 'FillingModule', id: filler, kind: 'resource', state: 'Execute', available: true }])
    expect(rows.map(row => row.name)).toEqual(['LoadingModule', 'FillingModule', 'StopperingModule', 'CappingModule', 'InspectionModule', 'RejectingModule', 'UnloadingModule', 'PlanarShuttle1', 'PlanarShuttle2'])
    expect(rows[1]).toMatchObject({ on: 'vial 1', doing: 'Filling', next: ['vial 2', '2 not started yet'], later: 1, machine: { state: 'Execute' } })
    expect(rows[7]!.carrier).toBe(true)
  })

  it('says why a schedule was made and what it changed', () => {
    const solve = { at: 1, trigger: 'drift', status: 'feasible', took: 1.2, units: 3, result: 'taken' as const, changed: [{ task: 't2', role: 'PlanarShuttle', from: `${LAB}PlanarShuttle1`, to: `${LAB}PlanarShuttle4` }] }
    expect(solveLabel(solve, view({ units: [unit(2, {})] }))).toEqual({ why: 'A step takes longer than planned', result: 'taken', changes: ['vial 2: PlanarShuttle4 in place of PlanarShuttle1'] })
    const failed = { ...solve, trigger: 'failure', result: 'superseded' as const, changed: [] }
    expect(solveLabel(failed, view({}))).toMatchObject({ why: 'A vial has failed', result: 'not taken: a vial had failed or the batch was ended meanwhile' })
    expect(solveLabel(failed, view({ product: { ...product, type: 'https://smartproductionlab.aau.dk/Product/AmpouleProduct' } })).why).toBe('An ampoule has failed')
    expect([lasting(5.6), lasting(125)]).toEqual(['6 s', '2 min 5 s'])
  })
})
