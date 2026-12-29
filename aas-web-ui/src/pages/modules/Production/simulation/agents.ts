import type { LineConfig } from './engine/config'
import type { RunResult } from './engine/run'
import { dockOf, KINDS, moduleNames, NETWORKS } from './engine/config'
import { MOTION } from './engine/table'

/** The line run by the real agents: aaspire-mas's own code with the planar controller's planner on its simulated table, in
 * simulated time (``python -m aaspire_mas.simulation``). The service takes a line and answers with a JSON line per run, as
 * each ends; a run has the form of the page's own model's. The service of the lab's scheduler (aaspire-tools,
 * ``python -m modsim``) is asked and answers in the same way. */

/** What a move takes on the table beyond its motion, each engine fitted by itself to the real run of 22 Dec 2026: the
 * planner's shuttles set off and stop later by themselves than the model's. */
const OVERHEAD = 0.1

/** Who refills the modules, a trip's price in seconds of a module standing still. That a person at the line costs twice as much is
 * assumed: in an isolator it is an intervention. */
const HELPERS = [['person', 'Operator', 60], ['robot', 'Mobile robot', 30]] as const
/** The stocks of the modules that use pieces up, and who refills them. */
function stocks (line: LineConfig) {
  const kept = { capacity: line.pieces, low: Math.min(line.pieces - 1, Math.max(1, Math.round(0.3 * line.pieces))) }
  const by = HELPERS.filter(([who]) => line[who] > 0).map(([who, id, price]) => ({ id, reach: line[who], price }))
  return { stock: { stoppering: kept, capping: kept }, refill: { by, ahead: line.ahead } }
}

/** A line as the service takes it. Only a ``live`` run has to do with real modules. */
export function lineRequest (line: LineConfig, live = false) {
  const { modules, product, recipe, shuttles, vials, load, unload, reject, short, pieces, control, policy, rule, lookAhead, network, motion } = line
  const names = moduleNames(modules)
  const { answers, orders, think, loss } = NETWORKS[network]
  const { speed, accel, turnSpeed, turnAccel, overhead } = { ...MOTION, ...motion }
  return {
    modules: modules.map(({ kind, place, time, faultEvery = 0, repair = 60, aas, source }, i) => {
      const { mean, spread } = time ?? KINDS[kind].time
      return { id: names[i]!, kind, dock: dockOf(kind, place), seconds: mean, spread, faultEvery, repair, ...(live && source && { source, aas }) }
    }),
    recipe,
    ...(product && { product: product.id }), // the scheduler goes by the process of its newest order
    shuttles,
    vials,
    load,
    unload,
    reject,
    ...(control === 'agents' && short > 0 && { short }),
    ...(control === 'agents' && pieces > 0 && stocks(line)),
    policy,
    rule,
    lookAhead,
    motion: { speed, accel, turnSpeed, turnAccel, overhead: Math.max(0, OVERHEAD + overhead - MOTION.overhead) },
    network: { answers, orders, think, loss },
  }
}

/** A run as the page has one: its modules at their places. */
export function placed ({ modules }: LineConfig, run: RunResult): RunResult {
  const names = moduleNames(modules)
  const at = <T extends { id: string }>(module: T) => ({ ...module, place: modules[names.indexOf(module.id)]!.place })
  return { ...run, modules: run.modules.map(module => at(module)), ...(run.log && { log: { ...run.log, moduleSteps: run.log.moduleSteps.map(module => at(module)), problems: run.problems ?? [], refills: run.refills?.stays } }) }
}

/** The rows of a text that comes in pieces. */
export async function* rows (pieces: AsyncIterable<string>): AsyncGenerator<string> {
  let rest = ''
  for await (const piece of pieces) {
    const parts = (rest + piece).split('\n')
    rest = parts.pop()!
    yield* parts.filter(Boolean)
  }
}
async function* piecesOf (body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        return
      }
      yield decoder.decode(value, { stream: true })
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}

export interface AskAgents {
  /** The seeds whose runs come with everything that happened. */
  log?: number[]
  signal?: AbortSignal
  /** Told of each run as it ends. */
  each?: (run: RunResult) => void
  /** Told of a run in ``log`` while it is still computed, as far as it is: its ``span`` is the time it has come to. Only the
   * scheduler's service does so. */
  soFar?: (run: RunResult) => void
}

/** The service at ``url`` (asked for each time: the AAS server may be changed). */
export function createAgents (url: () => string) {
  async function answer (path: string, init?: RequestInit): Promise<Response> {
    const found = await fetch(`${url()}${path}`, init).catch(error => {
      if (init?.signal?.aborted) {
        throw error
      }
      throw new Error(`the simulation service (${url()}) does not answer`)
    })
    if (!found.ok) {
      const { error } = await found.json().catch(() => ({ error: '' }))
      throw new Error(error || `the simulation service (${url()}) says ${found.status}`)
    }
    return found
  }

  /** How many runs it does at a time, whether a run can be watched as it is computed, and whether it follows the real modules (``field``)
   * and may run them (``commands``); ``stocks``: whether its modules can run out, and its fills come out short. */
  async function about (): Promise<{ workers: number, live: boolean, field: boolean, commands: boolean, stocks: boolean }> {
    const { workers, live = false, field = false, commands = false, stocks = false } = await (await answer('/simulate', { signal: AbortSignal.timeout(4000) })).json()
    return { workers, live, field, commands, stocks }
  }

  /** The line's runs with these seeds, in their order. */
  async function runs (config: LineConfig, seeds: number[], { log = [], signal, each, soFar }: AskAgents = {}): Promise<RunResult[]> {
    const body = JSON.stringify({ line: lineRequest(config), seeds, log, ...(soFar && { follow: true }) })
    const { body: stream } = await answer('/simulate/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal })
    const found: RunResult[] = []
    for await (const row of rows(piecesOf(stream!))) {
      const { partial, ...told } = JSON.parse(row)
      const run = placed(config, told)
      if (partial) {
        soFar?.(run)
        continue
      }
      found.push(run)
      each?.(run)
    }
    if (found.length < seeds.length) {
      throw new Error('the simulation service broke off')
    }
    return found.toSorted((a, b) => a.seed - b.seed)
  }

  return { about, runs }
}
export type Agents = ReturnType<typeof createAgents>
