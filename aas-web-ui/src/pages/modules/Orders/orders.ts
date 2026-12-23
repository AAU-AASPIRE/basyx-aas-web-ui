// The order manager's client side (aaspire-tools modorder, plan D56): its HTTP API behind /api/order-manager.

import type { Deviation } from './deviations'

export interface Sampling { kind: 'All' | 'Every' | 'Rate', every: number, offset: number, rate: number, method: 'Systematic' | 'Random', seed: number }
export interface HistoryEntry { state: string, at: string, note?: string }
export interface Unit { index: number, line: number, sampled: boolean, status?: string, task?: string, unit?: string }
/** When the order is done and fulfilled (plan 4.16 gap 6). */
export interface Goal { target: 'AllUnitsEnded' | 'GoodUnits', max_reject_rate?: number | null, objective?: 'Makespan' | 'Tardiness' | null }
export interface Order {
  number: number
  id: string
  idShort: string
  product: string
  quantity: number
  line?: string
  process?: string
  revision?: string
  due?: string
  priority: number
  instances: number
  sampling: Sampling
  goal: Goal
  sampled: number
  state: string
  reasons: string[]
  warnings: string[]
  progress: { admitted?: number, running?: number, finished?: number, failed?: number, delivered?: number, rejected?: number }
  history: HistoryEntry[]
  tasks: Unit[]
  outcome?: 'Fulfilled' | 'NotFulfilled' | null
  late?: boolean | null
  deviations?: Deviation[]
}
export interface Product { id: string, idShort: string, name: string }

/** Whether the order ran, so that the executor traced it (its Order AAS declares where: Variables/Log). */
export function ran (order: Order): boolean {
  return order.history.some(h => h.state === 'Running')
}

/** The Execution trace's smallest time range holding the order's run, from its first Running. */
export function traceRange (order: Order, now = Date.now()): '-1h' | '-1d' | '-7d' | '-30d' {
  const started = order.history.find(h => h.state === 'Running')
  const age = started ? now - Date.parse(started.at) : 0
  const hour = 3_600_000
  if (age < hour) {
    return '-1h'
  }
  if (age < 24 * hour) {
    return '-1d'
  }
  return age < 7 * 24 * hour ? '-7d' : '-30d'
}
export interface Health { status: string, backend: string, aas_server?: string, orders: number }
export interface OrderRequest { product: string, quantity: number, due?: string, priority?: number, instances?: number, sampling?: Partial<Sampling>, goal?: Partial<Goal> }

const base = `${import.meta.env.BASE_URL}api/order-manager`

async function call<T> (method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${base}/${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const answer = await response.json().catch(() => ({}))
  if (!response.ok) {
    const reasons: string[] = answer.reasons ?? []
    throw new Error(reasons.length > 0 ? reasons.join('; ') : (answer.error ?? `The order manager answered ${response.status}`))
  }
  return answer as T
}

export const health = () => call<Health>('GET', 'health')
export const products = () => call<Product[]>('GET', 'products')
export const orders = () => call<Order[]>('GET', 'orders')
export const units = (order: number) => call<Unit[]>('GET', `orders/${order}/units`)
export const submit = (request: OrderRequest) => call<Order>('POST', 'orders', request)
export const command = (order: number, name: 'release' | 'hold' | 'unhold' | 'abort') => call<Order>('POST', `orders/${order}/${name}`)

/** Plan a deviation's recovery (D66 (5)); nothing moves until it is approved. `inPlace`: the unit removed where its carrier stands. */
export const recover = (order: number, deviation: string, inPlace = false) => call<Order>('POST', `orders/${order}/recovery`, { deviation, inPlace })
/** Approve the recovery planned at `plannedAt`, the one the person saw. */
export const approve = (order: number, deviation: string, plannedAt: string) => call<Order>('POST', `orders/${order}/recovery/approve`, { deviation, plannedAt })
/** What of a deviation is not in order now, in words. */
export const unresolved = (order: number, deviation: string) => call<{ unresolved: string[] }>('POST', `orders/${order}/recovery/unresolved`, { deviation })
/** Close a deviation that no longer applies, without a recovery; `unresolved` is what the person was shown. */
export const close = (order: number, deviation: string, reason: string, unresolved: string[]) => call<Order>('POST', `orders/${order}/recovery/close`, { deviation, reason, unresolved })
export const decline = (order: number, deviation: string) => call<Order>('POST', `orders/${order}/recovery/decline`, { deviation })

/** The states an order moves through (modorder's order.py), and those it has ended in. */
export const ACTIVE = new Set(['Scheduled', 'Released', 'Running', 'Held'])
export const WORKING = new Set(['Created', 'Planning', ...ACTIVE])
export const ENDED = new Set(['Finished', 'Refused', 'Aborted'])

export const stateColor: Record<string, string> = {
  Created: 'secondary', Planning: 'info', Checked: 'primary', Scheduled: 'info', Released: 'info', Running: 'success',
  Held: 'warning', Finished: 'success', Refused: 'error', Aborted: 'error',
}
export const stateIcon: Record<string, string> = {
  Created: 'mdi-clipboard-outline', Planning: 'mdi-sitemap-outline', Checked: 'mdi-clipboard-check-outline',
  Scheduled: 'mdi-calendar-clock', Released: 'mdi-send', Running: 'mdi-play-circle', Held: 'mdi-pause-circle',
  Finished: 'mdi-check-circle', Refused: 'mdi-close-circle', Aborted: 'mdi-stop-circle',
}

/** A unit's status in the control recipe: released, running, and how it ended (from the state store, plan 4.16 gap 8). */
export const unitColor: Record<string, string> = {
  Scheduled: 'secondary', Released: 'info', Running: 'primary', Delivered: 'success', Finished: 'success',
  Rejected: 'warning', Failed: 'error', Aborted: 'error',
}

/** The order's goal, in words. */
export function goalText (g: Goal | undefined): string {
  if (!g) {
    return 'every unit ended'
  }
  const parts = [g.target === 'GoodUnits' ? 'as many delivered as ordered' : 'every unit ended']
  if (g.max_reject_rate !== null && g.max_reject_rate !== undefined) {
    parts.push(`at most ${Math.round(g.max_reject_rate * 100)} % rejected`)
  }
  if (g.objective) {
    parts.push(`scheduled for ${g.objective === 'Tardiness' ? 'the due date' : 'the shortest run'}`)
  }
  return parts.join(', ')
}

/** What the order's sampling picks, in words. */
export function samplingText (s: Sampling | undefined): string {
  if (!s || s.kind === 'All') {
    return 'every unit'
  }
  if (s.kind === 'Every') {
    return s.offset ? `every ${s.every}. from unit ${s.offset}` : `every ${s.every}.`
  }
  return `${Math.round(s.rate * 100)} % (${s.method === 'Random' ? `random, seed ${s.seed}` : 'evenly spread'})`
}

/** The order's units done so far, as a share of its quantity. */
export function done (order: Order): number {
  return order.quantity > 0 ? Math.min(100, 100 * ((order.progress.finished ?? 0) + (order.progress.failed ?? 0)) / order.quantity) : 0
}

/** The last segment of an IRI. */
export function shortName (iri: string | undefined): string {
  if (!iri) {
    return ''
  }
  const tail = iri.replace(/[/#]+$/, '')
  return tail.slice(Math.max(tail.lastIndexOf('/'), tail.lastIndexOf('#')) + 1)
}

export function when (at: string | undefined): string {
  return at ? new Date(at).toLocaleString() : '–'
}
