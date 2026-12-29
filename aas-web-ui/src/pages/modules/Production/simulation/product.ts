import type { Element, Model } from '../configure/model'
import type { Kind } from './engine/config'
import { children, field, label, submodel } from '../configure/model'
import { moduleKind } from '../frames'

/** A product as the simulation makes it: its steps in order, a step more than once where the product has it so. ``left``: the steps that no
 * module of the simulation does. */
export interface MadeProduct { id: string, name: string, recipe: Kind[], left: string[] }

const order = (step: Element) => Number(field(step, 'Order')?.value ?? 0)
/** What a step asks for: the capability it requires, else the process it names, else its own name. */
function asks (step: Element): string {
  const process = field(step, 'ProcessReference')?.value?.keys?.at(-1)?.value
  return String(children(field(step, 'RequiredCapabilities'))[0]?.idShort ?? process ?? field(step, 'Name')?.value ?? step.idShort)
}

export function madeProduct (model: Model): MadeProduct {
  const recipe: Kind[] = []
  const left: string[] = []
  const steps = children(field(submodel(model, 'ProductionSequence'), 'Steps'))
  for (const step of steps.toSorted((a, b) => order(a) - order(b))) {
    const kind = moduleKind(asks(step)) ?? moduleKind(String(field(step, 'Name')?.value ?? ''))
    if (kind && (field(step, 'Kind')?.value ?? 'step') === 'step') {
      recipe.push(kind)
    } else {
      left.push(String(field(step, 'Name')?.value ?? step.idShort))
    }
  }
  return { id: model.shell.id, name: label(model.shell), recipe, left }
}
