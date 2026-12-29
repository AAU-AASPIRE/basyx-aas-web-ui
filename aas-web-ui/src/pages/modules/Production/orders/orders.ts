// The order manager's client side (aaspire-tools modorder, plan D56): its HTTP API behind /api/order-manager.

import type { Deviation } from './deviations'
import type { Question, Recovery } from './recovery'
import type { Changeover } from '@/composables/OrderManager'
import { call, shortName } from '@/composables/OrderManager'

export { shortName, when } from '@/composables/OrderManager'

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
  recoveries?: Recovery[]
  configuration?: string | null
  position?: number | null
  changeover?: Changeover
  controller?: Controller // none from an order manager of before them
}
/** Who runs an order (plan D96): bt-controller, or the agents. */
export type Controller = 'bt' | 'mas'
export const controllerName: Record<Controller, string> = { bt: 'BT controller', mas: 'Agents (MAS)' }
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
export interface Health { status: string, backend: string, aas_server?: string, orders: number, controllers?: Controller[] }
export interface OrderRequest { product: string, quantity: number, due?: string, priority?: number, instances?: number, sampling?: Partial<Sampling>, goal?: Partial<Goal>, configuration?: string, controller?: Controller }

export const health = () => call<Health>('GET', 'health')
export const products = () => call<Product[]>('GET', 'products')
export const orders = () => call<Order[]>('GET', 'orders')
/** A Process AAS that orders share (plan D95). `current`: the one an order on the line as it stands would run. */
export interface SharedProcess { id: string, idShort: string, product: string, line: string | null, status: string, current: boolean, orders: number[] }
export const processes = () => call<SharedProcess[]>('GET', 'processes')
/** The process an order of `product` would run; null where it would be planned. */
export const processFor = (product: string, configuration?: string) => call<{ process: string | null }>('GET', `processes/for?${new URLSearchParams({ product, ...(configuration ? { configuration } : {}) })}`)
/** The next order is planned anew; those that ran it keep it. */
export const withdraw = (process: string) => call<unknown>('POST', `processes/${encodeURIComponent(shortName(process))}/withdraw`, {})
export const units = (order: number) => call<Unit[]>('GET', `orders/${order}/units`)
export const submit = (request: OrderRequest) => call<Order>('POST', 'orders', request)
/** `continue`: the units still to be made of an interrupted order. */
export type Command = 'release' | 'hold' | 'unhold' | 'abort' | 'continue'
export const command = (order: number, name: Command) => call<Order>('POST', `orders/${order}/${name}`)

/** Bring the whole line back to where an order starts from (D88). While the order runs no more of its units begin; `stop`: those
 * that run are stopped too. */
export const recover = (order: number, stop = false) => call<Order>('POST', `orders/${order}/recovery`, { stop })
/** What a person is asked before it is planned. */
export const question = (order: number) => call<Question>('GET', `orders/${order}/recovery`)
/** Plan it from where the person says the units are; nothing moves until it is approved. `inPlace`: they are removed where they stand. */
export const planRecovery = (order: number, units: { unit: string, heldBy: string | null }[], leftOut: string[], inPlace: boolean) => call<Order>('POST', `orders/${order}/recovery/plan`, { units, leftOut, inPlace })
/** Approve the recovery planned at `plannedAt`, the one the person saw. */
export const approve = (order: number, plannedAt: string) => call<Order>('POST', `orders/${order}/recovery/approve`, { plannedAt })
export const decline = (order: number) => call<Order>('POST', `orders/${order}/recovery/decline`, {})
export const stopRecovery = (order: number) => call<Order>('POST', `orders/${order}/recovery/stop`, {})
/** What of a deviation is not in order now, in words. */
export const unresolved = (order: number, deviation: string) => call<{ unresolved: string[] }>('POST', `orders/${order}/deviation/unresolved`, { deviation })
/** Close a deviation that no longer applies, without a recovery; `unresolved` is what the person was shown. */
export const close = (order: number, deviation: string, reason: string, unresolved: string[]) => call<Order>('POST', `orders/${order}/deviation/close`, { deviation, reason, unresolved })

/** The states an order moves through (modorder's order.py), and those it has ended in. */
export const ACTIVE = new Set(['ChangingOver', 'Scheduled', 'Released', 'Running', 'Held', 'Interrupted'])
export const WORKING = new Set(['Created', 'Planning', ...ACTIVE])
export const ENDED = new Set(['Finished', 'Refused', 'Aborted'])

export const stateColor: Record<string, string> = {
  Created: 'secondary', Planning: 'info', Checked: 'primary', Queued: 'primary', ChangingOver: 'warning', Scheduled: 'info', Released: 'info', Running: 'success',
  Held: 'warning', Interrupted: 'warning', Finished: 'success', Refused: 'error', Aborted: 'error',
}
export const stateIcon: Record<string, string> = {
  Created: 'mdi-clipboard-outline', Planning: 'mdi-sitemap-outline', Checked: 'mdi-clipboard-check-outline',
  Queued: 'mdi-tray-full', ChangingOver: 'mdi-swap-horizontal', Scheduled: 'mdi-calendar-clock', Released: 'mdi-send', Running: 'mdi-play-circle', Held: 'mdi-pause-circle', Interrupted: 'mdi-alert-octagon',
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

/** How many of an order's units are still to be begun. */
export const toCome = (order: Order) => order.quantity - (order.progress.admitted ?? 0)

/** The order's units done so far, as a share of its quantity. */
export function done (order: Order): number {
  return order.quantity > 0 ? Math.min(100, 100 * ((order.progress.finished ?? 0) + (order.progress.failed ?? 0)) / order.quantity) : 0
}
