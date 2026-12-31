import type { Batch, TableLayout, TableMessage, ToldModule } from './live'
import type { Real } from './simulation/useField'
import type { MqttClient } from 'mqtt'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { uuid } from './configure/uuid'
import { liveEndpoints, parseBatch, parseLayout, parseTable, toldModules } from './live'
import { sharedConnection } from './shared'

/** The controller publishes at least every 5 s: after twice that its last message is how the table was. */
export const QUIET_S = 10

// One MQTT connection for all that moves on the line and every section that shows it; open while any of them is.
const message = shallowRef<TableMessage>()
const layout = shallowRef<TableLayout>()
/** The modules by their AASs' names, from the service that follows them. */
const told = shallowRef(new Map<string, ToldModule>())
const connected = ref(false)
const error = ref('')
const broker = ref('')
// The clock the message's age is read against, ticking while the connection is open.
const now = ref(Date.now())
const shared = sharedConnection(why => {
  error.value = String(why)
})

/** When one of them was last told of (ms of this page's clock), not only kept by the broker from before. */
const heardAt = ref(-Infinity)
/** The teller's clock less this page's, s, by its newest message. */
const ahead = ref(0)
/** The modules, while they are told of; none when nobody has told of them lately. */
export const heardModules = computed<Real[] | undefined>(() => {
  const all = [...told.value.values()].filter(({ aas }) => aas)
  return connected.value && all.length > 0 && now.value - heardAt.value <= 1000 * QUIET_S ? all : undefined
})
export const heardAhead = readonly(ahead)

/** Told of every motion as it comes: of the shuttles, of the robot of the module named, or of the axis of the module with that AAS. */
type OnMotion = (batch: Batch, of?: { robot: string } | { module: string }) => void
const listeners = new Set<OnMotion>()

/** The table's live state (the shuttles' poses and states) and its layout (the flyways, as the PMC
 * has them) from the planar controller, over MQTT. ``onMotion``: also what moves, as fast as it is measured. */
export function useTable (onMotion?: OnMotion) {
  const infrastructure = useInfrastructureStore()

  async function open (): Promise<() => void> {
    const { mqtt: url, topic, robots, modules } = liveEndpoints(infrastructure.getAASRepoURL)
    broker.value = url
    const { connect } = await import('mqtt')
    const ticker = setInterval(() => {
      now.value = Date.now()
    }, 1000)
    const client: MqttClient = connect(url, { reconnectPeriod: 3000, connectTimeout: 5000, clientId: `web-ui-${uuid().slice(0, 8)}` })
    client.on('connect', () => {
      connected.value = true
      error.value = ''
      client.subscribe([topic, `${topic}/layout`, `${topic}/motion`, `${robots}/+/motion`, `${modules}/#`])
    })
    client.on('close', () => {
      connected.value = false
    })
    client.on('error', error_ => {
      error.value = error_.message
    })
    client.on('message', (at, payload, packet) => {
      const text = new TextDecoder().decode(payload)
      if (at === `${topic}/layout`) {
        layout.value = parseLayout(text) ?? layout.value
        return
      }
      if (at.endsWith('/motion')) {
        const batch = listeners.size > 0 ? parseBatch(text) : undefined
        const name = at.split('/').at(-2)!
        const aas = at.startsWith(`${modules}/`) ? told.value.get(name)?.aas ?? '' : undefined
        const of = aas === undefined ? (at.startsWith(`${robots}/`) ? { robot: name } : undefined) : { module: aas }
        for (const listener of batch ? listeners : []) {
          listener(batch!, of)
        }
        return
      }
      if (at.startsWith(`${modules}/`)) {
        const next = toldModules(told.value, at.slice(modules.length + 1), text)
        const newest = next.get(at.slice(modules.length + 1))?.at
        if (newest !== undefined && (!packet.retain || Math.abs(newest - Date.now() / 1000) <= QUIET_S)) {
          heardAt.value = Date.now()
          if (!packet.retain) {
            ahead.value = newest - heardAt.value / 1000
          }
        }
        told.value = next
        return
      }
      const found = parseTable(text)
      if (found) {
        message.value = found
      }
    })
    return () => {
      client.end(true)
      clearInterval(ticker)
      connected.value = false
      told.value = new Map()
    }
  }

  onMounted(() => {
    if (onMotion) {
      listeners.add(onMotion)
    }
    void shared.enter(open)
  })
  onBeforeUnmount(() => {
    if (onMotion) {
      listeners.delete(onMotion)
    }
    void shared.leave()
  })

  /** Seconds since the controller last published (it does at least every 5 s), or undefined. */
  const age = computed(() => message.value ? Math.max(0, now.value / 1000 - message.value.at) : undefined)

  /** The controller publishes now: what the message says is how the table is, not how it was. */
  const fresh = computed(() => connected.value && age.value !== undefined && age.value <= QUIET_S)

  return { message, layout, connected, error, broker, age, fresh }
}
