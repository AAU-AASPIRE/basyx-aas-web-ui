import type { CommandEntry, LineView, UnitMode } from './gateway'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { BY, orderHeaders } from './gateway'
import { liveEndpoints } from './live'

const PERIOD = 2000
/** A reading that takes longer is given up; after ``MISSED`` in a row what was read last is not shown any more. */
const TIMEOUT = 5000
const MISSED = 3

// One reading of the gateway for every view that shows the line; polled while any of them is open.
const view = ref<LineView>()
const connected = ref(false)
const error = ref('')
const sending = ref('')
/** Who gives the commands from this tab; kept until it is closed, so the next person does not order in this one's name. */
const by = ref(sessionStorage.getItem('production.by') ?? '')
watch(by, name => sessionStorage.setItem('production.by', name))
/** Their key, where the gateway asks for one (``view.login``): the order is then journaled in the key's name. Kept as long. */
const key = ref(sessionStorage.getItem('production.key') ?? '')
watch(key, secret => sessionStorage.setItem('production.key', secret))
let users = 0
let missed = 0
let reading: Promise<void> | undefined
let timer: ReturnType<typeof setInterval> | undefined

/** The line's state, mode and machines from its gateway (``GET /line``), and its commands. */
export function useGateway () {
  const infrastructure = useInfrastructureStore()
  const url = computed(() => liveEndpoints(infrastructure.getAASRepoURL).gateway)

  /** One reading at a time: a gateway slower than the period is not asked again meanwhile. */
  function poll () {
    reading ??= read().finally(() => {
      reading = undefined
    })
  }

  async function read () {
    try {
      const answer = await fetch(`${url.value}/line`, { signal: AbortSignal.timeout(TIMEOUT) })
      if (!answer.ok) {
        throw new Error(`${answer.status} ${answer.statusText}`)
      }
      view.value = await answer.json() as LineView
      connected.value = true
      error.value = ''
      missed = 0
    } catch (error_) {
      connected.value = false
      missed++
      if (missed >= MISSED) {
        view.value = undefined // how the line was, not how it is
      }
      error.value = `The line's gateway (${url.value}) does not answer: ${String(error_)}`
    }
  }

  /** The gateway's answer; one that could not be had is a refusal too, saying why. */
  async function send (path: string, body: Record<string, unknown>): Promise<CommandEntry> {
    const name = String(body.command ?? body.orchestrator ?? body.resource ?? (body.shuttle === undefined
      ? (body.agent ? `${body.skill ?? body.action} ${body.agent}` : '')
      : `${body.to === 'service' ? 'to service' : 'back in service'} ${body.shuttle}`))
    sending.value = name
    try {
      const answer = await fetch(`${url.value}${path}`, { method: 'POST', headers: orderHeaders(view.value?.login ? key.value : ''), body: JSON.stringify({ by: by.value.trim() || BY, ...body }) })
      const entry = await answer.json() as CommandEntry
      await read()
      return entry
    } catch (error_) {
      return { command: name, by: by.value, why: String(body.why ?? ''), time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    } finally {
      if (sending.value === name) {
        sending.value = '' // an abort sent meanwhile keeps its mark
      }
    }
  }

  /** A command (``mode`` with the unit mode; ``order``: the one a start under the behaviour tree releases), with why: the
   * gateway journals both. */
  function command (name: string, why: string, mode?: UnitMode, order?: number) {
    return send('/line/command', { command: name, why, ...(mode ? { mode } : {}), ...(order === undefined ? {} : { order }) })
  }

  function orchestrator (name: 'mas' | 'bt', why: string) {
    return send('/line/orchestrator', { orchestrator: name, why })
  }

  /** A module's stock refilled or emptied (``refill``, the count put in or left) or changed (``stock``: capacity, low,
   * nest, level); its agent's order through the gateway, in any state of the line. */
  function stock (agent: string, action: 'refill' | 'stock', why: string, args: Record<string, unknown> = {}) {
    return send('/line/stock', { agent, action, why, arguments: args })
  }

  /** A skill of a module's run on demand between two units' steps: the inspection's FailNext (the next vial is rejected)
   * and FailEvery (``Vials``: every so many, 0 none), no other. */
  function skill (agent: string, name: 'FailNext' | 'FailEvery', why: string, args: Record<string, unknown> = {}) {
    return send('/line/skill', { agent, skill: name, why, arguments: args })
  }

  /** One module let into the line again after it was plugged in or had a fault (``recover``: it homes its axis), taken out of
   * the line for a person, or given back. Not under the behaviour tree: there the order's recovery does it. */
  function module (agent: string, action: 'recover' | 'take out' | 'put back', why: string) {
    return send('/line/module', { agent, action, why })
  }

  /** A shuttle out of service back in service: a person cleared it (the isolator, the vial on it) and says so; the
   * table's transport agent's order, in any state of the line (it waits a few seconds for the person's hands).
   * ``toService``: to where a person takes it off the table, once it carries no unit. */
  function shuttle (id: number, why: string, toService = false) {
    return send('/line/shuttle', { shuttle: id, why, ...(toService ? { to: 'service' } : {}) })
  }

  /** A person has looked at the resource of a call that got no answer: its unit's release goes on. */
  function confirm (call: string, why: string) {
    return send('/line/confirm', { call, why })
  }

  /** A module the running order keeps goes to a person (``to``) once no unit is there; back to the order without. */
  function handOver (resource: string, why: string, to = '') {
    return send('/line/handover', { resource, to, why })
  }

  onMounted(() => {
    users++
    if (users === 1) {
      poll()
      timer = setInterval(poll, PERIOD)
    }
  })
  onUnmounted(() => {
    users--
    if (users === 0 && timer) {
      clearInterval(timer)
      timer = undefined
    }
  })

  return { view, connected, error, sending, url, command, orchestrator, stock, skill, module, shuttle, confirm, by, key, handOver }
}
