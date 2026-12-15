import type { TableLayout, TableMessage } from './live'
import type { MqttClient } from 'mqtt'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { uuid } from '../Configurator/uuid'
import { liveEndpoints, parseLayout, parseTable } from './live'

// One MQTT connection for every section that shows the table; open while any of them is.
const message = shallowRef<TableMessage>()
const layout = shallowRef<TableLayout>()
const connected = ref(false)
const error = ref('')
const broker = ref('')
let client: MqttClient | undefined
// The clock the message's age is read against, ticking while the connection is open.
const now = ref(Date.now())
let ticker: ReturnType<typeof setInterval> | undefined
let users = 0
let opening: Promise<void> | undefined

/** The table's live state (the shuttles' poses and states) and its layout (the flyways, as the PMC
 * has them) from the planar controller, over MQTT. */
export function useTable () {
  const infrastructure = useInfrastructureStore()

  async function open () {
    const { mqtt: url, topic } = liveEndpoints(infrastructure.getAASRepoURL)
    broker.value = url
    const { connect } = await import('mqtt')
    if (users === 0) {
      return
    }
    ticker = setInterval(() => {
      now.value = Date.now()
    }, 1000)
    client = connect(url, { reconnectPeriod: 3000, connectTimeout: 5000, clientId: `web-ui-${uuid().slice(0, 8)}` })
    client.on('connect', () => {
      connected.value = true
      error.value = ''
      client?.subscribe([topic, `${topic}/layout`])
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
      const found = parseTable(text)
      if (found) {
        message.value = found
      }
    })
  }

  onMounted(() => {
    users++
    if (users === 1) {
      opening = open().catch(error_ => {
        error.value = String(error_)
      })
    }
  })
  onBeforeUnmount(() => {
    users--
    if (users === 0) {
      void opening?.then(() => {
        if (users === 0) {
          client?.end(true)
          client = undefined
          clearInterval(ticker)
          connected.value = false
        }
      })
    }
  })

  /** Seconds since the controller last published (it does at least every 5 s), or undefined. */
  const age = computed(() => message.value ? Math.max(0, now.value / 1000 - message.value.at) : undefined)

  return { message, layout, connected, error, broker, age }
}
