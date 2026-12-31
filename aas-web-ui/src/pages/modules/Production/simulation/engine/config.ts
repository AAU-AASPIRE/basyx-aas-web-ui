import type { Motion } from './table'

/** What a line for the simulation is made of, with the times and places the lab's has. */

export type Kind = 'filling' | 'stoppering' | 'capping' | 'inspection'
export type Place = 'W2' | 'W3' | 'N1' | 'N2' | 'E2' | 'E3'
export interface StepTime { mean: number, spread: number }

/** ``reach``: how far from the table's edge a shuttle stands at the module, mm (as the lab's AASs have it); ``time``: seconds
 * a vial, measured in the run of 22 Dec 2026. */
export const KINDS: Record<Kind, { name: string, reach: number, does: string, time: StepTime }> = {
  filling: { name: 'Filling', reach: 60, does: 'Fills the vial on its scale pedestal', time: { mean: 10.8, spread: 0.6 } },
  stoppering: { name: 'Stoppering', reach: 60, does: 'Presses the stopper in', time: { mean: 15.1, spread: 0.8 } },
  capping: { name: 'Capping', reach: 120, does: 'Crimps the cap on', time: { mean: 9.4, spread: 0.45 } },
  inspection: { name: 'Inspection', reach: 120, does: 'One camera from the side: OK or NOK', time: { mean: 2.14, spread: 0.23 } },
}
/** What a product is packed in: the lab's big vial (19 x 65 mm), its small one (12 x 32 mm), its cartridge and its 1 ml syringe. */
export const PACKS = { 'vial': 'Vial', 'small-vial': 'Small vial', 'cartridge': 'Cartridge', 'syringe': 'Syringe' }
export type Pack = keyof typeof PACKS
/** The packaging that a product's name or id tells; a vial if it tells none. */
export function packOf (product: string): Pack {
  if (/syringe/i.test(product)) {
    return 'syringe'
  }
  if (/cartridge/i.test(product)) {
    return 'cartridge'
  }
  return /small.?vial|vial.?(?:12|small)/i.test(product) ? 'small-vial' : 'vial'
}
/** The packagings on a line: those chosen, else its product's. */
export const packsOf = ({ packs, product }: Pick<LineConfig, 'packs' | 'product'>): Pack[] => packs?.length ? packs : [packOf(product ? `${product.id} ${product.name}` : '')]
export const RECIPE: Kind[] = ['filling', 'stoppering', 'capping', 'inspection']

/** The simulated table: the lab's, 3 by 4 tiles. */
export const COLUMNS = 3
export const ROWS = 4
const WIDTH = 720
const HEIGHT = 960

/** The places round the table: the side and mm along it. N3 and E4 are KUKA5's corner. */
export const PLACES: Record<Place, { side: 'W' | 'N' | 'E', at: number }> = {
  W2: { side: 'W', at: 360 },
  W3: { side: 'W', at: 600 },
  N1: { side: 'N', at: 120 },
  N2: { side: 'N', at: 360 },
  E2: { side: 'E', at: 360 },
  E3: { side: 'E', at: 600 },
}
export const PLACE_NAMES = Object.keys(PLACES) as Place[]

export type DockPose = [x: number, y: number, rz: number]
/** Where a shuttle stands at a module of this kind at this place: x, y in mm and its turn in degrees. */
export function dockOf (kind: Kind, place: Place): DockPose {
  const { side, at } = PLACES[place]
  const { reach } = KINDS[kind]
  if (side === 'N') {
    return [at, HEIGHT - reach, 0]
  }
  return side === 'W' ? [reach, at, 90] : [WIDTH - reach, at, -90]
}
export const ENDS: Record<'Infeed' | 'Outfeed' | 'Reject', DockPose> = { Infeed: [120, 120, 0], Outfeed: [600, 120, 0], Reject: [600, 840, 0] }

type Delay = readonly [median: number, p95: number]
export interface Network { name: string, note: string, answers: Delay, orders: Delay, think: Delay, loss: number, timeout: number }
/** How long messages take, in seconds. ``answers``: a question to every agent and its answers; ``orders``: one agent to one
 * other; ``think``: a plan made. Only ``measured`` is measured; the others are there to be tried out. */
export const NETWORKS = {
  measured: { name: 'As measured', note: 'Measured on 22 Dec 2026, with all agents in one process on one PC', answers: [0.0135, 0.076], orders: [0.0004, 0.0013], think: [0.012, 0.03], loss: 0, timeout: 1 },
  network: { name: 'One device per agent', note: 'Assumed: 5 ms a message', answers: [0.015, 0.08], orders: [0.005, 0.02], think: [0.012, 0.03], loss: 0, timeout: 1 },
  slow: { name: 'Slow network', note: 'Assumed: 100 ms a message', answers: [0.1, 0.35], orders: [0.1, 0.35], think: [0.012, 0.03], loss: 0, timeout: 1 },
  lossy: { name: 'Lossy network', note: 'Assumed: 20 ms a message, 2 % lost', answers: [0.02, 0.1], orders: [0.02, 0.1], think: [0.012, 0.03], loss: 0.02, timeout: 1 },
} satisfies Record<string, Network>
export type NetworkName = keyof typeof NETWORKS

export const POLICIES = { 'earliest-finish': 'Earliest finish', 'nearest': 'Nearest module', 'fastest': 'Fastest module', 'least-loaded': 'Least booked' }
export type Policy = keyof typeof POLICIES
export const RULES = { state: 'Open, filled vials first', fifo: 'First in, first out' }
export type Rule = keyof typeof RULES
/** ``scheduler``: the lab's own central control, bt-controller. ``central``: a simplified controller that knows everything, in
 * the page's own model only. */
