import type { Kind, LineConfig, LineModule, Place, Policy } from './engine/config'
import type { Engine, Found, Job, Measure, Outcome, Stat } from './engine/experiment'
import type { RunResult } from './engine/run'
import type { Drag, View } from './view'
import type { InjectionKey } from 'vue'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { kind, label, pose } from '../../Configurator/model'
import { moduleKind } from '../frames'
import { liveEndpoints } from '../live'
import { useLine } from '../useLine'
import { createAgents } from './agents'
import { KINDS, labLine, lacks, moduleNames, MOST_SHUTTLES, parseLine, PLACE_NAMES, POLICIES } from './engine/config'
import { against, cost, gather, search, ways } from './engine/experiment'
import { lowerFirst } from './format'
import { lineFromAas } from './fromAas'
import { createPool, Dropped } from './pool'

/** The simulation page's state: the line on the table, what came of it, the lines kept beside it and the search.
 *
 * Two engines run a line: the real agents (aaspire-mas's service, some ten seconds of computing a run) and the page's own model
 * of them (thousandths of a second). The model answers at once, tries what would help and narrows the search; the agents' runs
 * take its place as they arrive. */

/** How often a line is run for its result. */
export const SEEDS = 10
/** How often each of the search's best lines is run on the agents, how many at a time, how many have to work and how many are
 * tried at most for that. */
export const CHECKS = { seeds: 5, lines: 8, enough: 3, most: 24 }
/** So long a line has to stay as it is before the agents run it, and so long until a service that was not there is asked again. */
const SETTLES = 600
const AGAIN = 20_000
const STORED = 'production.simulation'
const LAB_NAME = labLine().name

export interface Idea { text: string, config: LineConfig, use: boolean, outcome: Outcome, gain: Stat & { sure: boolean } }
export interface Kept { config: LineConfig, outcomes: Partial<Record<Engine, Outcome>> }
/** ``checked``: the best lines on the real agents, the best first, those that got stuck at the end; ``now``: the line on the table
 * there. */
export interface SearchResult extends Found { now: Outcome, seconds: number, checked?: { best: Outcome[], now: Outcome } }
/** The agents' service: not asked yet, there (with so many runs at a time), or not. */
export interface Service { state: 'asking' | 'there' | 'away', url: string, workers: number }

const clone = (line: LineConfig): LineConfig => structuredClone(line)
/** Whether two lines differ in more than their names. */
const differs = (a: LineConfig, b?: LineConfig) => JSON.stringify({ ...a, name: '' }) !== JSON.stringify({ ...b, name: '' })
const seedsOf = (config: LineConfig, count: number): Job[] => Array.from({ length: count }, (_, i) => ({ config, seed: i + 1 }))

function restore (): { line: LineConfig, kept: Kept[], engine: Engine } {
  try {
    const stored = JSON.parse(localStorage.getItem(STORED) ?? '{}')
    const kept = (Array.isArray(stored.kept) ? stored.kept : []).map((line: unknown) => parseLine(line)).filter((line: LineConfig | undefined) => line !== undefined)
    return { line: parseLine(stored.line) ?? labLine(), kept: kept.map((config: LineConfig) => ({ config, outcomes: {} })), engine: stored.engine === 'model' ? 'model' : 'agents' }
  } catch {
    return { line: labLine(), kept: [], engine: 'agents' }
  }
}

/** What could be changed: one more or less of something, or something quicker. */
function whatIfs (line: LineConfig): { text: string, config: LineConfig, use: boolean }[] {
  const ideas: { text: string, config: LineConfig, use: boolean }[] = []
  const add = (text: string, change: (config: LineConfig) => void, use = true) => {
    const config = clone(line)
    change(config)
    ideas.push({ text, config, use })
  }
  const free = PLACE_NAMES.find(place => line.modules.every(module => module.place !== place))
  if (line.shuttles < MOST_SHUTTLES) {
    add('One more shuttle', config => {
      config.shuttles++
    })
  }
  if (line.shuttles > 1) {
    add('One shuttle less', config => {
      config.shuttles--
    })
  }
  for (const kind of line.recipe) {
    const { name, time } = KINDS[kind]
    if (free) {
      add(`Another ${name.toLowerCase()} module at ${free}`, config => {
        config.modules.push({ kind, place: free })
      })
    }
    add(`${name} 20 % quicker`, config => {
      for (const module of config.modules.filter(module => module.kind === kind)) {
        const now = module.time ?? time
        module.time = { ...now, mean: 0.8 * now.mean }
      }
    }, false)
  }
  add(line.control === 'agents' ? 'A simplified central controller instead of agents' : 'Agents instead of the central controller', config => {
    config.control = line.control === 'agents' ? 'central' : 'agents'
  })
  return ideas
}

