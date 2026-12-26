/** The behaviour tree of one task as the page BT orchestrator draws it: the branches of its Parallel in groups, how each step
 * stands, and what is inside one. All of it is bt-controller's answer (``GET /units``); nothing here knows a step by its name. */
import type { LeafNode, ProcessStep, Route, Stop, Unit, UnitsView } from './units'
import { OCCUPYING, reach, short } from './units'

/** A step's place in the tree: its number, and the numbers of the steps it ends no earlier than. */
export interface TreeStep { name: string, number: string, step: ProcessStep, notBefore: string[] }
/** One branch of the Parallel: when it begins, in words, and the steps it runs one after the other. */
export interface Branch { key: string, when: string[], steps: TreeStep[] }
/** The branches around one of the process's stops. */
export interface Group { key: string, label: string, branches: Branch[] }

const two = (number: number) => String(number).padStart(2, '0')
const listed = (items: string[], word = 'and') => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1)}`

/** The tree's branches by the stop they are about. In the tree they all hang side by side on one Parallel, most of them claims and
 * moves; the groups are only for reading. What starts with another step belongs to that one's stop, else to the next stop ahead,
 * else to the last one behind. After a stop comes first the way that ends soonest: where a step's outcome branches, what is done
 * when it goes wrong stands right behind it. */
export function groupsOf (process: Route, branches: string[][] = []): Group[] {
  const { stops, steps, edges } = process
  const to = reach(edges)
  const numberOf = (name: string) => steps.get(name)?.number ?? steps.size
  const byNumber = (a: string, b: string) => numberOf(a) - numberOf(b)
  const known = branches.map(branch => branch.filter(name => steps.has(name))).filter(branch => branch.length > 0)

  // Stops one branch runs one after the other are one group.
  const head = new Map<string, string>(stops.map(stop => [stop.name, stop.name]))
  for (const branch of known) {
    const own = branch.filter(name => head.has(name))
    for (const name of own) {
      head.set(name, own[0]!)
    }
  }
  const stopOf = (name: string, seen = new Set<string>()): string | undefined => {
    if (head.has(name)) {
      return head.get(name)
    }
    const partner = edges.find(edge => edge.second === name && edge.relation === 'StartToStart' && !seen.has(edge.first))
    if (partner) {
      return stopOf(partner.first, seen.add(name))
    }
    const nearest = (found: Stop[], order: 1 | -1) => found.toSorted((a, b) => order * (a.column - b.column) || byNumber(a.name, b.name))[0]
    const stop = nearest(stops.filter(stop => to(name).has(stop.name)), 1) ?? nearest(stops.filter(stop => to(stop.name).has(name)), -1)
    return stop && head.get(stop.name)
  }

  const groups = new Map<string, Branch[]>()
  for (const branch of known.toSorted((a, b) => byNumber(a[0]!, b[0]!))) {
    const key = branch.map(name => head.get(name)).find(Boolean) ?? stopOf(branch[0]!) ?? ''
    groups.set(key, [...(groups.get(key) ?? []), {
      key: branch[0]!,
      when: beginsWhen(branch[0]!, process),
      steps: branch.map(name => ({ name, number: two(numberOf(name)), step: steps.get(name)!, notBefore: edges.filter(edge => edge.second === name && edge.relation === 'EndToEnd').map(edge => two(numberOf(edge.first))) })),
    }])
  }
  const labels = (key: string) => {
    const own = stops.filter(stop => head.get(stop.name) === key)
    return own.length > 1 ? `${own[0]!.label} to ${own.at(-1)!.label}` : own[0]?.label ?? 'Steps'
  }
  return inOrder([...groups.keys()], to, byNumber).map(key => ({ key, label: labels(key), branches: groups.get(key)! }))
}

/** The stops one after the other, as far as each leads to the next; where several can come, the one that goes on from the last,
 * then the one with the least behind it, then the tree's own order. */
function inOrder (keys: string[], to: (from: string) => Set<string>, byNumber: (a: string, b: string) => number): string[] {
  const placed: string[] = []
  const left = new Set(keys)
  const behind = (key: string) => keys.filter(other => to(key).has(other)).length
  const last = (key: string) => placed.findLastIndex(other => to(other).has(key))
  while (left.size > 0) {
    const free = [...left].filter(key => [...left].every(other => other === key || !to(other).has(key)))
    const next = (free.length > 0 ? free : [...left]).toSorted((a, b) => last(b) - last(a) || behind(a) - behind(b) || byNumber(a, b))[0]!
    placed.push(next)
    left.delete(next)
  }
  return placed
}

/** When a step's branch begins, from the edges into it: "after 06, 07", "once 04 has its turn", "only if 08 answers InTolerance". */
function beginsWhen (name: string, { steps, edges }: Route): string[] {
  const into = edges.filter(edge => edge.second === name && edge.relation !== 'EndToEnd')
  const number = (step: string) => two(steps.get(step)?.number ?? steps.size)
  const numbers = (found: typeof into) => [...new Set(found.map(edge => number(edge.first)))]
  const after = numbers(into.filter(edge => edge.relation === undefined))
  const withIt = into.filter(edge => edge.relation === 'StartToStart')
  const turn = numbers(withIt.filter(edge => steps.get(edge.first)?.capability === OCCUPYING))
  const started = numbers(withIt.filter(edge => steps.get(edge.first)?.capability !== OCCUPYING))
  const first = [
    after.length > 0 && `after ${after.join(', ')}`,
    turn.length > 0 && `once ${listed(turn)} ${turn.length > 1 ? 'have their' : 'has its'} turn`,
    started.length > 0 && `once ${listed(started)} ${started.length > 1 ? 'have' : 'has'} started`,
  ].filter(Boolean).join(' and ')
  const guards = [...new Set(into.filter(edge => edge.outcome !== undefined).map(edge => `${number(edge.first)} answers ${short(edge.outcome)}`))]
  return [first || 'at once', ...(guards.length > 0 ? [`only if ${listed(guards, 'or')}`] : [])]
}

/** How a step stands for a task. ``from``, ``took``: in seconds, after the task's first step; an open one's until now. */
export interface Standing { state: 'to come' | 'waits' | 'runs' | 'ran' | 'failed' | 'skipped', from?: number, took?: number }

export function standingOf (view: UnitsView, unit: Unit, step: string): Standing {
  const open = unit.open.find(item => item.step === step)
  if (open) {
    return { state: open.waits ? 'waits' : 'runs', from: unit.began === undefined ? undefined : open.since - unit.began, took: Math.max(0, view.at - (open.waits?.since ?? open.since)) }
  }
  const index = unit.done.indexOf(step)
  if (index !== -1) {
    const time = unit.times?.[index]
    return { state: 'ran', from: time?.[0], took: time && time[1] - time[0] }
  }
  if (unit.failed?.includes(step)) {
    return { state: 'failed' }
  }
  return { state: unit.skipped?.includes(step) ? 'skipped' : 'to come' }
}

/** The step whose inside is worth looking at now: one that runs, else one that waits, the process's own before the claims and
 * moves. It stays until that step has ended (``shown``), and between two steps and after the last. */
export function stepNow (unit: Unit, { stops }: Route, shown?: string): string | undefined {
  for (const open of [unit.open.filter(item => !item.waits), unit.open.filter(item => item.waits)]) {
    if (open.some(item => item.step === shown)) {
      return shown
    }
    if (open.length > 0) {
      return (open.find(item => stops.some(stop => stop.name === item.step)) ?? open.toSorted((a, b) => b.since - a.since)[0]!).step
    }
  }
  if (shown !== undefined && unit.done.includes(shown)) {
    return shown
  }
  const ended = (step: string) => unit.times?.[unit.done.indexOf(step)]?.[1] ?? 0
  return unit.done.toSorted((a, b) => ended(b) - ended(a))[0]
}

/** How a group stands: what one looks for first is where the task is now. */
export function groupState (group: Group, standing: (step: string) => Standing): Standing['state'] {
  const states = new Set(group.branches.flatMap(branch => branch.steps.map(step => standing(step.name).state)))
  for (const state of ['failed', 'runs', 'waits'] as const) {
    if (states.has(state)) {
      return state
    }
  }
  if (states.has('to come')) {
    return 'to come'
  }
  return states.has('ran') ? 'ran' : 'skipped'
}

/** What the nodes of bt-controller's templates (src/bt/templates.cpp) are there for; one without a line here shows its type. */
export const HINTS: Record<string, string> = {
  'Turn': 'waits for its turn in the schedule',
  'Pre awaited': 'waits while its partner runs',
  'Pre': 'does the state allow it?',
  'Start': 'writes the Start effects',
  'What waits for the turn': 'succeeds either way',
  'The turn has come': 'may the way there begin?',
  'Something waits': 'is there a way to begin?',
  'Free, or with a unit': 'is the resource free, or about to be?',
  'May begin': 'lets it begin',
  'While the call runs': 'checks the first at every tick',
  'Invariant': 'does it still hold?',
  'No earlier than': 'waits for another step\'s end',
  'Call': 'the skill, through the AAS',
  'Until the resource serves the task': 'tries again',
  'Claim attempt': 'the first that works',
  'Free of other tasks': 'waits until it is',
  'Not a refusal': 'then it is over',
  'Claim pauses': '0.2 s, then again',
  'Planned outcome': 'as the plan assumed?',
  'Post': 'does the line show it?',
  'Claimed': 'or given up?',
}

/** A node inside a step: how it stands now, where the step is under way, and whether it has nothing to do in this step. */
export interface InsideNode { key: string, name: string, type: string, kind: LeafNode['kind'], state?: 'idle' | 'running' | 'succeeded' | 'failed' | 'skipped', idle: boolean, children: InsideNode[] }

const LETTERS: Record<string, InsideNode['state']> = { I: 'idle', R: 'running', S: 'succeeded', F: 'failed', K: 'skipped' }

/** The tree inside a step, below the node that stands for the step itself (it only writes the trace). */
export function insideOf (template: LeafNode | undefined, has: string[] = [], letters?: string): InsideNode[] {
  let at = 0
  const walk = (node: LeafNode): InsideNode => {
    const key = String(at)
    const state = letters === undefined ? undefined : LETTERS[letters[at] ?? '']
    at += 1
    const children = (node.children ?? []).map(child => walk(child))
    // A reactive sequence asks its first ones at every tick and sets them back once a later one runs: so far they held.
    if (node.type === 'ReactiveSequence') {
      const running = children.findIndex(child => child.state === 'running')
      for (const child of children.slice(0, Math.max(0, running))) {
        child.state = 'succeeded'
      }
    }
    return { key, name: node.name, type: node.type, kind: node.kind, state, idle: node.of !== undefined && !has.includes(node.of), children }
  }
  return template ? walk(template).children : []
}

/** The tree without its bookkeeping (scripts that only set a variable), and how many nodes that leaves out. */
export function withoutScripts (nodes: InsideNode[]): { nodes: InsideNode[], left: number } {
  const kept = nodes.filter(node => HINTS[node.name] || !['Script', 'AlwaysFailure', 'AlwaysSuccess'].includes(node.type)).map(node => ({ node, below: withoutScripts(node.children) }))
  return { nodes: kept.map(({ node, below }) => ({ ...node, children: below.nodes })), left: nodes.length - kept.length + kept.reduce((sum, { below }) => sum + below.left, 0) }
}
