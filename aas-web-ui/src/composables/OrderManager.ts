// The order manager (aaspire-tools modorder), as more than one module asks it: how to call it, and the line between two orders
// (plan D85), the queue and its changeovers, the modules with where they are and what they hold, the configurations.

const base = `${import.meta.env.BASE_URL}api/order-manager`

export async function call<T> (method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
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

/** `material`: null of a nest that units are put into, whose `amount` is the places to be free. */
export interface Hold { module: string, material: string | null, amount: number, unit: string }
/** What makes the line ready for an order. ``forecast``: planned from what the orders before it are expected to leave. */
export interface Changeover {
  configuration?: string
  process?: string
  steps?: string[]
  holds?: Hold[]
  forecast?: boolean
  plannedAt?: string
  approvedAt?: string
  startedAt?: string
  endedAt?: string
  result?: 'NotNeeded' | 'Planned' | 'Impossible' | 'Approved' | 'Running' | 'Succeeded' | 'Failed'
  reasons?: string[]
}
export interface Held { material: string | null, lot: string | null, amount: number }
/** How the line is, or is expected to be: each module's place and what it holds. */
export interface Line { places: Record<string, string>, holds: Record<string, Held> }
export interface QueuedOrder { number: number, id: string, idShort: string, product: string, quantity: number, position: number, configuration: string | null, changeover: Changeover, start: Line | null, end: Line | null, layout: Record<string, string> | null }
/** ``said``: why it stopped; ``waits``: what a person is asked; ``looking``: what comes is being worked out. */
export interface Queue { running: boolean, said: string, waits: string | null, looking: boolean, turn: number | null, now: Line | null, orders: QueuedOrder[] }

export interface LineModule {
  id: string
  idShort: string
  name: string
  place: string | null
  movable: boolean
  /** Of one that uses a material up: what it is loaded with and how much is left. */
  material?: string | null
  lot?: string | null
  left?: number | null
  unit?: string
  capacity?: number | null
  /** What it is loaded with stands in a nest it takes in turn: refilled only with a full one. */
  nest?: boolean
  /** Of one that puts units into a nest: how many places that has, and how many are taken. */
  places?: number
  taken?: number | null
  loadedAt?: string | null
  loadedBy?: string | null
}
export interface Lot { id: string, idShort: string, name: string, material: string, expires: string | null, unfit: string | null }
export interface Modules { line: string, modules: LineModule[], lots: Lot[], places: { name: string, iri: string, storage: boolean }[] }
export interface Configuration { id: string, idShort: string, name: string, line: string, createdAt: string | null, note: string | null, modules: Record<string, string>, problems: string[] }

export const queue = () => call<Queue>('GET', 'queue')
export const startQueue = () => call<Queue>('POST', 'queue/start', {})
export const stopQueue = () => call<Queue>('POST', 'queue/stop', {})
/** Into the queue, last or at a place (1: the next). */
export const enqueue = (order: number, position?: number) => call<unknown>('POST', `orders/${order}/queue`, position ? { position } : {})
export const unqueue = (order: number) => call<unknown>('POST', `orders/${order}/unqueue`, {})
/** Approve the changeover planned at `plannedAt`, the one the person saw; it runs when the order's turn comes. */
export const approveChangeover = (order: number, plannedAt: string) => call<unknown>('POST', `orders/${order}/changeover/approve`, { plannedAt })

const of = (module: string) => `modules/${encodeURIComponent(shortName(module))}`
export const modules = () => call<Modules>('GET', 'modules')
/** A lot put into a module, which holds `amount` of it now; `material`: the part that was asked for. */
/** `emptied`: what was left in it was taken out before. */
export const load = (module: string, lot: string, amount: number, by: string, material?: string, emptied = false) => call<unknown>('POST', `${of(module)}/load`, { lot, amount, by, ...(material ? { material } : {}), ...(emptied ? { emptied } : {}) })
export const empty = (module: string, by: string) => call<unknown>('POST', `${of(module)}/empty`, { by })
export const count = (module: string, amount: number) => call<unknown>('POST', `${of(module)}/count`, { amount })
export const place = (module: string, to: string, by: string) => call<unknown>('POST', `${of(module)}/place`, { place: to, by })

export const configurations = () => call<Configuration[]>('GET', 'configurations')
export const configure = (name: string, at: Record<string, string>, note = '') => call<Configuration>('POST', 'configurations', { name, modules: at, note })

/** A place as a person reads it: N1, the storage. */
export function placeText (place: string | null | undefined): string {
  if (!place) {
    return 'nowhere known'
  }
  const name = place.split('.').at(-1)!.replace('Place_', '')
  return name === 'Storage' ? 'in storage' : name
}
export function amountText (amount: number | null | undefined, unit = ''): string {
  if (amount === null || amount === undefined) {
    return 'not known'
  }
  return `${Math.round(amount * 100) / 100} ${unit}${['piece', 'place'].includes(unit) && amount !== 1 ? 's' : ''}${unit === 'place' ? ' free' : ''}`.trim()
}
/** What a changeover has come to, for a chip. */
export const RESULTS: Record<NonNullable<Changeover['result']>, { text: string, color: string }> = {
  NotNeeded: { text: 'Nothing to change', color: 'success' }, Planned: { text: 'To be approved', color: 'warning' }, Approved: { text: 'Approved', color: 'success' },
  Impossible: { text: 'Not possible', color: 'error' }, Running: { text: 'Under way', color: 'info' }, Succeeded: { text: 'Done', color: 'success' }, Failed: { text: 'Not finished', color: 'error' },
}
