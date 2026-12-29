// The line brought back after something failed (plan D88): what the order manager keeps of it, in words.
import type { Order } from './orders'
import { shortName } from './orders'

/** One task of it: a unit taken off the line, or (none) everything else. */
export interface Part { process?: string | null, unit?: string | null, steps: string[], result: 'Planned' | 'Running' | 'Succeeded' | 'Failed' | 'NotNeeded' }
export interface Recovery {
  id: string
  requestedAt: string
  units: { unit: string, task?: string | null, heldBy?: string | null }[]
  leftOut: string[]
  inPlace: boolean
  parts: Part[]
  result: 'Waiting' | 'Asked' | 'Planning' | 'Planned' | 'Impossible' | 'Running' | 'Succeeded' | 'Failed' | 'Declined'
  reasons: string[]
  plannedAt?: string
  approvedAt?: string
  startedAt?: string
  endedAt?: string
}
/** What a person is asked before it is planned: where each unit is, where it can be, and what is not as an order finds it. */
export interface Question {
  units: { unit: string, task: string | null, heldBy: string | null, onLine: boolean }[]
  places: string[]
  wrong: { resource: string, text: string }[]
}

export const lastRecovery = (order: Order): Recovery | undefined => order.recoveries?.at(-1)
/** It is being planned, or it runs: nothing else begins meanwhile. */
export const recovering = (order: Order) => ['Planning', 'Running'].includes(lastRecovery(order)?.result ?? '')

/** What each capability of a recovery does, to the person who approves it, `{}` being what it is done to; one not named here
 * shows by its name. */
const WORDS: Record<string, string> = {
  Clearing: 'clear its fault', Resetting: 'reset', Starting: 'start', Stopping: 'stop', StoppingInMaintenance: 'stop',
  ToMaintenance: 'take out of production', ToProduction: 'return to production',
  OccupyingInMaintenance: 'reserve for this recovery', Occupying: 'reserve for this recovery', Releasing: 'free again', Dismissing: 'no longer needed where it is',
  MoveToServicePoint: 'MOVE to the service point', RemoveUnit: 'take the unit off {} by hand at the service point',
  RemoveUnitInPlace: 'take the unit off {} by hand WHERE IT STANDS', RemoveUnitFromModule: 'take the unit out of {} by hand',
  ClearFault: 'put the fault right at {}', StopModule: 'stop {} at the machine', StartModule: 'put {} right at the machine and start it',
}
const BY_HAND = new Set(['RemoveUnit', 'RemoveUnitInPlace', 'RemoveUnitFromModule', 'ClearFault', 'StopModule', 'StartModule', 'InspectUnit'])
export interface Step { resource: string, text: string, kind: 'person' | 'motion' | 'command' }
/** A step as the order manager writes it: who, what and, for a person, to what. */
export function step (text: string): Step {
  const [resource = '', did = ''] = text.split(': ')
  const [capability = '', ...to] = did.split(' ')
  return {
    resource,
    text: (WORDS[capability] ?? `${capability} {}`).replace('{}', to.join(', ')).replaceAll(/ {2,}/g, ' ').trim(),
    kind: BY_HAND.has(capability) ? 'person' : (capability.startsWith('Move') ? 'motion' : 'command'),
  }
}

/** A unit by the start of its id. */
export const unitText = (unit: string) => `unit ${unit.replace('urn:uuid:', '').slice(0, 8)}`

export function partText (part: Part, recovery: Recovery): string {
  if (!part.unit) {
    return part.process ? 'The rest of the line' : 'Let go what is still held'
  }
  const on = recovery.units.find(u => u.unit === part.unit)?.heldBy
  return `Take ${unitText(part.unit)} off the line${on ? `, from ${shortName(on)}` : ''}`
}
export const PART: Record<Part['result'], { icon: string, color: string }> = {
  Planned: { icon: 'mdi-circle-outline', color: 'secondary' }, Running: { icon: 'mdi-play-circle', color: 'primary' }, Succeeded: { icon: 'mdi-check-circle', color: 'success' },
  Failed: { icon: 'mdi-alert-circle', color: 'error' }, NotNeeded: { icon: 'mdi-check-circle-outline', color: 'success' },
}
