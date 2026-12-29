import type { Kind, LineConfig, Place, Source } from './engine/config'
import type { RunLog, RunResult } from './engine/run'
import type { Began, ModuleState, Standing, Watched } from './live'
import type { Real } from './useField'
import type { Drag } from './view'
import type { Ref, ShallowRef } from 'vue'
import { dockOf, KINDS, moduleNames, PLACE_NAMES } from './engine/config'
import { atTheirPlaces, emptyLog, grow, lineAfter, nextName, standingAt, watchLive } from './live'

/** The live run of the page: its log as it grows, the clock that follows it, and what a person does to its modules. */

export interface LiveRun {
  /** ``beginning``: the service lays the line out; ``ended``: the batch is done, the run can be played again; ``broken``: no more comes. */
  state: 'beginning' | 'running' | 'ended' | 'broken'
  line: LineConfig
  /** What has been told, and up to when. */
  t: number
  log?: RunLog
  counts: Record<string, number>
  /** The real modules in it, by their names in the run. With any the run keeps to the real time (``tied``). */
  real: Record<string, Real>
  tied: boolean
  result?: RunResult
  why?: string
}

/** The picture follows so many seconds of the wall clock behind what is told last (a row comes every 0.2 s), and jumps there once it is
 * further behind than this. */
const BEHIND = 0.4
const TOO_FAR = 3

/** The time shown after ``passed`` s of the wall clock: at the run's speed, a little quicker or slower to stay behind ``told``, and never
 * past it. */
export function follow (time: number, told: number, passed: number, speed: number): number {
  const behind = (told - time) / speed
  if (behind > TOO_FAR || behind < 0) {
    return Math.max(0, told - BEHIND * speed)
  }
  return Math.min(told, time + passed * speed * Math.min(1.5, Math.max(0, 1 + 0.6 * (behind - BEHIND))))
}

export interface LiveNeeds {
  line: ShallowRef<LineConfig>
  url: () => string
  time: Ref<number>
  playing: Ref<boolean>
  speed: Ref<number>
  say: (text: string, wrong?: boolean) => void
}

