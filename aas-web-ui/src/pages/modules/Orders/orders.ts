// The order manager's client side (aaspire-tools modorder, plan D56): its HTTP API behind /api/order-manager.

export interface Sampling { kind: 'All' | 'Every' | 'Rate', every: number, offset: number, rate: number, method: 'Systematic' | 'Random', seed: number }
export interface HistoryEntry { state: string, at: string, note?: string }
export interface Unit { index: number, line: number, sampled: boolean, status?: string, task?: string, unit?: string }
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
  sampled: number
  state: string
  reasons: string[]
  warnings: string[]
  progress: { admitted?: number, running?: number, finished?: number, failed?: number }
  history: HistoryEntry[]
  tasks: Unit[]
}
export interface Product { id: string, idShort: string, name: string }
export interface Health { status: string, backend: string, aas_server?: string, orders: number }
export interface OrderRequest { product: string, quantity: number, due?: string, priority?: number, instances?: number, sampling?: Partial<Sampling> }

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
