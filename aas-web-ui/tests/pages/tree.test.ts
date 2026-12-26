import type { Group } from '../../src/pages/modules/Production/tree'
import type { LeafNode, ProcessEdge, ProcessStep, Unit, UnitsView } from '../../src/pages/modules/Production/units'
import { describe, expect, it } from 'vitest'
import { groupsOf, groupState, insideOf, standingOf, stepNow, withoutScripts } from '../../src/pages/modules/Production/tree'
import { nounOf, route, unitName } from '../../src/pages/modules/Production/units'
import vial from './units.tree.json'

const SEM = 'https://smartproductionlab.aau.dk/semantics/'
// The tree bt-controller compiles for a vial (Order0086), as its GET /units tells it.
const steps = vial.steps as ProcessStep[]
const process = route(steps, vial.edges as ProcessEdge[])
const groups = groupsOf(process, vial.branches)
const leaves = vial.leaves as Record<string, LeafNode>

function unit (more: Partial<Unit>): Unit {
  return { unit: 'urn:unit:1', task: 't1', ordinal: 1, state: 'running', assigned: {}, began: 90, done: [], outcomes: {}, open: [], ...more }
}
function view (more: Partial<UnitsView>): UnitsView {
  return { at: 100, state: 'EXECUTE', units: [], to_come: 0, next: [], turns: {}, held: {}, solves: [], ...more }
}
const branchOf = (all: Group[], step: string) => all.flatMap(group => group.branches.map(branch => ({ group: group.label, ...branch }))).find(branch => branch.steps.some(item => item.name === step))!

describe('BT orchestrator: a task\'s tree in groups', () => {
  it('follows the process, what is done when a step goes wrong right behind it', () => {
    expect(groups.map(group => group.label)).toEqual([
      'Loading', 'Filling', 'Rejecting after Filling', 'Stoppering', 'Capping', 'Inspection', 'Rejecting after Inspection', 'Unloading',
    ])
  })

  it('has each branch of the tree once', () => {
    expect(groups.flatMap(group => group.branches.map(branch => branch.steps.map(step => step.name))).toSorted()).toEqual(vial.branches.toSorted())
  })

  it('puts what starts with a step beside it, and what comes after the last step with that one', () => {
    expect(branchOf(groups, 'Releasing_LoadingModule').group).toBe('Filling') // as the shuttle leaves for it
    expect(branchOf(groups, 'Occupying_PlanarShuttle1').group).toBe('Loading')
    expect(branchOf(groups, 'Levitating_3').group).toBe('Rejecting after Filling')
    expect(branchOf(groups, 'Releasing_PlanarShuttle1_2').group).toBe('Rejecting after Filling')
    expect(branchOf(groups, 'Releasing_PlanarShuttle1').group).toBe('Unloading')
  })

  it('says when a branch begins, and what its steps do not end before', () => {
    const when = (step: string) => branchOf(groups, step).when
    expect(when('Occupying_PlanarShuttle1')).toEqual(['at once'])
    expect(when('MoveToPosition')).toEqual(['once 01 has its turn'])
    expect(when('Levitating')).toEqual(['after 08', 'only if 08 answers InTolerance'])
    expect(when('MoveToPosition_5')).toEqual(['after 25 and once 26 has its turn'])
    expect(when('Releasing_CappingModule')).toEqual(['once 27 has started'])
    expect(branchOf(groups, 'MoveToPosition_5').steps[0]).toMatchObject({ number: '27', notBefore: ['26'] })
  })

  it('needs no claim, no carrier and no step it knows', () => {
    const line = [{ name: 'Milling', capability: 'urn:Milling', role: 'Mill', refines: true, number: 0 }, { name: 'Taking', capability: 'urn:Taking', role: 'Arm', number: 1 }, { name: 'Pressing', capability: 'urn:Pressing', role: 'Press', refines: true, number: 2 }]
    const one = groupsOf(route(line, [{ first: 'Milling', second: 'Taking' }, { first: 'Taking', second: 'Pressing' }]), [['Milling', 'Taking', 'Pressing']])
    expect(one.map(group => [group.label, group.branches.length])).toEqual([['Milling to Pressing', 1]])
    // an operator's steps side by side, with nothing the product's own among them
    const hands = [{ name: 'Clearing', capability: 'urn:Clearing', role: 'Operator', number: 0 }, { name: 'Refilling', capability: 'urn:Refilling', role: 'Operator', number: 1 }]
    expect(groupsOf(route(hands, []), [['Clearing'], ['Refilling']]).map(group => [group.label, group.branches.length])).toEqual([['Steps', 2]])
    expect(groupsOf(route())).toEqual([])
    expect(groupsOf(process)).toEqual([]) // a bt-controller that does not tell its branches
  })
})