function createSimulation () {
  const pool = createPool()
  const aas = useLine()
  const stored = restore()

  // The line on the table --------------------------------------------------------------------------------------------------

  // Never changed in place, always replaced: plain objects, for the workers and the store.
  const line = shallowRef<LineConfig>(stored.line)
  const past = shallowRef<LineConfig[]>([])
  const selected = ref<Place>()
  const view = shallowRef<View>()
  const said = ref({ text: '', wrong: false, shown: false })
  const hint = ref('')
  const names = computed(() => moduleNames(line.value.modules))
  const freePlaces = computed(() => PLACE_NAMES.filter(place => line.value.modules.every(module => module.place !== place)))

  function say (text: string, wrong = false) {
    said.value = { text, wrong, shown: true }
  }
  function put (next: LineConfig) {
    past.value = [...past.value.slice(-60), line.value]
    line.value = next
  }
  function change (how: (line: LineConfig) => void, what = '') {
    const next = clone(line.value)
    how(next)
    if (next.name === LAB_NAME) {
      next.name = `${LAB_NAME}, changed`
    }
    put(next)
    if (what) {
      say(what)
    }
  }
  function use (config: LineConfig) {
    put(clone(config))
    selected.value = undefined
    say(config.name)
  }
  function undo () {
    const before = past.value.at(-1)
    if (before) {
      past.value = past.value.slice(0, -1)
      line.value = before
    }
  }
  function addModule (kind: Kind, place = freePlaces.value[0]) {
    if (!place) {
      say('Every place is taken')
      return
    }
    change(next => next.modules.push({ kind, place }), `${KINDS[kind].name} at ${place}`)
    selected.value = place
  }
  function changeModule (place: Place, how: (module: LineModule) => void) {
    change(next => {
      const module = next.modules.find(module => module.place === place)
      if (module) {
        how(module)
      }
    })
  }
  function moveModule (from: Place, to: Place) {
    changeModule(from, module => {
      module.place = to
    })
    selected.value = to
  }
  function removeModule (place: Place) {
    const module = line.value.modules.find(module => module.place === place)
    if (module) {
      change(next => {
        next.modules = next.modules.filter(module => module.place !== place)
      }, `${KINDS[module.kind].name} taken away`)
      selected.value = undefined
    }
  }

  function over (drag?: Drag) {
    hint.value = drag?.taken ? (drag.from ? `Let go: ${drag.from} and ${drag.over} change places` : `${drag.over} is taken`) : ''
  }
  function drop ({ kind, from, over: to, taken }: Drag) {
    if (to && to === from) {
      return
    }
    if (to && taken && from) {
      change(next => {
        const a = next.modules.find(module => module.place === from)!
        const b = next.modules.find(module => module.place === to)!
        a.place = to
        b.place = from
      }, `${from} and ${to} changed places`)
      selected.value = to
    } else if (to && taken) {
      say(`${to} is taken. Take its module away first`)
    } else if (to && from) {
      moveModule(from, to)
    } else if (to) {
      addModule(kind, to)
    } else if (from) {
      removeModule(from)
    }
  }

  // The engine ----------------------------------------------------------------------------------------------------------------

  const infrastructure = useInfrastructureStore()
  const agents = createAgents(() => liveEndpoints(infrastructure.getAASRepoURL).simulation)
  /** The engine asked for; the agents' runs come only when their service is there and agents run the line. */
  const engine = ref<Engine>(stored.engine)
  const service = ref<Service>({ state: 'asking', url: '', workers: 0 })
  const ready = computed(() => engine.value === 'agents' && service.value.state === 'there')
  const engineFor = (...configs: LineConfig[]): Engine => ready.value && configs.every(config => config.control === 'agents') ? 'agents' : 'model'
  let again: ReturnType<typeof setTimeout> | undefined
  let closed = false

  async function findService () {
    clearTimeout(again)
    const { simulation: url } = liveEndpoints(infrastructure.getAASRepoURL)
    try {
      service.value = { state: 'there', url, workers: await agents.workers() }
    } catch {
      service.value = { state: 'away', url, workers: 0 }
      if (!closed) {
        again = setTimeout(() => engine.value === 'agents' && void findService(), AGAIN)
      }
    }
  }
  watch(engine, now => now === 'agents' && service.value.state !== 'there' && void findService(), { immediate: true })

  // Its result ---------------------------------------------------------------------------------------------------------------

  /** One run in full, to be played. */
  const played = shallowRef<RunResult>()
  const playedBy = ref<Engine>('model')
  const problems = ref<string[]>([])
  /** What the line comes to: the agents' runs as far as they are there, else the model's. */
  const outcome = shallowRef<Outcome>()
  /** What the model says, for the ideas and beside the agents' result. */
  const quick = shallowRef<Outcome>()
  const ideas = shallowRef<Idea[]>()
  /** The agents' runs under way, and what kept them from coming. */
  const running = ref<{ done: number, of: number }>()
  const trouble = ref('')
  let asked = 0
  let stopAgents = new AbortController()

  function simulate () {
    const ticket = ++asked
    const config = clone(line.value)
    const old = () => ticket !== asked
    pool.drop('line')
    stopAgents.abort()
    stopAgents = new AbortController()
    outcome.value = undefined
    quick.value = undefined
    ideas.value = undefined
    running.value = undefined
    trouble.value = ''
    void simulateQuick(config, old)
    if (lacks(config).length === 0 && engineFor(config) === 'agents') {
      void simulateAgents(config, old, stopAgents.signal)
    }
  }

  async function simulateAgents (config: LineConfig, old: () => boolean, signal: AbortSignal) {
    running.value = { done: 0, of: SEEDS }
    await new Promise(resolve => setTimeout(resolve, SETTLES))
    if (old()) {
      return
    }
    const runs: RunResult[] = []
    try {
      await agents.runs(config, seedsOf(config, SEEDS).map(({ seed }) => seed), {
        log: [1],
        signal,
        each: result => {
          if (old()) {
            return
          }
          runs.push(result)
          running.value = { done: runs.length, of: SEEDS }
          if (result.log) {
            played.value = result
            playedBy.value = 'agents'
            time.value = 0
          }
          if (runs.length > 1) { // one alone says nothing of how far they spread
            outcome.value = gather(config, runs.toSorted((a, b) => a.seed - b.seed), 'agents')
          }
        },
      })
    } catch (error) {
      if (!old()) {
        trouble.value = error instanceof Error ? error.message : String(error)
        outcome.value = quick.value // a part of the runs is not a result
        void findService()
      }
    } finally {
      if (!old()) {
        running.value = undefined
      }
    }
  }

  async function simulateQuick (config: LineConfig, old: () => boolean) {
    problems.value = lacks(config)
    if (problems.value.length > 0) {
      played.value = undefined
      return
    }
    try {
      const [first] = await pool.runs([{ config, seed: 1 }], { log: true, first: true, tag: 'line' })
      if (old()) {
        return
      }
      if (playedBy.value === 'model' || !running.value?.done) {
        played.value = first!.log ? first : undefined
        playedBy.value = 'model'
      }
      if (!first!.log) {
        problems.value = [first!.why]
        return
      }
      const runs = await pool.runs(seedsOf(config, SEEDS), { first: true, tag: 'line' })
      if (old()) {
        return
      }
      const now = gather(config, runs)
      quick.value = now
      outcome.value ??= now
      const tried = whatIfs(config)
      const results = await pool.runs(tried.flatMap(idea => seedsOf(idea.config, 5)), { tag: 'line' })
      if (old()) {
        return
      }
      const gained = ({ gain }: Idea) => gain.sure ? gain.mean : 0
      ideas.value = tried.flatMap((idea, i) => {
        const found = gather(idea.config, results.slice(5 * i, 5 * i + 5))
        const gain = against(now, found)
        return gain ? [{ ...idea, outcome: found, gain }] : []
      }).toSorted((a, b) => gained(b) - gained(a))
    } catch (error) {
      if (!(error instanceof Dropped) && !old()) {
        problems.value = [String(error instanceof Error ? error.message : error)]
      }
    }
  }
  function useIdea ({ text, config }: Idea) {
    use({ ...config, name: `${line.value.name}, ${lowerFirst(text)}`.slice(0, 80) })
  }

  // The lines kept for comparison --------------------------------------------------------------------------------------------

  const kept = shallowRef<Kept[]>(stored.kept)
  const measure = ref<Measure>('rate')

  /** The kept lines are held against each other on one engine: the agents, unless one of the lines cannot run there. */
  const keptBy = computed(() => engineFor(...kept.value.map(row => row.config)))

  function keep (config: LineConfig, ...results: (Outcome | undefined)[]) {
    const taken = new Set(kept.value.map(row => row.config.name))
    let { name } = config
    for (let n = 2; taken.has(name); n++) {
      name = `${config.name} (${n})`
    }
    kept.value = [...kept.value, { config: { ...clone(config), name }, outcomes: Object.fromEntries(results.filter(result => result?.runs === SEEDS).map(result => [result!.by, result])) }]
    say('Kept for comparison')
  }
  function unkeep (row?: Kept) {
    kept.value = row ? kept.value.filter(other => other !== row) : []
  }
  const beingRun = new Set<string>()
  const leaving = new AbortController()
  /** Runs the kept lines that have no result of the engine they are compared on. */
  async function runKept () {
    const by = keptBy.value
    await Promise.all(kept.value.filter(row => !row.outcomes[by]).map(async ({ config }) => {
      const key = `${by} ${config.name}`
      if (beingRun.has(key)) {
        return
      }
      beingRun.add(key)
      try {
        const jobs = seedsOf(config, SEEDS)
        const runs = by === 'agents' ? await agents.runs(config, jobs.map(({ seed }) => seed), { signal: leaving.signal }) : await pool.runs(jobs, { tag: 'kept' })
        const result = gather(config, runs, by)
        kept.value = kept.value.map(other => other.config === config ? { ...other, outcomes: { ...other.outcomes, [by]: result } } : other)
      } catch (error) {
        if (!(error instanceof Dropped) && !leaving.signal.aborted) {
          say(error instanceof Error ? error.message : String(error), true)
        }
      } finally {
        beingRun.delete(key)
      }
    }))
  }

  // The search ---------------------------------------------------------------------------------------------------------------

  const wanted = reactive({ shuttles: [2, 3, 4, 5, 6], places: [...PLACE_NAMES], policies: false })
  const progress = ref<{ by: Engine, done: number, of: number }>()
  let stopSearch = new AbortController()
  const found = shallowRef<SearchResult>()
  const candidates = computed(() => {
    const { shuttles, places, policies } = wanted
    if (lacks(line.value).length > 0 || line.value.modules.length > places.length) {
      return []
    }
    return ways(line.value, {
      places: PLACE_NAMES.filter(place => places.includes(place)),
      shuttles: shuttles.toSorted((a, b) => a - b),
      policies: policies ? Object.keys(POLICIES) as Policy[] : undefined,
    })
  })

  async function look () {
    const began = performance.now()
    const base = clone(line.value)
    const tried = candidates.value.map(config => clone(config))
    const by = engineFor(base)
    stopSearch = new AbortController()
    const { signal } = stopSearch
    found.value = undefined
    progress.value = { by: 'model', done: 0, of: 1 }
    const stopped = () => signal.aborted
    try {
      const [now, result] = await Promise.all([
        pool.runs(seedsOf(base, SEEDS), { tag: 'search' }),
        search(tried, {
          measure: measure.value,
          keepers: 6,
          seeds: SEEDS,
          batch: 240,
          ask: jobs => {
            if (stopped()) {
              throw new Dropped()
            }
            return pool.runs(jobs, { tag: 'search' })
          },
          say: (done, of) => {
            if (!stopped()) {
              progress.value = { by: 'model', done, of }
            }
          },
        }),
      ])
      const quickly = { ...result, now: gather(base, now), seconds: (performance.now() - began) / 1000 }
      found.value = quickly
      if (by === 'agents') {
        const checked = await check(base, result, signal)
        found.value = { ...quickly, checked }
      }
    } catch (error) {
      if (!(error instanceof Dropped) && !stopped()) {
        say(error instanceof Error ? error.message : String(error), true)
      }
    } finally {
      if (signal === stopSearch.signal) {
        progress.value = undefined
      }
    }
  }

  /** The search's best lines on the real agents, beside the line on the table; on down the list while too few of them work. */
  async function check (base: LineConfig, { best, all, measure }: Found, signal: AbortSignal) {
    const seeds = Array.from({ length: CHECKS.seeds }, (_, i) => i + 1)
    const order = [...best, ...all.filter(outcome => !best.includes(outcome)).toSorted((a, b) => cost(a, measure) - cost(b, measure))]
      .filter(outcome => outcome.means)
      .slice(0, CHECKS.most)
    const outcomes: Outcome[] = []
    let done = 0
    let of = 0
    const tell = () => {
      if (!signal.aborted) {
        progress.value = { by: 'agents', done, of }
      }
    }
    /** A few at a time: a browser keeps only six connections to one host. */
    async function runAll (configs: LineConfig[]) {
      of += configs.length * seeds.length
      tell()
      const left = [...configs.entries()]
      const results: Outcome[] = []
      await Promise.all(Array.from({ length: 4 }, async () => {
        for (let next = left.shift(); next; next = left.shift()) {
          const [i, config] = next
          const runs = await agents.runs(config, seeds, { signal, each: () => {
            done++
            tell()
          } })
          results[i] = gather(config, runs, 'agents')
        }
      }))
      return results
    }
    const [now, ...first] = await runAll([base, ...order.slice(0, CHECKS.lines).map(({ config }) => config)])
    outcomes.push(...first)
    while (outcomes.filter(({ failed, givenUp }) => failed === 0 && givenUp === 0).length < CHECKS.enough && outcomes.length < order.length) {
      outcomes.push(...await runAll(order.slice(outcomes.length, outcomes.length + CHECKS.lines).map(({ config }) => config)))
    }
    return { now: now!, best: outcomes.toSorted((a, b) => cost(a, measure) - cost(b, measure)) }
  }
  function stopLooking () {
    stopSearch.abort()
    progress.value = undefined
    pool.drop('search')
  }

  // The line from the AASs ---------------------------------------------------------------------------------------------------

  async function readAas () {
    await aas.refresh()
    if (aas.error.value) {
      say(`The AASs could not be read: ${aas.error.value}`, true)
      return
    }
    const shuttles = aas.models.value.filter(model => /shuttle\d+(?:aas)?$/i.test(model.shell.idShort ?? '')).length
    const result = lineFromAas({ geometry: aas.geometry.value, modules: aas.modules.value, shuttles })
    if ('problem' in result) {
      say(`${result.problem}.`, true)
      return
    }
    use(result.config)
    const says = [`${result.config.modules.length} modules and ${result.config.shuttles} shuttles as the AASs have them`]
    if (result.left.length > 0) {
      says.push(`At none of the places: ${result.left.join(', ')}`)
    }
    // Placed on the table, but not among the line's parts: left out, as on the other pages.
    const strangers = aas.models.value.filter(model => kind(model) === 'Module' && aas.modules.value.every(({ id }) => id !== model.shell.id) && pose(model, aas.table.value!) && moduleKind(label(model.shell)))
    if (aas.line.value && strangers.length > 0) {
      says.push(`Not a part of ${label(aas.line.value.shell)}: ${strangers.map(model => label(model.shell)).join(', ')}`)
    }
    say(`${says.join('. ')}.`)
  }

  // The player ---------------------------------------------------------------------------------------------------------------

  const time = ref(0)
  const playing = ref(true)
  const speed = ref(4)
  const showMessages = ref(true)
  const span = computed(() => played.value?.span ?? 0)
  function seek (t: number) {
    time.value = Math.max(0, Math.min(span.value, t))
  }

  function rename (name: string) {
    line.value = { ...line.value, name: name.trim().slice(0, 80) || 'A line' }
  }

  watch(line, (next, before) => {
    if (!next.modules.some(module => module.place === selected.value)) {
      selected.value = undefined
    }
    if (differs(next, before)) {
      simulate()
    }
  }, { immediate: true })
  // The agents came or went, or the other engine is wanted.
  watch(ready, simulate)
  watch([line, kept, engine], () => {
    try {
      localStorage.setItem(STORED, JSON.stringify({ line: line.value, kept: kept.value.map(row => row.config), engine: engine.value }))
    } catch {
      // the browser keeps nothing: the page works without
    }
  })
  onScopeDispose(() => {
    asked++
    closed = true
    clearTimeout(again)
    for (const control of [stopAgents, stopSearch, leaving]) {
      control.abort()
    }
    pool.close()
  })

  return {
    line, past, selected, view, said, hint, names, freePlaces, say, change, rename, use, undo, addModule, changeModule, moveModule, removeModule, over, drop,
    engine, service, findService, running, trouble,
    played, playedBy, problems, outcome, quick, ideas, useIdea,
    kept, keptBy, measure, keep, unkeep, runKept,
    wanted, progress, found, candidates, look, stopLooking,
    readAas, reading: aas.loading,
    time, playing, speed, showMessages, span, seek,
  }
}

export type SimulationState = ReturnType<typeof createSimulation>
const KEY: InjectionKey<SimulationState> = Symbol('simulation')

/** Made by the page, for the parts below it. */
export function provideSimulation (): SimulationState {
  const simulation = createSimulation()
  provide(KEY, simulation)
  return simulation
}
export function useSimulation (): SimulationState {
  const simulation = inject(KEY)
  if (!simulation) {
    throw new Error('No simulation is provided here')
  }
  return simulation
}
