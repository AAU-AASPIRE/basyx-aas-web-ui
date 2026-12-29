// The execution trace's client side: the analysis endpoint's answers (server/trace/analysis.ts) and the labels and
// colour roles the views share.

export interface TaskRow { task: string, start: number, end?: number, duration?: number, status: string, process?: string, batch?: string, kind?: string, run?: string, controller?: string }

const base = `${import.meta.env.BASE_URL}api/trace`

export async function traceGet<T> (route: string, params: Record<string, string | undefined>): Promise<T> {
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])))
  const response = await fetch(`${base}/${route}?${query}`)
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(body.error ?? `The trace answered ${response.status}`)
  }
  return body as T
}

/** The last segment of an IRI. */
export function shortName (iri: string | undefined): string {
  if (!iri) {
    return ''
  }
  const tail = iri.replace(/[/#]+$/, '')
  const cut = Math.max(tail.lastIndexOf('#'), tail.lastIndexOf('/'), tail.startsWith('urn:') ? tail.lastIndexOf(':') : -1)
  return cut >= 0 ? tail.slice(cut + 1) : tail
}

export function seconds (value: number | undefined, digits = 1): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '–'
  }
  return value >= 120 ? `${Math.floor(value / 60)} min ${Math.round(value % 60)} s` : `${value.toFixed(digits)} s`
}

/** Phases grouped by what the time was spent on; each group one colour role (see the module's style). */
export type PhaseGroup = 'device' | 'waiting' | 'observing' | 'controller'
export const phaseGroups: { group: PhaseGroup, label: string, phases: string[] }[] = [
  { group: 'device', label: 'Device (invoke)', phases: ['invoke'] },
  { group: 'waiting', label: 'Waiting for a condition', phases: ['cond-wait', 'ready-wait'] },
  { group: 'observing', label: 'Awaiting an observed effect', phases: ['await'] },
  { group: 'controller', label: 'Controller (checks, effects, between steps)', phases: [] },
]
export function groupOf (phase: string | undefined): PhaseGroup {
  return phaseGroups.find(group => group.phases.includes(phase ?? ''))?.group ?? 'controller'
}

export const statusColor: Record<string, string> = { succeeded: 'success', failed: 'error', halted: 'warning', running: 'info', skipped: 'grey' }
export const statusIcon: Record<string, string> = { succeeded: 'mdi-check-circle', failed: 'mdi-alert-octagon', halted: 'mdi-pause-octagon', running: 'mdi-progress-clock', skipped: 'mdi-debug-step-over' }

export { type BatchView, type Cause, type Check, type NodeView, type Planned, type Span, type TaskView } from '../../../../../server/trace/analysis'
