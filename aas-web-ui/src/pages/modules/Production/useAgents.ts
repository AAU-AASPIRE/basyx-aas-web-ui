import type { LogLine } from './live'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { LINE, liveEndpoints, logLine } from './live'
import { sharedConnection } from './shared'

/** A resource agent's published state (aaspire-mas line/resource.py, ``resource/<agent>/state``). */
export interface ResourceState {
  resource: string
  available?: boolean
  busy?: boolean
  paused?: boolean
  /** Taken out of the line by a person's order. */
  taken_out?: boolean
  /** As the registration found it: false once it was unplugged (absent: nobody registers it). */
  connected?: boolean
  /** Back on the line, brought up by a person's reset. */
  waits_for_reset?: boolean
  module?: string | null
  dock?: number[] | null
  holds?: string[]
  bookings?: Record<string, any>[]
  time?: number
}

const LIMIT = 500
/** How often a lost connection is tried again. */
const AGAIN_MS = 5000

// One Zenoh session (zenoh-ts, through the remote API on the router's side) for the sections that show
// the agents; open while any of them is.
const log = shallowRef<LogLine[]>([])
/** Told of every line as it comes: a page that keeps more of the story than the log's last lines. */
const hearers = new Set<(line: LogLine) => void>()
const states = shallowRef<Record<string, ResourceState>>({})
/** The agents running now, by their liveliness tokens; undefined while nobody has said (then every state kept is shown). */
const alive = shallowRef<ReadonlySet<string>>()
/** The state of every resource whose agent runs: the router keeps the last one of an agent that has stopped too. */
const resources = computed(() => runningOnly(states.value, alive.value))
const connected = ref(false)
const error = ref('')
const endpoint = ref('')
let lost: (() => boolean) | undefined
let timer: ReturnType<typeof setInterval> | undefined
let users = 0
const shared = sharedConnection(why => {
  connected.value = false
  error.value = why instanceof Error ? why.message : String(why)
})

/** Says of a journal entry whether it, or a later one of its agent's run, came before: what the recorder has not
 * acknowledged the agents send again (aaspire-mas journal.py), and told twice a vial would be made twice. */
export function heardBefore (): (entry: Record<string, unknown>) => boolean {
  const last = new Map<string, number>()
  return ({ agent, run, seq }) => {
    if (typeof seq !== 'number') {
      return false
    }
    const key = `${agent}/${run}`
    if (seq <= (last.get(key) ?? 0)) {
      return true
    }
    last.set(key, seq)
    return false
  }
}
const heard = heardBefore()

function take (key: string, text: string) {
  if (key.endsWith('/state') && key.includes('/resource/')) {
    try {
      const state = JSON.parse(text) as ResourceState
      states.value = { ...states.value, [key.split('/').at(-2)!]: state }
    } catch {
    // not JSON: no state to keep
    }
    return
  }
  const line = logLine(key, text)
  if (line.entry && key.includes('/trace/') && heard(line.entry)) {
    return
  }
  log.value = [line, ...log.value].slice(0, LIMIT)
  for (const hear of hearers) {
    hear(line)
  }
}

export function runningOnly<T> (found: Record<string, T>, running?: ReadonlySet<string>): Record<string, T> {
  return running ? Object.fromEntries(Object.entries(found).filter(([name]) => running.has(name))) : found
}

/** The agents' journal entries, line events and resource states, live from Zenoh. */
export function useAgents () {
  const infrastructure = useInfrastructureStore()

  async function open (): Promise<() => Promise<void>> {
    const { zenoh: url } = liveEndpoints(infrastructure.getAASRepoURL)
    endpoint.value = url
    const { Config, Session, Sample, SampleKind } = await import('@eclipse-zenoh/zenoh-ts')
    const session = await Session.open(new Config(url))
    lost = () => session.isClosed()
    connected.value = true
    error.value = ''
    const handler = (sample: InstanceType<typeof Sample>) => take(sample.keyexpr().toString(), sample.payload().toString())
    const subscribers = await Promise.all([`aaspire/${LINE}/trace/*`, `aaspire/${LINE}/events/**`, `aaspire/${LINE}/resource/*/state`]
      .map(key => session.declareSubscriber(key, { handler })))
    // Who runs: a token for each agent, those there already first; gone when it stops or its process dies.
    const tokens = `aaspire/${LINE}/alive/`
    alive.value = new Set()
    subscribers.push(await session.liveliness().declareSubscriber(`${tokens}**`, {
      history: true,
      handler: sample => {
        const now = new Set(alive.value)
        const name = sample.keyexpr().toString().slice(tokens.length)
        if (sample.kind() === SampleKind.DELETE) {
          now.delete(name)
        } else {
          now.add(name)
        }
        alive.value = now
      },
    }))
    // The states the router keeps (its storage), for the resources that published before this view opened.
    const replies = await session.get(`aaspire/${LINE}/resource/*/state`)
    if (replies) {
      for await (const reply of replies) {
        const result = reply.result()
        if (result instanceof Sample) {
          handler(result)
        }
      }
    }
    return async () => {
      connected.value = false
      if (!session.isClosed()) {
        await Promise.all(subscribers.map(subscriber => subscriber.undeclare()))
        await session.close()
      }
    }
  }

  /** The router restarted, or was not there yet: opened again. */
  function look () {
    const gone = lost?.() === true
    if (gone) {
      connected.value = false
      error.value = 'the connection was lost'
      lost = undefined
    }
    if (gone || !shared.isOpen) {
      void shared.again(gone)
    }
  }

  onMounted(() => {
    users++
    void shared.enter(open)
    timer ??= setInterval(look, AGAIN_MS)
  })
  onBeforeUnmount(() => {
    users--
    if (users === 0) {
      clearInterval(timer)
      timer = undefined
    }
    void shared.leave()
  })

  /** ``hear`` is told of the lines kept so far, the oldest first, then of each as it comes, while the component is shown. */
  function onLine (hear: (line: LogLine) => void) {
    for (const line of log.value.toReversed()) {
      hear(line)
    }
    hearers.add(hear)
    onBeforeUnmount(() => hearers.delete(hear))
  }

  return { log, resources, alive, connected, error, endpoint, onLine }
}