describe('BT orchestrator: how a task\'s steps stand', () => {
  const now = unit({
    done: ['Loading', 'Filling'], times: [[0, 2.5], [3, 4.5]], skipped: ['Rejecting', 'Levitating_3'], failed: ['Capping'],
    open: [{ step: 'Stoppering', resource: '', since: 95 }, { step: 'Occupying_CappingModule', resource: '', since: 96, waits: { for: 'turn', resource: '', task: '', since: 98 } }],
  })
  const standing = (step: string) => standingOf(view({ units: [now] }), now, step)

  it('says what ran and when, what runs or waits and for how long, and what it does not take', () => {
    expect(standing('Filling')).toEqual({ state: 'ran', from: 3, took: 1.5 })
    expect(standing('Stoppering')).toEqual({ state: 'runs', from: 5, took: 5 })
    expect(standing('Occupying_CappingModule')).toEqual({ state: 'waits', from: 6, took: 2 })
    expect(standing('Rejecting')).toEqual({ state: 'skipped' })
    expect(standing('Capping')).toEqual({ state: 'failed' })
    expect(standing('Unloading')).toEqual({ state: 'to come' })
    expect(standingOf(view({}), unit({ done: ['Loading'] }), 'Loading')).toEqual({ state: 'ran', from: undefined, took: undefined })
  })

  it('finds the group a task is in', () => {
    const state = (label: string, of = standing) => groupState(groups.find(group => group.label === label)!, of)
    expect(state('Stoppering')).toBe('runs')
    expect(state('Capping')).toBe('failed')
    expect(state('Unloading')).toBe('to come')
    expect(state('Rejecting after Filling', () => ({ state: 'skipped' }))).toBe('skipped')
  })

  it('follows what runs, else what waits, and stays with a step until it has ended', () => {
    const open = (step: string, since: number, waits = false) => ({ step, resource: '', since, ...(waits ? { waits: { for: 'turn' as const, resource: '', task: '', since } } : {}) })
    const at = (more: Partial<Unit>, shown?: string) => stepNow(unit(more), process, shown)
    expect(at({ open: [open('Occupying_StopperingModule', 90, true), open('MoveToPosition_3', 92)] })).toBe('MoveToPosition_3')
    expect(at({ open: [open('Occupying_StopperingModule', 90, true)] }, 'MoveToPosition_3')).toBe('Occupying_StopperingModule')
    expect(at({ open: [open('Releasing_LoadingModule', 95), open('Filling', 94)] })).toBe('Filling') // the process's own first
    expect(at({ open: [open('Releasing_LoadingModule', 95), open('MoveToPosition_2', 94)] }, 'MoveToPosition_2')).toBe('MoveToPosition_2')
    // between two steps, and after the last
    expect(at({ done: ['Loading', 'Filling'], times: [[0, 2], [3, 9]] }, 'Filling')).toBe('Filling')
    expect(at({ done: ['Unloading', 'Loading'], times: [[60, 70], [0, 2]], state: 'succeeded' })).toBe('Unloading')
    expect(at({})).toBeUndefined()
  })

  it('calls a task by what the product\'s asset type says it makes, and knows no product itself', () => {
    const made = (type: string) => ({ id: 'urn:product', name: 'A product', type: `https://smartproductionlab.aau.dk/Product/${type}` })
    expect(unitName(view({ units: [now], kind: 'production', product: made('VialProduct') }), 't1')).toBe('vial 1')
    expect(nounOf({ kind: 'production', product: made('SyringeProduct') })).toBe('syringe')
    expect(nounOf({ kind: 'production', product: made('GearBox') })).toBe('gear box')
    // no product told (an older controller), and a changeover or a repair, which make nothing
    expect(nounOf({})).toBe('unit')
    expect(unitName(view({ units: [now], kind: 'production' }), 't1')).toBe('unit 1')
    expect(unitName(view({ units: [now], kind: 'maintenance' }), 't1')).toBe('task 1')
  })
})

describe('BT orchestrator: what is inside a step', () => {
  const has = (name: string) => steps.find(step => step.name === name)!.has

  it('gives each node its letter, a node before its children, and marks what has nothing to do', () => {
    // Step, Sequence, Pre awaited, Pre, Start, While the call runs, Invariant (asked and set back), No earlier than, Call, Planned
    // outcome, Post: a move of Order0087 as bt-controller told it
    const [sequence] = insideOf(leaves.Leaf, has('MoveToPosition_8'), 'RRSSSRIRRII')
    expect(sequence!.children.map(node => [node.name, node.state, node.idle])).toEqual([
      ['Pre awaited', 'succeeded', true], ['Pre', 'succeeded', false], ['Start', 'succeeded', true], ['While the call runs', 'running', false],
      ['Planned outcome', 'idle', true], ['Post', 'idle', false],
    ])
    const [invariant, ends] = sequence!.children.at(3)!.children
    expect([invariant!.state, ends!.idle, ends!.children.at(0)]).toMatchObject(['succeeded', false, { name: 'Call', state: 'running' }])
  })

  it('knows no states of a step that is not under way, and no inside where the controller tells none', () => {
    expect(insideOf(leaves.Leaf, has('Filling'))[0]!.children.every(node => node.state === undefined)).toBe(true)
    expect(insideOf(undefined)).toEqual([])
  })

  it('leaves out the scripts that only set a variable, and says how many', () => {
    const all = insideOf(leaves.OccupyLeaf, has('Occupying_FillingModule'))
    const names = (nodes: typeof all): string[] => nodes.flatMap(node => [node.name, ...names(node.children)])
    const { nodes, left } = withoutScripts(all)
    expect(names(all).length - names(nodes).length).toBe(left)
    expect(left).toBe(4)
    expect(names(nodes)).toEqual(expect.arrayContaining(['Turn', 'May begin', 'Free of other tasks', 'Call', 'Claim pauses']))
  })
})

it('names the capabilities by the semantics it was written for', () => {
  expect(steps.some(step => step.capability === `${SEM}Occupying`)).toBe(true)
})
