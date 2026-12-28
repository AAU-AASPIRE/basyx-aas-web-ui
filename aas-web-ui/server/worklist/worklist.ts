// The operators' work list (plan D63, D66 (3)): a device whose skills people carry out. A call to an operator's skill is
// held until the person has answered it, as a machine's call is until its run has ended; so nothing is stored: a call
// is on the list as long as the DMP waits for it (15 min at most), and a restart ends both. The DMP does not notice when
// the executor behind it is gone, so a task can end while its call still waits: Release withdraws its calls, and a
// person can leave a task nobody releases.

/** What an operator's skill is asked with: the task's IRI (D50) and the skill's parameters, IRIs of what it is about and amounts. */
export interface Call { id: string, operator: string, skill: string, session: string, parameters: Record<string, string>, since: string }
export interface Operator { id: string, occupiedBy: string, available: boolean }
export type Values = Record<string, string | number>
export interface Answer extends Values { State: 'SUCCESS' | 'FAILURE' }
export interface Reply { done: boolean, values?: Values }

/** What is said of a skill that was carried out: one of these, a text, or an amount. */
type Said = string[] | 'text' | 'amount'
/** The skills a person carries out (aas-model's operator.py): the parameters each needs, and what is said once it is done. */
export const SKILLS: Record<string, { parameters: string[], results?: Record<string, Said> }> = {
  Occupy: { parameters: [] },
  RemoveUnit: { parameters: ['Unit', 'Carrier'] },
  ClearFault: { parameters: ['Resource'] },
  StopModule: { parameters: ['Module'] },
  StartModule: { parameters: ['Module'] },
  InspectUnit: { parameters: ['Unit'], results: { Result: ['Intact', 'Damaged'] } },
  // A changeover's (plan D85): what the line is made ready with between two orders.
  MountModule: { parameters: ['Module', 'Place'] },
  DismountModule: { parameters: ['Module'] },
  Replenish: { parameters: ['Module', 'Material', 'Amount'], results: { Lot: 'text', Loaded: 'amount' } },
  RemoveMaterial: { parameters: ['Module'] },
  EmptyNest: { parameters: ['Module'] },
}
const NAME = /^[\w-]{1,64}$/

export function fail (message: string, status = 400): never {
  throw Object.assign(new Error(message), { status })
}

function text (value: unknown, name: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  if (typeof value !== 'string' || value === '' || value.length > 1000) {
    fail(`${name} is missing or no text`)
  }
  return value
}

/** What a person said of a skill, each value as its skill has it. */
function saidOf (results: Record<string, Said>, values: Values = {}): Values {
  return Object.fromEntries(Object.entries(results).map(([name, said]) => {
    const value = values[name]
    if (said === 'amount') {
      return [name, typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fail(`${name}: say how much`)]
    }
    if (said === 'text') {
      return [name, typeof value === 'string' && value !== '' && value.length <= 1000 ? value : fail(`Say which: ${name}`)]
    }
    return [name, typeof value === 'string' && said.includes(value) ? value : fail(`Say which: ${said.join(' or ')}`)]
  }))
}

export class WorkList {
  readonly #operators = new Map<string, Operator>()
  readonly #calls = new Map<string, { call: Call, answer: (answer: Answer) => void }>()
  #next = 1

  /** An operator is known once their AAS is read or called: the AASs say who there is. */
  operator (id: string): Operator {
    if (!NAME.test(id)) {
      fail('Invalid operator id')
    }
    let found = this.#operators.get(id)
    if (!found) {
      found = { id, occupiedBy: '', available: true }
      this.#operators.set(id, found)
    }
    return found
  }

  operators (): Operator[] {
    return [...this.#operators.values()].toSorted((a, b) => a.id.localeCompare(b.id))
  }

  calls (): Call[] {
    return [...this.#calls.values()].map(entry => entry.call)
  }

  /** The device's side: a skill called. `gone` ends the call when its caller no longer waits. */
  invoke (operatorId: string, skill: string, body: Record<string, unknown>, gone: AbortSignal): Promise<Answer> {
    const operator = this.operator(operatorId)
    const session = text(body.Session, 'Session')
    if (skill === 'Release') {
      this.#withdraw(operatorId, session)
      if (operator.occupiedBy !== session) {
        return Promise.resolve({ State: 'FAILURE' })
      }
      operator.occupiedBy = ''
      return Promise.resolve({ State: 'SUCCESS' })
    }
    const kind = Object.hasOwn(SKILLS, skill) ? SKILLS[skill] : undefined
    if (!kind) {
      fail(`No skill ${skill}`, 404)
    }
    const parameters = Object.fromEntries(kind.parameters.map(name => [name, text(body[name], name)]))
    if (skill === 'Occupy') {
      if (operator.occupiedBy === session) {
        return Promise.resolve({ State: 'SUCCESS' }) // asked again by the one they serve
      }
      if (!operator.available) {
        return Promise.resolve({ State: 'FAILURE' })
      }
    } else if (operator.occupiedBy !== session) {
      return Promise.resolve({ State: 'FAILURE' }) // a skill runs for the occupant only (D45)
    }
    const call: Call = { id: String(this.#next++), operator: operatorId, skill, session, parameters, since: new Date().toISOString() }
    return new Promise(resolve => {
      const end = () => this.#calls.delete(call.id)
      gone.addEventListener('abort', end, { once: true })
      this.#calls.set(call.id, { call, answer: answer => {
        end()
        gone.removeEventListener('abort', end)
        resolve(answer)
      } })
    })
  }

  /** The person's side: the call done, with what they found, or not (declined, could not be done). */
  answer (id: string, reply: Reply): void {
    const entry = this.#calls.get(id)
    if (!entry) {
      fail('This call is no longer waiting for an answer', 409)
    }
    const { call } = entry
    const operator = this.operator(call.operator)
    const said = reply.done ? saidOf(SKILLS[call.skill]!.results ?? {}, reply.values) : {}
    if (reply.done && call.skill === 'Occupy') {
      if (operator.occupiedBy) {
        fail('Finish the task you are on first', 409)
      }
      operator.occupiedBy = call.session
    }
    entry.answer(reply.done ? { ...said, State: 'SUCCESS' } : { State: 'FAILURE' })
  }

  /** The person leaves the task they are on; what it still asks of them is not done. */
  leave (id: string): Operator {
    const operator = this.#operators.get(id) ?? fail('No such operator', 404)
    this.#withdraw(id, operator.occupiedBy)
    operator.occupiedBy = ''
    return operator
  }

  /** Whether the person takes tasks. Who no longer does keeps the one they are on. */
  setAvailable (id: string, available: boolean): Operator {
    const operator = this.#operators.get(id) ?? fail('No such operator', 404)
    operator.available = available
    return operator
  }

  #withdraw (operator: string, session: string) {
    for (const { call, answer } of this.#calls.values()) {
      if (call.operator === operator && call.session === session) {
        answer({ State: 'FAILURE' })
      }
    }
  }
}
