import type { Kind, LineConfig, LineModule, Place, Policy } from './config'
import type { AgentsDid, ModuleUse, Parts, RunResult } from './run'
import { PLACE_NAMES } from './config'
import { run } from './run'

/** Test runs: a line run several times, two lines compared on the same random numbers, and the search for the best one. */

/** Student's t for a 95 % interval, by the number of runs less one. */
const T95 = [0, 12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.1, 2.09, 2.09]

/** A mean and the half-width of its 95 % interval (null for a single run). */
export interface Stat { mean: number, half: number | null, n: number }
export function stat (values: number[]): Stat {
  const n = values.length
  const mean = values.reduce((sum, value) => sum + value, 0) / n
  const half = n < 2 ? null : (T95[n - 1] ?? 1.96) * Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1) / n)
  return { mean, half, n }
}

/** What is compared; ``up``: more is better. */
export const MEASURES = {
  rate: { name: 'Vials per hour', unit: '/h', up: true, digits: 0 },
  span: { name: 'Batch time', unit: 's', up: false, digits: 0 },
  exposed: { name: 'Filled and open', unit: 's', up: false, digits: 1 },
  flow: { name: 'Time on the line per vial', unit: 's', up: false, digits: 0 },
}
export type Measure = keyof typeof MEASURES
const MEASURE_NAMES = Object.keys(MEASURES) as Measure[]

export interface Job { config: LineConfig, seed: number }
export type Ask = (jobs: Job[]) => Promise<RunResult[]>
/** ``agents``, ``computing`` (s): of the real agents' runs only. */
export interface Means extends Record<Measure, Stat> { steady: Stat, messages: Stat, parts: Parts, modules: ModuleUse[], agents?: AgentsDid, computing?: number, refills?: { trips: number, empty: number } }
/** What a run came from: the real agents (aaspire-mas), the lab's scheduler and behaviour trees (aaspire-tools, modsim, with
 * bt-controller), or the page's own model. */
export const ENGINES = { agents: 'the real agents', scheduler: 'the real scheduler', model: 'the quick model' }
export type Engine = keyof typeof ENGINES
export type Real = Exclude<Engine, 'model'>
/** Runs of one line brought together. ``means``: of the runs that came to their end, if any did. ``givenUp``: vials per batch
 * given up, and why. */
export interface Outcome { by: Engine, givenUp: number, gaveUp: string, config: LineConfig, runs: number, failed: number, why: string, seeds: Pick<RunResult, 'seed' | 'ok' | Measure>[], means?: Means }

export function gather (config: LineConfig, runs: RunResult[], by: Engine = 'model'): Outcome {
  const good = runs.filter(result => result.ok)
  const outcome: Outcome = {
    by,
    givenUp: runs.reduce((sum, result) => sum + (result.givenUp ?? 0), 0) / runs.length,
    gaveUp: runs.find(result => result.ok && result.givenUp)?.why ?? '',
    config,
    runs: runs.length,
    failed: runs.length - good.length,
    why: runs.find(result => !result.ok)?.why ?? '',
    seeds: runs.map(({ seed, ok, rate, span, exposed, flow }) => ({ seed, ok, rate, span, exposed, flow })),
  }
  if (good.length === 0) {
    return outcome
  }
  const of = (value: (result: RunResult) => number) => stat(good.map(result => value(result)))
  const measures = Object.fromEntries(MEASURE_NAMES.map(name => [name, of(result => result[name])])) as Record<Measure, Stat>
  const part = (name: keyof Parts) => of(result => result.parts[name]).mean
  outcome.means = {
    ...measures,
    steady: of(result => result.steady),
    messages: of(result => result.messages),
    parts: { work: part('work'), handling: part('handling'), move: part('move'), wait: part('wait'), talk: part('talk') },
    modules: good[0]!.modules.map((module, i) => ({
      ...module,
      used: of(result => result.modules[i]!.used).mean,
      down: of(result => result.modules[i]!.down).mean,
      done: of(result => result.modules[i]!.done).mean,
    })),
  }
  if (good.every(result => result.agents)) {
    const did = Object.keys(good[0]!.agents!) as (keyof AgentsDid)[]
    outcome.means.agents = Object.fromEntries(did.map(name => [name, of(result => result.agents![name]).mean])) as unknown as AgentsDid
    outcome.means.computing = of(result => result.computing ?? 0).mean
  }
  if (good.every(result => result.refills)) {
    outcome.means.refills = { trips: of(result => result.refills!.trips).mean, empty: of(result => Object.values(result.refills!.empty).reduce((a, b) => a + b, 0)).mean }
  }
  return outcome
}

/** b against a, run by run on the same seeds: the mean difference in % and its 95 % interval. ``sure``: the interval leaves
 * zero out. */
