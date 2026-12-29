// The operator's side of the work list (server/worklist, plan D63): what they are asked to do, and their answers.
import type { Call, Operator, Reply, Values } from '../../../../../server/worklist/worklist'
import * as line from '@/composables/OrderManager'

export { type Call, type Operator, type Reply, SKILLS, type Values } from '../../../../../server/worklist/worklist'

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

/** Enter with the order manager what a step has changed on the line (plan D85), before the step counts as done: the task goes on once
 * the line's data show it. A step it does not take, a lot that is not released, stays open. `emptied`: the
 * module was, before it was loaded. */
export async function enter (call: Call, values: Values = {}, emptied = false): Promise<void> {
  const { Module = '', Place = '', Material } = call.parameters
  switch (call.skill) {
    case 'MountModule': {
      await line.place(Module, Place.split('.').at(-1)!, call.operator)

      break
    }
    case 'DismountModule': {
      await line.place(Module, 'Storage', call.operator)

      break
    }
    case 'EmptyNest':
    case 'RemoveMaterial': {
      await line.empty(Module, call.operator)

      break
    }
    case 'Replenish': {
      await line.load(Module, String(values.Lot), Number(values.Loaded), call.operator, Material, emptied)

      break
    }
  // No default
  }
}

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
      return { title: `Remove unit ${of('Unit')} from ${of('Carrier')}`, text: `Take the unit out by hand and put it with the rejected ones. Confirm once nothing is left on or in ${of('Carrier')}.`, icon: 'mdi-tray-arrow-up' }
    }
    case 'ClearFault': {
      return { title: `Clear the fault on ${of('Resource')}`, text: `Put right what stopped ${of('Resource')}, and clear it at the machine. Confirm once it shows Stopped.`, icon: 'mdi-wrench-outline' }
    }
    case 'StopModule': {
      return { title: `Stop ${of('Module')}`, text: `Stop ${of('Module')} at the machine, so that somebody can reach in. Confirm once it shows Stopped.`, icon: 'mdi-stop-circle-outline' }
    }
    case 'StartModule': {
      return { title: `Start ${of('Module')} again`, text: `Put right what stopped ${of('Module')}, then clear, reset and start it at the machine, in Production. Confirm once it runs.`, icon: 'mdi-play-circle-outline' }
    }
    case 'InspectUnit': {
      return { title: `Inspect unit ${of('Unit')}`, text: 'Look at the unit and its closure, and say what you find.', icon: 'mdi-magnify' }
    }
    case 'MountModule': {
      const place = line.placeText(call.parameters.Place)
      return { title: `Put ${of('Module')} at ${place}`, text: `Fetch ${of('Module')} from the storage, put it at ${place}, plug it in and start it. Confirm once it stands there.`, icon: 'mdi-arrow-down-bold-box-outline' }
    }
    case 'DismountModule': {
      return { title: `Take ${of('Module')} off the line`, text: `Stop ${of('Module')}, unplug it and bring it to the storage. Confirm once its place is empty.`, icon: 'mdi-arrow-up-bold-box-outline' }
    }
    case 'Replenish': {
      const amount = Number(call.parameters.Amount)
      return { title: `Load ${of('Module')} with ${of('Material')}`, text: `Fill up until at least ${Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 'enough'} are in it. Then say from which lot, and how much is in it now.`, icon: 'mdi-tray-arrow-down' }
    }
    case 'RemoveMaterial': {
      return { title: `Empty ${of('Module')}`, text: `Take out all that is left in ${of('Module')}. Confirm once it is empty.`, icon: 'mdi-tray-arrow-up' }
    }
    case 'EmptyNest': {
      return { title: `Empty the nest of ${of('Module')}`, text: `Take out all that was delivered into the nest of ${of('Module')}, or put an empty nest in. Confirm once every place of it is free.`, icon: 'mdi-tray-arrow-up' }
    }
    default: {
      return { title: call.skill, text: '', icon: 'mdi-hand-back-right-outline' }
    }
  }
}
