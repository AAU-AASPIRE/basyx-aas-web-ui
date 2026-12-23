import type { Kind, LineConfig, LineModule, Place, Policy } from './engine/config'
import type { Found, Job, Measure, Outcome, Stat } from './engine/experiment'
import type { RunResult } from './engine/run'
import type { Drag, View } from './view'
import type { InjectionKey } from 'vue'
import { asset, kind, label, pose } from '../../Configurator/model'
import { moduleKind } from '../frames'
import { useLine } from '../useLine'
import { KINDS, labLine, lacks, moduleNames, MOST_SHUTTLES, parseLine, PLACE_NAMES, POLICIES } from './engine/config'
import { against, gather, search, ways } from './engine/experiment'
import { lowerFirst } from './format'
import { lineFromAas } from './fromAas'
import { createPool, Dropped } from './pool'

/** The simulation page's state: the line on the table, what came of it, the lines kept beside it and the search. */

/** How often a line is run for its result. */
export const SEEDS = 10
const STORED = 'production.simulation'
const LAB_NAME = labLine().name

export interface Idea { text: string, config: LineConfig, use: boolean, outcome: Outcome, gain: Stat & { sure: boolean } }
export interface Kept { config: LineConfig, outcome?: Outcome }
export interface SearchResult extends Found { now: Outcome, seconds: number }

const clone = (line: LineConfig): LineConfig => structuredClone(line)
/** Whether two lines differ in more than their names. */
const differs = (a: LineConfig, b?: LineConfig) => JSON.stringify({ ...a, name: '' }) !== JSON.stringify({ ...b, name: '' })
const seedsOf = (config: LineConfig, count: number): Job[] => Array.from({ length: count }, (_, i) => ({ config, seed: i + 1 }))

function restore (): { line: LineConfig, kept: Kept[] } {
  try {
    const stored = JSON.parse(localStorage.getItem(STORED) ?? '{}')
    const kept = (Array.isArray(stored.kept) ? stored.kept : []).map((line: unknown) => parseLine(line)).filter((line: LineConfig | undefined) => line !== undefined)
    return { line: parseLine(stored.line) ?? labLine(), kept: kept.map((config: LineConfig) => ({ config })) }
  } catch {
    return { line: labLine(), kept: [] }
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
  add(line.control === 'agents' ? 'A central controller instead of agents' : 'Agents instead of a central controller', config => {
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

  // Its result ---------------------------------------------------------------------------------------------------------------

  /** One run in full, to be played. */
  const played = shallowRef<RunResult>()
  const problems = ref<string[]>([])
  const outcome = shallowRef<Outcome>()
  const ideas = shallowRef<Idea[]>()
  let asked = 0

  async function simulate () {
    const ticket = ++asked
    const config = clone(line.value)
    const old = () => ticket !== asked
    pool.drop('line')
    outcome.value = undefined
    ideas.value = undefined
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
      played.value = first!.log ? first : undefined
      problems.value = first!.log ? [] : [first!.why]
      if (!first!.log) {
        return
      }
      const runs = await pool.runs(seedsOf(config, SEEDS), { first: true, tag: 'line' })
      if (old()) {
        return
      }
      const now = gather(config, runs)
      outcome.value = now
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

  function keep (config: LineConfig, result?: Outcome) {
    const taken = new Set(kept.value.map(row => row.config.name))
    let { name } = config
    for (let n = 2; taken.has(name); n++) {
      name = `${config.name} (${n})`
    }
    kept.value = [...kept.value, { config: { ...clone(config), name }, outcome: result }]
    say('Kept for comparison')
  }
  function unkeep (row?: Kept) {
    kept.value = row ? kept.value.filter(other => other !== row) : []
  }
  /** Runs the kept lines that have no result yet (those from the browser's store). */
  async function runKept () {
    await Promise.all(kept.value.filter(row => !row.outcome).map(async row => {
      try {
        const result = gather(row.config, await pool.runs(seedsOf(row.config, SEEDS), { tag: 'kept' }))
        kept.value = kept.value.map(other => other.config === row.config ? { ...other, outcome: result } : other)
      } catch (error) {
        if (!(error instanceof Dropped)) {
          say(String(error), true)
        }
      }
    }))
  }

  // The search ---------------------------------------------------------------------------------------------------------------

  const wanted = reactive({ shuttles: [2, 3, 4, 5, 6], places: [...PLACE_NAMES], policies: false })
  const progress = ref<{ done: number, of: number }>()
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
    found.value = undefined
    progress.value = { done: 0, of: 1 }
    const stopped = () => progress.value === undefined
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
              progress.value = { done, of }
            }
          },
        }),
      ])
      found.value = { ...result, now: gather(base, now), seconds: (performance.now() - began) / 1000 }
    } catch (error) {
      if (!(error instanceof Dropped)) {
        say(String(error), true)
      }
    } finally {
      progress.value = undefined
    }
  }
  function stopLooking () {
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
    const strangers = aas.models.value.filter(model => kind(model) === 'Module' && !aas.members.value.has(asset(model)) && pose(model, aas.table.value!) && moduleKind(label(model.shell)))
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
      void simulate()
    }
  }, { immediate: true })
  watch([line, kept], () => {
    try {
      localStorage.setItem(STORED, JSON.stringify({ line: line.value, kept: kept.value.map(row => row.config) }))
    } catch {
      // the browser keeps nothing: the page works without
    }
  })
  onScopeDispose(() => {
    asked++
    pool.close()
  })

  return {
    line, past, selected, view, said, hint, names, freePlaces, say, change, rename, use, undo, addModule, changeModule, moveModule, removeModule, over, drop,
    played, problems, outcome, ideas, useIdea,
    kept, measure, keep, unkeep, runKept,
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
