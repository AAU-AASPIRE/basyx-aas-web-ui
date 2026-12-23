// The operator's side of the work list (server/worklist, plan D63): what they are asked to do, and their answers.
import type { Call, Operator, Reply } from '../../../../server/worklist/worklist'

export { type Call, type Operator, type Reply, SKILLS } from '../../../../server/worklist/worklist'

const base = `${import.meta.env.BASE_URL}api/worklist`

async function request<T> (path = '', body?: unknown): Promise<T> {
  const response = await fetch(base + path, body === undefined
    ? undefined
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const answer = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(answer.error ?? `The work list answered ${response.status}`)
  }
  return answer as T
}

export const read = () => request<{ operators: Operator[], calls: Call[] }>()
export const answer = (call: Call, reply: Reply) => request(`/calls/${call.id}/answer`, reply)
export const setAvailable = (operator: string, available: boolean) => request<Operator>(`/operators/${encodeURIComponent(operator)}/available`, { available })
export const leave = (operator: string) => request<Operator>(`/operators/${encodeURIComponent(operator)}/leave`, {})

/** The last part of an IRI, as a person reads it: an AAS's name, a unit's or a task's first eight digits. */
export function shortName (iri: string): string {
  const last = iri.split(/[/#:]/).findLast(Boolean) ?? iri
  return /^[\da-f]{8}-[\da-f-]{27}$/i.test(last) ? last.slice(0, 8) : last
}

/** What the person is asked, from the capability and what it is bound to. */
export function instruction (call: Call): { title: string, text: string, icon: string } {
  const of = (name: string) => shortName(call.parameters[name] ?? '')
  switch (call.skill) {
    case 'Occupy': {
      return { title: 'New task', text: 'Accept it to be given its steps.', icon: 'mdi-account-clock-outline' }
    }
    case 'RemoveUnit': {
      return { title: `Remove unit ${of('Unit')} from ${of('Carrier')}`, text: `Take the unit off ${of('Carrier')} by hand and put it with the rejected ones. Confirm once ${of('Carrier')} is empty.`, icon: 'mdi-tray-arrow-up' }
    }
    case 'ClearFault': {
      return { title: `Clear the fault on ${of('Resource')}`, text: `Put right what stopped ${of('Resource')}, and clear it at the machine. Confirm once it shows Stopped.`, icon: 'mdi-wrench-outline' }
    }
    case 'InspectUnit': {
      return { title: `Inspect unit ${of('Unit')}`, text: 'Look at the unit and its closure, and say what you find.', icon: 'mdi-magnify' }
    }
    default: {
      return { title: call.skill, text: '', icon: 'mdi-hand-back-right-outline' }
    }
  }
}