export function createLive ({ line, url, time, playing, speed, say }: LiveNeeds) {
  const run = shallowRef<LiveRun>()
  /** The picture follows the run; not after the slider was moved back. */
  const following = ref(true)
  const running = computed(() => run.value?.state === 'beginning' || run.value?.state === 'running')
  let watched: Watched | undefined

  function set (values: Partial<LiveRun>) {
    run.value = { ...run.value!, ...values }
  }
  function start () {
    close()
    const config = structuredClone(line.value)
    const tied = config.modules.some(module => module.source)
    run.value = { state: 'beginning', line: config, t: 0, counts: {}, real: {}, tied }
    if (tied) {
      speed.value = 1
    }
    following.value = true
    playing.value = true
    watched = watchLive(url(), config, 1 + Math.floor(Math.random() * 1e6), speed.value, {
      began: (began: Began) => {
        time.value = 0
        set({ state: 'running', log: emptyLog(began) })
      },
      row: row => {
        const { log, counts, real } = run.value!
        set({ t: row.t, log: grow(log!, row), counts: { ...counts, ...row.counts }, real: row.real ? { ...real, ...Object.fromEntries(row.real.map(one => [one.id, one])) } : real })
        for (const { text, wrong } of row.said ?? []) {
          say(text, wrong)
        }
      },
      ended: result => {
        const log = result.log && atTheirPlaces({ ...result.log, problems: result.problems ?? [], refills: result.refills?.stays })
        set({ state: 'ended', result, t: result.span || run.value!.t, log: log ?? run.value!.log, why: result.ok ? undefined : result.why })
      },
      broke: why => {
        set({ state: 'broken', why })
        playing.value = false
        say(why, true)
      },
    })
  }
  /** Ends the run where it is, or puts one that has ended away. */
  function close () {
    watched?.close()
    watched = undefined
    if (run.value) {
      run.value = undefined
      time.value = 0
      playing.value = true
    }
  }
  /** The line as the run left it. */
  const left = () => run.value?.log ? lineAfter(run.value.line, run.value.log) : undefined

  // With real modules in it only the picture stops: they go on.
  const paced = () => running.value && !run.value!.tied
  watch(playing, on => paced() && watched?.order({ do: on ? 'go' : 'pause' }))
  watch(speed, value => paced() && watched?.order({ do: 'speed', speed: value }))

  // What stands where ----------------------------------------------------------------------------------------------------------

  const changes = computed(() => run.value?.log?.modules ?? [])
  const told = computed(() => changes.value.filter(({ t }) => t <= time.value).length)
  /** The same list as before while nothing in it is another: a row comes five times a second. */
  const kept = (found: Standing[], before?: Standing[]) => before && JSON.stringify(before) === JSON.stringify(found) ? before : found
  const sources = computed(() => {
    const modules = run.value?.line.modules ?? []
    return new Map<string, Source | undefined>(moduleNames(modules).map((name, i) => [name, modules[i]!.source]))
  })
  const standing = (log: RunLog, t: number): Standing[] => standingAt(log, t).map(module => sources.value.get(module.id) ? { ...module, source: sources.value.get(module.id) } : module)
  /** The modules at the time shown, once the run has told of them. */
  const shown = computed<Standing[] | undefined>(before => {
    const { log } = run.value ?? {}
    return log && changes.value.length > 0 ? kept(standing(log, changes.value[told.value - 1]?.t ?? 0), before) : undefined
  })
  /** The modules as they are now, which is what orders are about. */
  const now = computed<Standing[]>(before => {
    const { log } = run.value ?? {}
    return kept(log && changes.value.length > 0 ? standing(log, Infinity) : [], before)
  })
  const at = (place?: Place) => now.value.find(module => module.place === place && !module.out) ?? now.value.find(module => module.place === place)
  const free = computed(() => PLACE_NAMES.filter(place => now.value.every(module => module.place !== place || module.out)))

  // What a person does ---------------------------------------------------------------------------------------------------------

  function act (what: () => void) {
    if (run.value?.state === 'running') {
      following.value = true // what follows is seen
      playing.value = true
      what()
    }
  }
  const unplug = (id: string) => act(() => watched!.order({ do: 'unplug', id }))
  const reset = (id: string) => act(() => watched!.order({ do: 'reset', id }))
  /** The person watching refills a module, whoever was coming. */
  const refill = (id: string) => act(() => watched!.order({ do: 'refill', id }))
  /** The next fill comes out short. */
  const short = (id: string) => act(() => watched!.order({ do: 'short', id }))
  /** Plugs a module in, unplugged first if it is not. */
  function plug ({ id, kind, out }: Standing, place: Place) {
    act(() => {
      if (!out) {
        watched!.order({ do: 'unplug', id })
      }
      watched!.order({ do: 'plug', id, dock: dockOf(kind, place) })
    })
  }
  function add (kind: Kind, place = free.value.find(place => !at(place)) ?? free.value[0]) {
    if (!place) {
      say('Every place is taken')
      return
    }
    const { mean, spread } = KINDS[kind].time
    const id = nextName(kind, [...moduleNames(run.value!.line.modules), ...now.value.map(module => module.id)])
    act(() => watched!.order({ do: 'add', module: { id, kind, dock: dockOf(kind, place), seconds: mean, spread } }))
  }
  /** A module dragged: off the table is unplugged, onto a place is plugged in there. */
  function drop ({ kind, from, over, taken }: Drag) {
    const module = at(from)
    if (over && taken) {
      say(`${over} is taken. Unplug its module first`)
    } else if (!from) {
      if (over) {
        add(kind, over)
      }
    } else if (module && over && (module.out || over !== from)) {
      plug(module, over)
    } else if (module && !over && !module.out) {
      unplug(module.id)
    }
  }

  onScopeDispose(() => watched?.close())
  return { run, running, following, start, close, left, shown, now, free, at, unplug, plug, reset, refill, short, add, drop }
}
export type LiveState = ReturnType<typeof createLive>
/** How a state is marked: at work, something a person has to do, something wrong, or on its way. */
export function markOf (state: ModuleState): 'good' | 'asks' | 'wrong' | 'soon' | 'out' {
  return ({ 'on': 'good', 'reset': 'asks', 'at the module': 'asks', 'no dock': 'wrong', 'unplugged': 'out' } as const)[state as 'on'] ?? 'soon'
}