export const CONTROL = { agents: 'Agents', scheduler: 'Scheduler and behaviour trees', central: 'Simplified central controller' }
export type Control = keyof typeof CONTROL

/** What a module is in a live run, if not simulated only: ``shadow``: simulated, but it follows the real module; ``real``: the real module
 * itself, which then moves. */
export type Source = 'shadow' | 'real'
/** A module at its place. ``faultEvery``: a fault every so many vials (0: none), over after ``repair`` seconds; ``aas``: the AAS of the
 * real module that it is, as far as known. */
export interface LineModule { kind: Kind, place: Place, time?: StepTime, faultEvery?: number, repair?: number, aas?: string, source?: Source }

export interface LineConfig {
  name: string
  /** The product it makes (its AAS), whose steps ``recipe`` has then; none: the steps were chosen here. */
  product?: { id: string, name: string }
  /** What they are packed in, one or two in one batch: a shuttle has the holder of one of them, by turns. Only seen: a step takes as long. */
  packs?: Pack[]
  modules: LineModule[]
  shuttles: number
  vials: number
  recipe: Kind[]
  load: number
  unload: number
  /** The share of vials inspection rejects. */
  reject: number
  /** The share of fills that come out short: such a vial is topped up. This and the stocks are the agents' only. */
  short: number
  /** Stoppers or caps that a module holds when full (0: they never run out), and the seconds until somebody is there to refill it,
   * a person or the mobile robot (0: does not come). */
  pieces: number
  person: number
  robot: number
  /** A module asks for its refill before it is empty, and not only at its low mark. */
  ahead: boolean
  control: Control
  policy: Policy
  rule: Rule
  /** Steps after the next one that a plan looks at. */
  lookAhead: number
  network: NetworkName
  motion: Partial<Motion>
}

/** The most shuttles the layout has room for. */
export const MOST_SHUTTLES = 7

/** The agents' ways, as the lab's line has them. The lab's scheduler takes none of them, so its line is estimated with these. */
export const AGENTS_WAYS = { policy: 'earliest-finish', rule: 'state', lookAhead: 0, network: 'measured' } as const

/** The lab's line as it ran on 22 Dec 2026. */
export function labLine (): LineConfig {
  return {
    name: 'The lab\'s line',
    modules: [{ kind: 'stoppering', place: 'W2' }, { kind: 'capping', place: 'N1' }, { kind: 'filling', place: 'N2' }, { kind: 'inspection', place: 'E2' }, { kind: 'stoppering', place: 'E3' }],
    shuttles: 3,
    vials: 12,
    recipe: [...RECIPE],
    load: 2,
    unload: 2,
    reject: 0,
    short: 0,
    pieces: 0,
    person: 120,
    robot: 0,
    ahead: true,
    control: 'agents',
    ...AGENTS_WAYS,
    motion: {},
  }
}

/** The modules' names, numbered where there are several of a kind (Stoppering, Stoppering 2). */
export function moduleNames (modules: LineModule[]): string[] {
  const count = new Map<Kind, number>()
  return modules.map(({ kind }) => {
    const n = (count.get(kind) ?? 0) + 1
    count.set(kind, n)
    return `${KINDS[kind].name}${n > 1 ? ` ${n}` : ''}`
  })
}

/** What keeps a line from running at all, in plain words. */
export function lacks (config: Pick<LineConfig, 'modules' | 'recipe'>): string[] {
  if (config.recipe.length === 0) {
    return ['The vial has no steps']
  }
  const kinds = new Set(config.modules.map(module => module.kind))
  return [...new Set(config.recipe)].filter(kind => !kinds.has(kind)).map(kind => `No module does ${KINDS[kind].name.toLowerCase()}`)
}

const arePacks = (packs?: unknown) => packs === undefined || (Array.isArray(packs) && [1, 2].includes(packs.length) && packs.every(pack => pack in PACKS))
const within = (value: unknown, least: number, most: number) => typeof value === 'number' && value >= least && value <= most

/** A line from a file or the browser's store, or undefined when it is none. */
export function parseLine (found: any): LineConfig | undefined {
  const line = { ...labLine(), ...found } as LineConfig
  const modules = Array.isArray(found?.modules) && line.modules.every(module => module?.kind in KINDS && module.place in PLACES
    && (!module.time || (within(module.time.mean, 0.1, 600) && within(module.time.spread, 0, 100)))
    && within(module.faultEvery ?? 0, 0, 10_000) && within(module.repair ?? 60, 1, 3600)
    && ['undefined', 'string'].includes(typeof module.aas) && (!module.source || (module.aas && ['shadow', 'real'].includes(module.source))))
  return modules && new Set(line.modules.map(module => module.place)).size === line.modules.length
    && (!line.product || (typeof line.product.id === 'string' && typeof line.product.name === 'string'))
    && arePacks(line.packs) && Array.isArray(line.recipe) && line.recipe.every(kind => kind in KINDS)
    && Number.isInteger(line.shuttles) && within(line.shuttles, 1, MOST_SHUTTLES) && Number.isInteger(line.vials) && within(line.vials, 1, 200)
    && within(line.load, 0, 60) && within(line.unload, 0, 60) && within(line.reject, 0, 1) && within(line.short, 0, 1)
    && Number.isInteger(line.pieces) && within(line.pieces, 0, 1000) && within(line.person, 0, 3600) && within(line.robot, 0, 3600)
    && typeof line.ahead === 'boolean' && within(line.lookAhead, 0, 3)
    && line.control in CONTROL && line.policy in POLICIES && line.rule in RULES && line.network in NETWORKS
    && typeof line.motion === 'object' && Object.values(line.motion).every(value => within(value, 0, 100_000))
    ? { ...line, name: String(line.name).slice(0, 80) }
    : undefined
}
