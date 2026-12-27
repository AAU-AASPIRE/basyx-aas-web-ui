import type { Element, Section } from './terms'
import { readBatchInformation, readControlRecipe, readDeviations, readEligibility, readGoal, readOrderInformation, readOrderStatus, readRecoveries } from './order'
import { readBindings, readFlat, readProcessInformation, readProcessParameters, readSequence, readValidation } from './process'
import { readParameters } from './variables'

/** A submodel shown as sections (facts, tables, rules): what it is, in a sentence, and how it is read. */
export interface LabView { title: string, note: string, read: (submodel: Element) => Section[], empty?: string }

const LAB = 'https://smartproductionlab.aau.dk'
const parameters: LabView = { title: 'Parameters', note: 'What it is set to: sizes, speeds and limits that others plan with.', read: readParameters, empty: 'No parameter is given.' }
const sequence: LabView = { title: 'Bill of process', note: 'The steps the product is made in, and what each needs. Which resource does a step is chosen when an order is planned.', read: readSequence }

/** The lab's submodels without a view of their own, by semantic id. A new one is an entry here. */
export const LAB_VIEWS: Record<string, LabView> = {
  [`${LAB}/ARSO/Parameters/1/0/Submodel`]: parameters,
  [`${LAB}/submodels/Parameters/1/0`]: parameters,
  'https://admin-shell-io/idta/SubmodelTemplate/ProcessParameters/1/0': { title: 'Process parameters', note: 'What each process of the product is asked for: the values it must reach and the materials it uses.', read: readProcessParameters },
  [`${LAB}/SubmodelTemplate/ProductionSequence/2/0`]: sequence,
  [`${LAB}/SubmodelTemplate/ProductionSequence/4/0`]: sequence,
  [`${LAB}/ProcessBindings/1/0/Submodel`]: { title: 'Bindings', note: 'Which resource and skill each step is given to, and with which values.', read: readBindings, empty: 'No step is bound yet.' },
  [`${LAB}/ProcessInformation/1/0/Submodel`]: { title: 'Process', note: 'What this process makes, on which line, and whether it is released.', read: readProcessInformation },
  [`${LAB}/ProcessValidation/1/0/Submodel`]: { title: 'Validation', note: 'Whether the process was checked before it runs.', read: readValidation },
  [`${LAB}/submodels/OrderInformation/1/0`]: { title: 'Order', note: 'What is ordered, for when, and which units are sampled.', read: readOrderInformation },
  [`${LAB}/submodels/OrderStatus/1/0`]: { title: 'Order status', note: 'How far the order is, and how it came there.', read: readOrderStatus },
  [`${LAB}/submodels/ControlRecipe/1/0`]: { title: 'Control recipe', note: 'The tasks of the order, one per unit.', read: readControlRecipe },
  [`${LAB}/submodels/Deviations/1/0`]: { title: 'Deviations', note: 'What went wrong while the order was made, why, and how it was put right.', read: readDeviations, empty: 'Nothing went wrong.' },
  [`${LAB}/submodels/Recoveries/1/0`]: { title: 'Recoveries', note: 'How the line was brought back after something failed: what was planned, who had to do what, and how it ended.', read: readRecoveries, empty: 'It never had to be.' },
  [`${LAB}/submodels/Eligibility/1/0`]: { title: 'Eligibility', note: 'Which resource can do which step, and why another cannot.', read: readEligibility },
  [`${LAB}/submodels/BatchInformation/1/0`]: { title: 'Batch', note: 'What the batch makes and how many.', read: readBatchInformation },
  [`${LAB}/submodels/Goal/1/0`]: { title: 'Goal', note: 'What must hold when the batch is done; the planner finds the way there.', read: readGoal },
  [`${LAB}/ARSO/ControlConfiguration/1/0/Submodel`]: { title: 'Control configuration', note: 'What the controller of the resource is generated from.', read: readFlat },
  'https://admin-shell.io/idta/ControlComponent/Instance/2/0': { title: 'Control component', note: 'The control component this resource is an instance of.', read: readFlat, empty: 'It names no endpoint and no skill.' },
}

export const viewOf = (submodel?: Element): LabView | undefined => LAB_VIEWS[submodel?.semanticId?.keys?.[0]?.value ?? '']
