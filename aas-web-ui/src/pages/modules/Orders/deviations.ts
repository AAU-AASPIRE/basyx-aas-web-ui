// An order's deviations (plan D66): what the order manager keeps of each, in words.
import type { Order } from './orders'
import { shortName } from './orders'

/** Of one put right by itself, before the line was brought back as a whole (D88). */
export interface OwnRecovery { result: string, approvedAt?: string, endedAt?: string }
/** How it was closed: with a recovery (its id), or by a person, with a reason. */
export interface Closure { at: string, reason?: string, stillOpen?: string[], closedWith?: string }
export interface Deviation {
  id: string
  state: 'Open' | 'Approved' | 'Closed'
  raisedAt: string
  task: string
  unit?: string
  concerns: string[]
  resource?: string
  node?: string
  capability?: string
  callStatus?: string
  error?: string
  message?: string
  recovery?: OwnRecovery | null
  closure?: Closure | null
}

export const deviationColor: Record<string, string> = { Open: 'error', Approved: 'info', Closed: 'success' }

export const openDeviations = (order: Order) => (order.deviations ?? []).filter(d => d.state !== 'Closed')

/** What failed, in one line: the step and where. A unit that a stop or an abort of the run halted did not fail. */
export function causeText (d: Deviation): string {
  const what = d.capability ? shortName(d.capability) : d.node?.replace(/^\d+ /, '')
  const where = d.resource ? ` on ${shortName(d.resource)}` : ''
  if (d.callStatus === 'Cancelled') {
    return what ? `Halted with the run, during ${what}${where}` : 'Halted with the run'
  }
  return what ? `${what}${where} failed` : `A task failed${where}`
}

/** What was said of it: the device's error, else the call's message or status. */
export const reasonText = (d: Deviation) => [d.error, d.message, d.callStatus].find(Boolean) ?? ''

/** How a closed one was closed, `at` being the time as shown. */
export function closureText (d: Deviation, order: Order, at: (time?: string) => string): string {
  if (d.closure?.closedWith) {
    const [by, number] = d.closure.closedWith.split('/recoveries/')
    if (number) {
      return `Closed ${at(d.closure.at)}, once the line was brought back${by === order.id ? '' : ` for ${shortName(by)}`}`
    }
    const other = (order.deviations ?? []).find(o => o.id === d.closure!.closedWith)
    return `Closed ${at(d.closure.at)} with the recovery of: ${other ? `${causeText(other)}, ${at(other.raisedAt)}` : shortName(d.closure.closedWith)}`
  }
  if (d.closure) {
    return `Closed without a recovery ${at(d.closure.at)}: ${d.closure.reason ?? ''}`
  }
  return d.recovery ? `Recovery approved ${at(d.recovery.approvedAt)}, closed ${at(d.recovery.endedAt)}` : ''
}

/** What it leaves in question, the resources by name and the unit by the start of its id. */
export function concernsText (d: Deviation): string {
  return d.concerns.map(c => c.startsWith('urn:uuid:') ? `unit ${c.slice(9, 17)}` : shortName(c)).join(', ')
}
