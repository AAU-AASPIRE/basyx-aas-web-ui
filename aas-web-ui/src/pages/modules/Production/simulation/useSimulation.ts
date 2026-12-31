import type { Kind, LineConfig, LineModule, Place, Policy } from './engine/config'
import type { Engine, Found, Job, Measure, Outcome, Real, Stat } from './engine/experiment'
import type { RunResult } from './engine/run'
import type { MadeProduct } from './product'
import type { Shadow } from './shadow'
import type { RealLine } from './useRealLine'
import type { Drag, Shown, View } from './view'
import type { InjectionKey } from 'vue'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { inStorage, kind, label, pose, submodel } from '../configure/model'
import { useRepository } from '../configure/useRepository'
import { moduleKind } from '../frames'
import { liveEndpoints } from '../live'
import { useLine } from '../useLine'
import { heardAhead, heardModules } from '../useTable'
import { createAgents } from './agents'
import { KINDS, labLine, lacks, moduleNames, MOST_SHUTTLES, parseLine, PLACE_NAMES, POLICIES, RECIPE } from './engine/config'
import { against, cost, gather, search, ways } from './engine/experiment'
import { lowerFirst } from './format'
import { lineFromAas } from './fromAas'
import { createPool, Dropped } from './pool'
import { madeProduct } from './product'
import { modulesOf } from './realLine'
import { createTracks } from './tracks'
import { createField, followAll } from './useField'
import { createLive, follow } from './useLive'

/** The state of the line's page, which is both the live view and the simulation, each with its own tools round the same picture: the simulated
 * line, what came of it, the lines kept beside it and the search; and the real line, which is only watched (``realLine``).
 *
 * Three engines run a line: the real agents (aaspire-mas's service, some ten seconds of computing a run), the lab's scheduler and
 * behaviour trees (modsim's service, over a minute) and the page's own model (thousandths of a second). The model answers at once,
 * tries what would help and narrows the search; the runs of the control that the line has take its place as they arrive.
 *
 * Nothing is run until somebody asks for it: ten batches keep the service's computer busy, which may be the one that runs the line. Only
 * who has chosen the quick model gets a new result after each change. */

/** How often a line is run for its result. */
export const SEEDS = 10
/** How often each of the search's best lines is run on the agents or the scheduler, how many at a time, how many have to work and
 * how many are tried at most for that. */
export const CHECKS: Record<Real, { seeds: number, lines: number, enough: number, most: number }> = {
  agents: { seeds: 5, lines: 8, enough: 3, most: 24 },
  scheduler: { seeds: 3, lines: 3, enough: 1, most: 9 },
}
/** So long a line has to stay as it is before a service runs it, and so long until a service that was not there is asked again. */
const SETTLES = 600
const AGAIN = 20_000
/** How far behind a run that is still being computed it is shown, s: it comes in pieces, and is shown without halting. */
const LAG = 1.5
/** So long after it was asked for a mixed line takes in the real modules that answer. */
const MIXES = 40_000
const STORED = 'production.simulation'
const LAB_NAME = labLine().name

export interface Idea { text: string, config: LineConfig, use: boolean, outcome: Outcome, gain: Stat & { sure: boolean } }
export interface Kept { config: LineConfig, outcomes: Partial<Record<Engine, Outcome>> }
/** ``checked``: the best lines on the real agents or scheduler, the best first, those that got stuck at the end; ``now``: the line on the table
 * there. */
export interface SearchResult extends Found { now: Outcome, seconds: number, checked?: { best: Outcome[], now: Outcome } }
/** The agents' service or the scheduler's: not asked yet, there (with so many runs at a time, and whether one can be watched live,
 * and whether it follows the real modules and may run them), or not. */
export interface Service { state: 'asking' | 'there' | 'away', url: string, workers: number, live: boolean, field: boolean, commands: boolean, stocks: boolean }
const nothing = { url: '', workers: 0, live: false, field: false, commands: false, stocks: false }