export function against (a: Outcome, b: Outcome, measure: Measure = 'rate'): (Stat & { sure: boolean }) | undefined {
  const before = new Map(a.seeds.filter(run => run.ok).map(run => [run.seed, run[measure]]))
  const differences = b.seeds.filter(run => run.ok && before.has(run.seed)).map(run => 100 * (run[measure] / before.get(run.seed)! - 1))
  if (differences.length === 0) {
    return undefined
  }
  const found = stat(differences)
  return { ...found, sure: found.half !== null && Math.abs(found.mean) > found.half }
}

/** Every way to put these modules on these places (two alike are the same either way round), times the numbers of shuttles and
 * the policies. ``keep``: the modules stay where they are. */
export function ways (base: LineConfig, { places = PLACE_NAMES, shuttles = [base.shuttles], policies = [base.policy], keep = false }: { places?: Place[], shuttles?: number[], policies?: Policy[], keep?: boolean } = {}): LineConfig[] {
  const alike = ({ place: _, ...rest }: LineModule) => JSON.stringify(rest)
  const order = base.modules.map(module => ({ module, key: alike(module) })).toSorted((a, b) => a.key < b.key ? -1 : (a.key > b.key ? 1 : 0))
  const placements: LineModule[][] = []
  function put (i: number, out: LineModule[]) {
    const next = order[i]
    if (!next) {
      placements.push(out)
      return
    }
    const from = i > 0 && order[i - 1]!.key === next.key ? places.indexOf(out[i - 1]!.place) + 1 : 0
    for (const place of places.slice(from)) {
      if (out.every(module => module.place !== place)) {
        put(i + 1, [...out, { ...next.module, place }])
      }
    }
  }
  if (keep) {
    placements.push(order.map(({ module }) => module))
  } else {
    put(0, [])
  }
  return placements.flatMap(modules => shuttles.flatMap(count => policies.map(policy => ({ ...base, modules, shuttles: count, policy }))))
}

/** What a search orders by: less is better, and a line that got stuck comes after all that did not. */
export function cost (outcome: Outcome | undefined, measure: Measure): number {
  const mean = outcome?.means?.[measure].mean
  return mean === undefined ? 1e12 : mean * (MEASURES[measure].up ? -1 : 1) + 1e6 * outcome!.failed / outcome!.runs
}

export interface Found { best: Outcome[], all: Outcome[], runs: number, failed: number, measure: Measure }

/** The search: every candidate once, the better part of them three times, the best often. ``ask`` runs jobs and gives their
 * results in order; ``say``: how far it is. */
export async function search (candidates: LineConfig[], { measure = 'rate', keepers = 8, seeds = 10, batch = 64, ask, say }: { measure?: Measure, keepers?: number, seeds?: number, batch?: number, ask?: Ask, say?: (done: number, of: number) => void } = {}): Promise<Found> {
  const give: Ask = ask ?? (async jobs => jobs.map(({ config, seed }) => run(config, seed)))
  const rows = candidates.map(config => ({ config, runs: [] as RunResult[], outcome: undefined as Outcome | undefined }))
  const stages = [
    { lines: rows.length, each: 1 },
    { lines: Math.max(3 * keepers, Math.ceil(rows.length / 10)), each: 3 },
    { lines: keepers, each: seeds },
  ]
  const total = stages.reduce((sum, { lines, each }, i) => sum + Math.min(lines, rows.length) * Math.max(0, each - (stages[i - 1]?.each ?? 0)), 0)
  let left = rows
  let done = 0
  for (const { lines, each } of stages) {
    left = left.slice(0, lines)
    const jobs = left.flatMap(row => Array.from({ length: Math.max(0, each - row.runs.length) }, (_, i) => ({ row, config: row.config, seed: row.runs.length + 1 + i })))
    for (let i = 0; i < jobs.length; i += batch) {
      const part = jobs.slice(i, i + batch)
      const got = await give(part.map(({ config, seed }) => ({ config, seed })))
      for (const [j, { row }] of part.entries()) {
        row.runs.push(got[j]!)
      }
      done += part.length
      say?.(done, total)
    }
    for (const row of left) {
      row.outcome = gather(row.config, row.runs)
    }
    left = left.toSorted((a, b) => cost(a.outcome, measure) - cost(b.outcome, measure))
  }
  const all = rows.map(row => row.outcome!)
  return { best: left.map(row => row.outcome!), all, runs: done, failed: all.filter(outcome => outcome.failed > 0).length, measure }
}

/** The modules of a kind that a line has, in words: "Filling N2, Capping N1". */
export function placesOf (config: LineConfig, name: (kind: Kind) => string): string {
  return config.modules.toSorted((a, b) => a.place.localeCompare(b.place)).map(module => `${name(module.kind)} ${module.place}`).join(', ')
}
