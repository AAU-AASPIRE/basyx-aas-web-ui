import type { LogLine } from './live'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { LINE, liveEndpoints, logLine } from './live'

/** A resource agent's published state (aaspire-mas line/resource.py, ``resource/<agent>/state``). */
export interface ResourceState {
  resource: string
  available?: boolean
  busy?: boolean
  module?: string | null
  station?: number[] | null
  holds?: string[]
  bookings?: Record<string, any>[]
  time?: number
}

const LIMIT = 500

// One Zenoh session (zenoh-ts, through the remote API on the router's side) for the sections that show
// the agents; open while any of them is.
const log = shallowRef<LogLine[]>([])
const resources = shallowRef<Record<string, ResourceState>>({})
const connected = ref(false)
const error = ref('')
const endpoint = ref('')
let users = 0
let close: (() => Promise<void>) | undefined
let opening: Promise<void> | undefined

function take (key: string, text: string) {
  if (key.endsWith('/state') && key.includes('/resource/')) {
    try {
      const state = JSON.parse(text) as ResourceState
      resources.value = { ...resources.value, [key.split('/').at(-2)!]: state }
    } catch {
    // not JSON: no state to keep
    }
    return
  }
  log.value = [logLine(key, text), ...log.value].slice(0, LIMIT)
}

/** The agents' journal entries, line events and resource states, live from Zenoh. */
export function useAgents () {
  const infrastructure = useInfrastructureStore()

  async function open () {
    const { zenoh: url } = liveEndpoints(infrastructure.getAASRepoURL)
    endpoint.value = url
    const { Config, Session, Sample } = await import('@eclipse-zenoh/zenoh-ts')
    const session = await Session.open(new Config(url))
    if (users === 0) {
      await session.close()
      return
    }
    connected.value = true
    error.value = ''
    const handler = (sample: InstanceType<typeof Sample>) => take(sample.keyexpr().toString(), sample.payload().toString())
    const subscribers = await Promise.all([`aaspire/${LINE}/trace/*`, `aaspire/${LINE}/events/**`, `aaspire/${LINE}/resource/*/state`]
      .map(key => session.declareSubscriber(key, { handler })))
    close = async () => {
      await Promise.all(subscribers.map(subscriber => subscriber.undeclare()))
      await session.close()
      connected.value = false
    }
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
  }

  onMounted(() => {
    users++
    if (users === 1) {
      opening = open().catch(error_ => {
        connected.value = false
        error.value = error_ instanceof Error ? error_.message : String(error_)
      })
    }
  })
  onBeforeUnmount(() => {
    users--
    if (users === 0) {
      void opening?.then(async () => {
        if (users === 0) {
          await close?.()
          close = undefined
        }
      })
    }
  })

  return { log, resources, connected, error, endpoint }
}