const clone = (line: LineConfig): LineConfig => structuredClone(line)
/** What a line comes to: all of it but its name and which real modules it is made of. */
const matters = (line?: LineConfig) => JSON.stringify(line && { ...line, name: '', packs: undefined, modules: line.modules.map(({ aas: _, source: __, ...module }) => module) })
const differs = (a: LineConfig, b?: LineConfig) => matters(a) !== matters(b)
const seedsOf = (config: LineConfig, count: number): Job[] => Array.from({ length: count }, (_, i) => ({ config, seed: i + 1 }))

/** What the simulated line is (Kritzinger et al., 2018): simulated only, or some of its modules following their real ones or being them. */
export const MODES = { simulation: 'Simulation', mixed: 'Mixed' }
/** ``shadow``: the live view, the real line only watched. */
export type Mode = keyof typeof MODES | 'shadow'

/** What runs the lines: the line's own control as far as its service is there, or always the quick model. */
export type Wanted = 'real' | 'model'

function restore (): { line: LineConfig, kept: Kept[], engine: Wanted } {
  try {
    const stored = JSON.parse(localStorage.getItem(STORED) ?? '{}')
    const kept = (Array.isArray(stored.kept) ? stored.kept : []).map((line: unknown) => parseLine(line)).filter((line: LineConfig | undefined) => line !== undefined)
    return { line: parseLine(stored.line) ?? labLine(), kept: kept.map((config: LineConfig) => ({ config, outcomes: {} })), engine: stored.engine === 'model' ? 'model' : 'real' }
  } catch {
    return { line: labLine(), kept: [], engine: 'real' }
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
  for (const kind of new Set(line.recipe)) {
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
  if (line.control !== 'scheduler') { // of which the quick model says too little to hold it against the others
    add(line.control === 'agents' ? 'A simplified central controller instead of agents' : 'Agents instead of the central controller', config => {
      config.control = line.control === 'agents' ? 'central' : 'agents'
    })
  }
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
  /** The lines kept for comparison. */
  const kept = shallowRef<Kept[]>(stored.kept)
  const freePlaces = computed(() => PLACE_NAMES.filter(place => line.value.modules.every(module => module.place !== place)))

  function say (text: string, wrong = false) {
    said.value = { text, wrong, shown: true }
  }

  /** The real line is shown as its data has it, instead of the simulated one. */
  const shadowing = ref(false)
  const shadow = shallowRef<Shadow>()
  /** Where everything on the real line is at every moment. */
  const tracks = createTracks()
  /** The modules of the real line where the AASs place them, and what is told of the line in a few words. */
  const realModules = shallowRef<Shown[]>([])
  /** All that is known of the real line, while the live view gathers it. */
  const realLine = shallowRef<RealLine>()
  /** The windows open over the picture, the last one on top: a module's (its AAS) or a shuttle's (its number); ``at``: where it was asked for. */
  const windows = ref<{ id: string | number, at?: { x: number, y: number } }[]>([])
  function openWindow (id: string | number, at?: { x: number, y: number }) {
    const open = windows.value.find(window => window.id === id)
    windows.value = [...windows.value.filter(window => window !== open), open ?? { id, at }]
  }
  function closeWindow (id: string | number) {
    windows.value = windows.value.filter(window => window.id !== id)
  }
  watch(shadowing, () => {
    selected.value = undefined
    windows.value = []
  })
  /** The real modules are followed from when somebody first asks for them until the page is left. */
  const followed = ref(false)

  const time = ref(0)
  const playing = ref(true)
  const speed = ref(4)
  const live = createLive({ line, url: () => services.value.agents.url, time, playing, speed, say })

  function put (next: LineConfig) {
    live.close() // one that has ended: while one runs, nothing else changes the line
    past.value = [...past.value.slice(-60), line.value]
    line.value = next
  }
  function change (how: (line: LineConfig) => void, what = '') {
    if (live.running.value) {
      say('The line is running live: end that run first', true)
      return
    }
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
    if (live.running.value) {
      say('The line is running live: end that run first', true)
      return
    }
    put(clone(config))
    selected.value = undefined
    say(config.name)
  }
  // The product the line makes ---------------------------------------------------------------------------------------------

  const repository = useRepository()
  /** The products on the AAS server, once somebody asks for them. */
  const products = shallowRef<MadeProduct[]>()
  async function readProducts () {
    const { models } = await repository.overview({ ProductionSequence: '' })
    products.value = models.filter(model => kind(model) === 'Product' && submodel(model, 'ProductionSequence')).map(model => madeProduct(model))
  }
  /** The line makes the product with this AAS id: its steps, as its AAS has them now. Without one, the steps are chosen here. */
  async function makes (id?: string) {
    if (!id) {
      change(next => {
        delete next.product
        next.recipe = RECIPE.filter(step => next.recipe.includes(step))
      })
      return
    }
    try {
      await readProducts()
    } catch (error) {
      say(`The products could not be read: ${error instanceof Error ? error.message : String(error)}`, true)
      return
    }
    const product = products.value!.find(product => product.id === id)
    if (!product || product.recipe.length === 0) {
      say(product ? `${product.name} has no step that the simulation knows` : 'The AAS server has no such product with a process sequence', true)
      return
    }
    change(next => {
      delete next.packs // it has its own
      next.product = { id, name: product.name }
      next.recipe = [...product.recipe]
    }, product.left.length > 0 ? `${product.name}, without what the simulation does not know: ${product.left.join(', ')}` : `The line makes ${product.name}`)
  }
  /** What the line makes, for another line that is to make the same. */
  const making = () => ({ packs: line.value.packs, ...(line.value.product && { product: line.value.product, recipe: line.value.recipe }) })

  function undo () {
    const before = past.value.at(-1)
    if (before && !live.running.value) {
      live.close()
      past.value = past.value.slice(0, -1)
      line.value = before
    }
  }
  function addModule (kind: Kind, place = freePlaces.value[0]) {
    if (live.running.value) {
      live.add(kind)
      return
    }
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
    hint.value = drag?.taken ? (drag.from && !live.running.value ? `Let go: ${drag.from} and ${drag.over} change places` : `${drag.over} is taken`) : ''
  }
  function drop (drag: Drag) {
    if (live.running.value) {
      live.drop(drag)
      return
    }
    const { kind, from, over: to, taken } = drag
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
  const urls: Record<Real, () => string> = {
    agents: () => liveEndpoints(infrastructure.getAASRepoURL).simulation,
    scheduler: () => liveEndpoints(infrastructure.getAASRepoURL).scheduler,
  }
  const real = { agents: createAgents(urls.agents), scheduler: createAgents(urls.scheduler) }
  const REALS = Object.keys(real) as Real[]
  const engine = ref<Wanted>(stored.engine)
  const services = ref<Record<Real, Service>>({ agents: { state: 'asking', ...nothing }, scheduler: { state: 'asking', ...nothing } })
  /** What a line runs on: its own control when that is asked for and its service is there. */
  function engineFor ({ control }: LineConfig): Engine {
    return engine.value === 'real' && control !== 'central' && services.value[control].state === 'there' ? control : 'model'
  }
  /** The service for the line on the table. */
  const service = computed(() => services.value[line.value.control === 'scheduler' ? 'scheduler' : 'agents'])
  /** The services that the line on the table, those kept and the shadow need: no other is asked for. */
  const needed = computed(() => REALS.filter(by => (by === 'agents' && (shadowing.value || followed.value))
    || (engine.value === 'real' && [line.value, ...kept.value.map(row => row.config)].some(({ control }) => control === by))))
  const again: Partial<Record<Real, ReturnType<typeof setTimeout>>> = {}
  let closed = false

  async function findService (by: Real) {
    clearTimeout(again[by])
    const url = urls[by]()
    try {
      services.value[by] = { state: 'there', url, ...await real[by].about() }
    } catch {
      services.value[by] = { state: 'away', ...nothing, url }
      if (!closed) {
        again[by] = setTimeout(() => needed.value.includes(by) && void findService(by), AGAIN)
      }
    }
  }
  watch(() => needed.value.join(' '), () => {
    for (const by of needed.value.filter(by => services.value[by].state !== 'there')) {
      void findService(by)
    }
  }, { immediate: true })

  // The real modules ---------------------------------------------------------------------------------------------------------

  const field = createField(() => services.value.agents.url, () => followed.value && services.value.agents.state === 'there' && services.value.agents.field, { modules: heardModules, ahead: heardAhead })
  /** Why the real modules are not followed, if they are not. */
  const fieldLacks = computed(() => {
    if (heardModules.value) {
      return ''
    }
    const { state, field: offered } = services.value.agents
    if (state !== 'there') {
      return state === 'away' ? 'The simulation service does not answer' : 'The simulation service has not been asked'
    }
    return offered ? field.trouble.value : 'The simulation service does not follow the real modules: it was started without --aas'
  })
  /** The simulated line made of the modules that stand on the real table, each following its real one. */
  function useReal () {
    const result = fromAas()
    if ('problem' in result) {
      say(`${result.problem}.`, true)
      return
    }
    if (live.running.value) {
      say('The line is running live: end that run first', true)
      return
    }
    const standing = realLine.value ? modulesOf(realLine.value.modules.value) : [] // as they are plugged in now, which the AASs may not have yet
    const modules = followAll(standing.length > 0 ? standing : result.config.modules, field.reals.value)
    shadowing.value = false
    use({ ...result.config, name: 'With the real modules', modules })
    const many = modules.filter(module => module.source).length
    say(`${many} of ${modules.length} modules follow the real ones in a live run${many < modules.length ? ', the others are simulated only' : ''}`)
  }

  const mode = computed<Mode>(() => shadowing.value ? 'shadow' : (line.value.modules.some(({ source }) => source) ? 'mixed' : 'simulation'))
  /** Mixed is asked for: until when modules are paired with the real ones as these answer, one after the other, and the line so made. */
  let mixing = 0
  let mixed: LineConfig | undefined
  function setMode (wanted: Mode) {
    mixing = 0
    if (wanted === 'shadow') {
      shadowing.value = true
      return
    }
    shadowing.value = false
    if (wanted === 'simulation' && mode.value === 'mixed') {
      change(line => {
        for (const module of line.modules) {
          delete module.source
        }
      }, 'Every module is simulated only')
    } else if (wanted === 'mixed' && mode.value !== 'mixed') {
      followed.value = true
      mixing = Date.now() + MIXES
      mixed = undefined
      mix()
    }
  }
  function mix () {
    if (Date.now() > mixing || (mixed && mixed !== line.value)) { // or it was changed by hand since
      return
    }
    if (field.reals.value.length === 0) {
      const { state } = services.value.agents
      if (fieldLacks.value && state !== 'asking') {
        mixing = 0
        say(`${fieldLacks.value}: every module is simulated`, true)
      } else {
        say('Reading the real modules …')
      }
      return
    }
    const placed = fromAas()
    const standing = 'config' in placed ? placed.config.modules : [] // which real one stands at a module's place
    const known = line.value.modules.map(module => ({ ...module, aas: module.aas ?? standing.find(({ kind, place }) => kind === module.kind && place === module.place)?.aas }))
    const modules = followAll(known, field.reals.value)
    const many = modules.filter(({ source }) => source).length
    if (many === 0) {
      say('No real module of these kinds has answered yet')
      return
    }
    if (many === line.value.modules.filter(({ source }) => source).length) {
      return
    }
    change(line => {
      line.modules = modules
    }, `${many} of ${modules.length} modules follow the real ones in a live run`)
    mixed = line.value
  }
  watch([field.reals, fieldLacks], mix)

  // Its result ---------------------------------------------------------------------------------------------------------------

  /** One run in full, to be played. */
  const played = shallowRef<RunResult>()
  const playedBy = ref<Engine>('model')
  /** The run played is still being computed: it grows. */
  const growing = ref(false)
  const problems = ref<string[]>([])
  /** What the line comes to: the runs of its own control as far as they are there, else the model's. */
  const outcome = shallowRef<Outcome>()
  /** What the model says, for the ideas and beside the real control's result. */
  const quick = shallowRef<Outcome>()
  const ideas = shallowRef<Idea[]>()
  /** The real control's runs under way, and what kept them from coming. */
  const running = ref<{ done: number, of: number }>()
  const trouble = ref('')
  /** Whether the line as it stands has been run, or is being run. */
  const ran = ref(false)
  let asked = 0
  let stopReal = new AbortController()

  /** The line at rest: what is under way is stopped, and what came of an earlier run is put away. */
  function rest () {
    asked++
    pool.drop('line')
    stopReal.abort()
    stopReal = new AbortController()
    ran.value = false
    growing.value = false
    played.value = undefined
    outcome.value = undefined
    quick.value = undefined
    ideas.value = undefined
    running.value = undefined
    trouble.value = ''
    problems.value = lacks(line.value)
  }

  /** Runs the line on what was chosen. */
  async function simulate () {
    rest()
    if (problems.value.length > 0) {
      return
    }
    ran.value = true
    const ticket = asked
    const config = clone(line.value)
    const old = () => ticket !== asked
    const { signal } = stopReal
    void simulateQuick(config, old)
    const { control } = config
    if (engine.value === 'real' && control !== 'central' && services.value[control].state !== 'there') {
      await findService(control) // asked for before it had answered, or it is there again
    }
    const by = engineFor(config)
    if (!old() && by !== 'model') {
      void simulateReal(by, config, old, signal)
    }
  }

  async function simulateReal (by: Real, config: LineConfig, old: () => boolean, signal: AbortSignal) {
    running.value = { done: 0, of: SEEDS }
    await new Promise(resolve => setTimeout(resolve, SETTLES))
    if (old()) {
      return
    }
    const runs: RunResult[] = []
    /** The run played from its beginning, instead of the quick model's. */
    const show = (result: RunResult) => {
      played.value = result
      playedBy.value = by
      if (!live.run.value) {
        time.value = 0
      }
    }
    try {
      await real[by].runs(config, seedsOf(config, SEEDS).map(({ seed }) => seed), {
        log: [1],
        signal,
        soFar: result => {
          if (old()) {
            return
          }
          if (!growing.value) {
            show(result)
            growing.value = true
          }
          played.value = result
        },
        each: result => {
          if (old()) {
            return
          }
          runs.push(result)
          running.value = { done: runs.length, of: SEEDS }
          if (result.log) {
            if (!growing.value) {
              show(result)
            }
            played.value = result // watched from its beginning, it goes on where it is
            growing.value = false
          }
          if (runs.length > 1) { // one alone says nothing of how far they spread
            outcome.value = gather(config, runs.toSorted((a, b) => a.seed - b.seed), by)
          }
        },
      })
      if (!old() && kept.value.some(row => !row.outcomes[by] && !differs(row.config, config))) { // kept while it was being run
        kept.value = kept.value.map(row => row.outcomes[by] || differs(row.config, config) ? row : { ...row, outcomes: { ...row.outcomes, [by]: outcome.value } })
      }
    } catch (error) {
      if (!old()) {
        trouble.value = error instanceof Error ? error.message : String(error)
        outcome.value = quick.value // a part of the runs is not a result
        void findService(by)
      }
    } finally {
      if (!old()) {
        running.value = undefined
        growing.value = false
      }
    }
  }

  async function simulateQuick (config: LineConfig, old: () => boolean) {
    try {
      const [first] = await pool.runs([{ config, seed: 1 }], { log: true, first: true, tag: 'line' })
      if (old()) {
        return
      }
      if (!growing.value && (playedBy.value === 'model' || !running.value?.done)) {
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
    if (!live.running.value && !ran.value) { // with the quick model the change has started it
      void simulate()
    }
  }

  // The lines kept for comparison --------------------------------------------------------------------------------------------

  const measure = ref<Measure>('rate')

  /** The kept lines are held against each other each under its own control, which the services run on the same table with the same
   * random numbers; or all on the quick model, where one of them cannot run really. */
  const keptReally = computed(() => kept.value.every(row => engineFor(row.config) !== 'model'))
  const keptBy = (config: LineConfig): Engine => keptReally.value ? engineFor(config) : 'model'
  const keptEngines = computed(() => [...new Set(kept.value.map(row => keptBy(row.config)))])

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
    for (const { config } of row ? [row] : kept.value) {
      beingRun.get(config)?.stop.abort()
    }
    kept.value = row ? kept.value.filter(other => other !== row) : []
  }
  const beingRun = shallowReactive(new Map<LineConfig, { by: Engine, stop: AbortController }>())
  /** The kept lines without a result of the engine they are compared on, and not being run on it. */
  const keptLack = computed(() => kept.value.filter(({ config, outcomes }) => !outcomes[keptBy(config)] && beingRun.get(config)?.by !== keptBy(config)).length)
  /** Runs the kept lines that have no result of the engine they are compared on. The one that is on the table and being run there
   * gets its result from there. */
  async function runKept () {
    await Promise.all(kept.value.filter(row => !row.outcomes[keptBy(row.config)]).map(async ({ config }) => {
      const by = keptBy(config)
      if (beingRun.get(config)?.by === by || (by !== 'model' && running.value && !differs(config, line.value))) {
        return
      }
      beingRun.get(config)?.stop.abort()
      const stop = new AbortController()
      beingRun.set(config, { by, stop })
      try {
        const jobs = seedsOf(config, SEEDS)
        const runs = by === 'model' ? await pool.runs(jobs, { tag: 'kept' }) : await real[by].runs(config, jobs.map(({ seed }) => seed), { signal: stop.signal })
        const result = gather(config, runs, by)
        kept.value = kept.value.map(other => other.config === config ? { ...other, outcomes: { ...other.outcomes, [by]: result } } : other)
      } catch (error) {
        if (!(error instanceof Dropped) && !stop.signal.aborted) {
          say(error instanceof Error ? error.message : String(error), true)
        }
      } finally {
        if (beingRun.get(config)?.stop === stop) {
          beingRun.delete(config)
        }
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
      policies: policies && line.value.control !== 'scheduler' ? Object.keys(POLICIES) as Policy[] : undefined,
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
      if (by !== 'model') {
        const checked = await check(by, base, result, signal)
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

  /** The search's best lines on the real agents or scheduler, beside the line on the table; on down the list while too few of them
   * work. */
  async function check (by: Real, base: LineConfig, { best, all, measure }: Found, signal: AbortSignal) {
    const checks = CHECKS[by]
    const seeds = Array.from({ length: checks.seeds }, (_, i) => i + 1)
    const order = [...best, ...all.filter(outcome => !best.includes(outcome)).toSorted((a, b) => cost(a, measure) - cost(b, measure))]
      .filter(outcome => outcome.means)
      .slice(0, checks.most)
    const outcomes: Outcome[] = []
    let done = 0
    let of = 0
    const tell = () => {
      if (!signal.aborted) {
        progress.value = { by, done, of }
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
          const runs = await real[by].runs(config, seeds, { signal, each: () => {
            done++
            tell()
          } })
          results[i] = gather(config, runs, by)
        }
      }))
      return results
    }
    const [now, ...first] = await runAll([base, ...order.slice(0, checks.lines).map(({ config }) => config)])
    outcomes.push(...first)
    while (outcomes.filter(({ failed, givenUp }) => failed === 0 && givenUp === 0).length < checks.enough && outcomes.length < order.length) {
      outcomes.push(...await runAll(order.slice(outcomes.length, outcomes.length + checks.lines).map(({ config }) => config)))
    }
    return { now: now!, best: outcomes.toSorted((a, b) => cost(a, measure) - cost(b, measure)) }
  }
  function stopLooking () {
    stopSearch.abort()
    progress.value = undefined
    pool.drop('search')
  }

  // The line from the AASs ---------------------------------------------------------------------------------------------------

  function fromAas () {
    const shuttles = aas.models.value.filter(model => /shuttle\d+(?:aas)?$/i.test(model.shell.idShort ?? '')).length
    return lineFromAas({ geometry: aas.geometry.value, modules: aas.modules.value, shuttles })
  }
  async function readAas () {
    await aas.refresh()
    if (aas.error.value) {
      say(`The AASs could not be read: ${aas.error.value}`, true)
      return
    }
    const result = fromAas()
    if ('problem' in result) {
      say(`${result.problem}.`, true)
      return
    }
    use({ ...result.config, ...making() })
    const says = [`${result.config.modules.length} modules and ${result.config.shuttles} shuttles as the AASs have them`]
    if (result.left.length > 0) {
      says.push(`At none of the places: ${result.left.join(', ')}`)
    }
    // Placed on the table, but not among the line's parts: left out, as on the other pages.
    const strangers = aas.models.value.filter(model => kind(model) === 'Module' && !inStorage(model) && aas.modules.value.every(({ id }) => id !== model.shell.id) && pose(model, aas.table.value!) && moduleKind(label(model.shell)))
    if (aas.line.value && strangers.length > 0) {
      says.push(`Not a part of ${label(aas.line.value.shell)}: ${strangers.map(model => label(model.shell)).join(', ')}`)
    }
    say(`${says.join('. ')}.`)
  }

  // The player ---------------------------------------------------------------------------------------------------------------

  const showMessages = ref(false) // the dots distract from the line: shown when asked for
  /** What is shown: the live run while there is one, else the one played. */
  const log = computed(() => live.run.value?.log ?? played.value?.log)
  const span = computed(() => live.run.value?.log ? live.run.value.t : played.value?.span ?? 0)
  function seek (t: number) {
    time.value = Math.max(0, Math.min(span.value, t))
    live.following.value = t >= span.value - 0.05
  }
  /** The time shown, ``passed`` s of the wall clock later. */
  function tick (passed: number) {
    if (!playing.value || !log.value) {
      return
    }
    if (live.running.value) {
      time.value = live.following.value ? follow(time.value, span.value, passed, speed.value) : Math.min(span.value, time.value + passed * speed.value)
    } else if (live.run.value && time.value >= span.value) {
      playing.value = false // it was watched to its end
    } else if (growing.value && !live.run.value) {
      time.value += passed * Math.min(speed.value, Math.max(0, span.value - time.value) / LAG) // to where it is computed, and on with it
    } else {
      time.value = time.value >= span.value ? 0 : Math.min(span.value, time.value + passed * speed.value)
    }
  }
  /** Why the line cannot be run live, if it cannot. */
  const liveLacks = computed(() => {
    const { state, live: offered } = services.value.agents
    if (line.value.control !== 'agents') {
      return 'Only the agents run a line live: choose them under Run by'
    }
    if (state !== 'there') {
      return engine.value === 'real' ? 'The simulation service does not answer' : 'The quick model does not run live: choose the real code'
    }
    if (!offered) {
      return 'The simulation service is an older one, without live runs'
    }
    const sources = line.value.modules.map(module => module.source)
    if (sources.some(Boolean) && !services.value.agents.field) {
      return 'Some modules follow real ones, which the simulation service does not: it was started without --aas'
    }
    if (sources.includes('real') && !services.value.agents.commands) {
      return 'One of the modules is the real one, which the simulation service may not run: it was started without --commands'
    }
    return lacks(line.value)[0] ?? ''
  })

  function rename (name: string) {
    line.value = { ...line.value, name: name.trim().slice(0, 80) || 'A line' }
  }

  watch(line, (next, before) => {
    if (!next.modules.some(module => module.place === selected.value)) {
      selected.value = undefined
    }
    if (differs(next, before)) {
      renew()
    }
  }, { flush: 'sync' }) // before who changed it goes on, and may ask for its runs
  function renew () {
    if (engine.value === 'model') {
      void simulate()
    } else {
      rest()
    }
  }
  watch(engine, renew)
  rest()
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
    for (const by of REALS) {
      clearTimeout(again[by])
    }
    for (const control of [stopReal, stopSearch, ...[...beingRun.values()].map(({ stop }) => stop)]) {
      control.abort()
    }
    pool.close()
  })

  return {
    products, readProducts, makes, making,
    line, past, selected, view, said, hint, names, freePlaces, say, change, rename, use, undo, addModule, changeModule, moveModule, removeModule, over, drop,
    engine, engineFor, service, findService, running, trouble, ran, simulate, rest,
    played, playedBy, growing, problems, outcome, quick, ideas, useIdea,
    kept, keptBy, keptEngines, keptLack, measure, keep, unkeep, runKept,
    wanted, progress, found, candidates, look, stopLooking,
    readAas, reading: aas.loading, fromAas,
    shadowing, shadow, tracks, realModules, realLine, windows, openWindow, closeWindow, services, field, followed, fieldLacks, useReal, mode, setMode,
    log, time, playing, speed, showMessages, span, seek, tick, live, liveLacks,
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
