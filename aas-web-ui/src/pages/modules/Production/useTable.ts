import type { Batch, TableLayout, TableMessage } from './live'
import type { MqttClient } from 'mqtt'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { uuid } from '../Configurator/uuid'
import { liveEndpoints, parseBatch, parseLayout, parseTable } from './live'
import { sharedConnection } from './shared'

/** The controller publishes at least every 5 s: after twice that its last message is how the table was. */
export const QUIET_S = 10

// One MQTT connection for every section that shows the table; open while any of them is.
const message = shallowRef<TableMessage>()
const layout = shallowRef<TableLayout>()
const connected = ref(false)
const error = ref('')
const broker = ref('')
// The clock the message's age is read against, ticking while the connection is open.
const now = ref(Date.now())
const shared = sharedConnection(why => {
  error.value = String(why)
})

/** Told of every motion as it comes: of the shuttles, or of the robot of the module named. */
type OnMotion = (batch: Batch, robot?: string) => void
const listeners = new Set<OnMotion>()

/** The table's live state (the shuttles' poses and states) and its layout (the flyways, as the PMC
 * has them) from the planar controller, over MQTT. ``onMotion``: also what moves, as fast as it is measured. */
export function useTable (onMotion?: OnMotion) {
  const infrastructure = useInfrastructureStore()

  async function open (): Promise<() => void> {
    const { mqtt: url, topic, robots } = liveEndpoints(infrastructure.getAASRepoURL)
    broker.value = url
    const { connect } = await import('mqtt')
    const ticker = setInterval(() => {
      now.value = Date.now()
    }, 1000)
    const client: MqttClient = connect(url, { reconnectPeriod: 3000, connectTimeout: 5000, clientId: `web-ui-${uuid().slice(0, 8)}` })
    client.on('connect', () => {
      connected.value = true
      error.value = ''
      client.subscribe([topic, `${topic}/layout`, `${topic}/motion`, `${robots}/+/motion`])
    })
    client.on('close', () => {
      connected.value = false
    })
    client.on('error', error_ => {
      error.value = error_.message
    })
    client.on('message', (at, payload) => {
      const text = new TextDecoder().decode(payload)
      if (at === `${topic}/layout`) {
        layout.value = parseLayout(text) ?? layout.value
        return
      }
      if (at.endsWith('/motion')) {
        const batch = listeners.size > 0 ? parseBatch(text) : undefined
        const robot = at.startsWith(`${robots}/`) ? at.slice(robots.length + 1, -'/motion'.length) : undefined
        for (const listener of batch ? listeners : []) {
          listener(batch!, robot)
        }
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
