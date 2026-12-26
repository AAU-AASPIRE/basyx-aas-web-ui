// An order's deviations and their recovery (plan D66): what the order manager keeps of each, in words.
import type { Order } from './orders'
import { shortName } from './orders'

export interface Recovery {
  process?: string
  inPlace: boolean
  steps: string[]
  result: 'Planned' | 'Declined' | 'Running' | 'Succeeded' | 'Failed'
  plannedAt?: string
  approvedAt?: string
  startedAt?: string
  endedAt?: string
}
/** How it was closed, where not by a recovery of its own: by a person, with a reason, or with another deviation's recovery. */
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
  recovery?: Recovery | null
  closure?: Closure | null
}

export const deviationColor: Record<string, string> = { Open: 'error', Approved: 'info', Closed: 'success' }

export const openDeviations = (order: Order) => (order.deviations ?? []).filter(d => d.state !== 'Closed')
export const recovering = (order: Order) => (order.deviations ?? []).some(d => d.recovery?.result === 'Running')

/** What each capability of a recovery does, to the person who approves it; one not named here shows by its name. */
const WORDS: Record<string, string> = {
  Clearing: 'clear its fault', Resetting: 'reset', Starting: 'start', Stopping: 'stop', StoppingInMaintenance: 'stop',
  ToMaintenance: 'take out of production', ToProduction: 'return to production',
  OccupyingInMaintenance: 'reserve for this recovery', Occupying: 'reserve for this recovery', Releasing: 'free again',
  MoveToServicePoint: 'MOVE to the service point', RemoveUnit: 'take the unit off by hand at the service point',
  RemoveUnitInPlace: 'take the unit off by hand WHERE THE SHUTTLE STANDS', ClearFault: 'put the fault right at the machine',
}
export interface Step { resource: string, text: string, kind: 'person' | 'motion' | 'command' }
export function step (text: string): Step {
  const [resource = '', capability = ''] = text.split(': ')
  return {
    resource,
    text: WORDS[capability] ?? capability,
    kind: capability.startsWith('RemoveUnit') || capability === 'ClearFault' ? 'person' : (capability.startsWith('Move') ? 'motion' : 'command'),
  }
}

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
