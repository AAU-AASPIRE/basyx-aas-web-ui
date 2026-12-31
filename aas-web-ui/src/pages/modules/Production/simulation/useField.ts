import type { LineModule } from './engine/config'
import type { Ref } from 'vue'
import { KINDS } from './engine/config'

/** The line's real modules, as the simulation's service follows them (aaspire-mas, ``field.py``): their states and sensor values as they
 * change. Nothing goes the other way. */

export interface Real {
  aas: string
  name: string
  kind: string
  connected: boolean
  why: string
  /** PackML, a number (0: out of reach). */
  state: number
  /** The skill of its capability that runs now. */
  doing: string | null
  /** How long that took the last times it was seen, s. */
  took: { mean: number, spread: number, n: number } | null
  sensors: Record<string, number | boolean>
  /** Where its axis was, mm, and when by its controller's clock (s since 1970). */
  axis?: { at: number, mm: number } | null
  /** Its step that runs now: since when, s since 1970 by the service's clock, as the next two. */
  began?: number | null
  /** Its last steps: from, to, whether it succeeded. Told at first and after each. */
  steps?: [from: number, to: number, done: boolean][]
  /** Followed since then: before it steps can be missing. */
  since?: number
}

export const EXECUTE = 6
/** PackML's (ISA-TR88.00.02). */
export const STATE_NAMES: Record<number, string> = {
  0: 'Out of reach', 1: 'Clearing', 2: 'Stopped', 3: 'Starting', 4: 'Idle', 5: 'Suspended', 6: 'Execute', 7: 'Stopping', 8: 'Aborting', 9: 'Aborted',
  10: 'Holding', 11: 'Held', 12: 'Unholding', 13: 'Suspending', 14: 'Unsuspending', 15: 'Resetting', 16: 'Completing', 17: 'Completed',
}
export const stateName = ({ connected, state }: Pick<Real, 'connected' | 'state'>): string => connected ? STATE_NAMES[state] ?? `State ${state}` : 'Out of reach'

/** The values worth a look, in words. */
const SENSORS: [path: string, name: string, unit: string][] = [
  ['LinearAxis/ActualPosition', 'axis', 'mm'],
  ['Scale/Weight', 'scale', 'g'],
]
export function readings ({ sensors }: Pick<Real, 'sensors'>): string {
  return SENSORS.flatMap(([path, name, unit]) => typeof sensors[path] === 'number' ? [`${name} ${(sensors[path]).toFixed(1)} ${unit}`] : []).join(', ')
}

/** What is known of a real module, in a line. */
export function about (real?: Real): string {
  if (!real) {
    return 'nothing told of it yet'
  }
  if (!real.connected) {
    return 'out of reach'
  }
  const took = real.took ? `${real.took.mean.toFixed(1)} s a vial (${real.took.n} seen)` : ''
  return [stateName(real), real.doing && `${real.doing} runs`, readings(real), took].filter(Boolean).join(', ')
}

/** The real modules that one of the line could be: of its kind, and no other of the line's already. */
export function candidates (module: LineModule, modules: LineModule[], reals: Real[]): Real[] {
  return reals.filter(real => real.kind === module.kind && modules.every(other => other === module || !other.source || other.aas !== real.aas))
}
/** Every module of the line follows its real one, as far as one answers: the one it is known to be, or where that is not known the next of
 * its kind. The others are simulated only, such as those that are not built yet. */
export function followAll (modules: LineModule[], reals: Real[]): LineModule[] {
  const left = reals.filter(real => real.connected && real.kind in KINDS)
  const take = (find: (real: Real) => boolean) => {
    const i = left.findIndex(real => find(real))
    return i === -1 ? undefined : left.splice(i, 1)[0]
  }
  const known = modules.map(module => module.aas ? take(real => real.aas === module.aas && real.kind === module.kind) : undefined)
  return modules.map((module, i) => {
    const real = known[i] ?? (reals.some(({ aas }) => aas === module.aas) ? undefined : take(real => real.kind === module.kind))
    const { source: _, ...plain } = module
    return real ? { ...plain, aas: real.aas, source: 'shadow' } : plain
  })
}

const AGAIN = 5000

/** Follows them while ``wanted``, on the service at ``url``; or as they are told of to all (``heard``, with the teller's clock less this
 * page's), which needs no connection of this page's own. */
export function createField (url: () => string, wanted: () => boolean, heard?: { modules: Readonly<Ref<Real[] | undefined>>, ahead: Readonly<Ref<number>> }) {
  const followed = shallowRef<Real[]>([])
  const complaint = ref('')
  const late = ref(0)
  const reals = computed(() => heard?.modules.value ?? followed.value)
  const trouble = computed(() => heard?.modules.value ? '' : complaint.value)
  /** The service's clock less this page's, s. */
  const ahead = computed(() => heard?.modules.value ? heard.ahead.value : late.value)
  let socket: WebSocket | undefined
  let again: ReturnType<typeof setTimeout> | undefined

  function open () {
    clearTimeout(again)
    const mine = socket = new WebSocket(`${url().replace(/^http/, 'ws')}/simulate/shadow`)
    mine.addEventListener('message', ({ data }) => {
      if (mine !== socket) {
        return
      }
      const { modules, error, now } = JSON.parse(data) as { modules?: Real[], error?: string, now?: number }
      if (now) {
        late.value = now - Date.now() / 1000
      }
      complaint.value = error ?? ''
      if (modules) {
        const fresh = new Map(modules.map(real => [real.aas, real]))
        followed.value = [...followed.value.map(real => ({ ...real, ...fresh.get(real.aas) })), ...modules.filter(({ aas }) => followed.value.every(real => real.aas !== aas))]
      }
    })
    mine.addEventListener('close', () => {
      if (mine === socket) {
        followed.value = []
        complaint.value ||= `the simulation service (${url()}) does not tell of the real modules`
        again = setTimeout(open, AGAIN)
      }
    })
  }
  function close () {
    clearTimeout(again)
    const old = socket
    socket = undefined
    old?.close()
    followed.value = []
    complaint.value = ''
  }
  watch(() => wanted() && !heard?.modules.value, on => on ? open() : close(), { immediate: true })
  onScopeDispose(close)
  return { reals, trouble, ahead, of: (aas?: string) => reals.value.find(real => real.aas === aas) }
}
