import { at, type Cell, cell, children, displayName, type Element, field, formulaArguments, is, label, lines, operandFormula, operandText, path, type Rule, target, valueOf, words } from './terms'

/** The CapabilityDescription of an AAS (IDTA 02020 with the lab's execution semantics), read for its view. */
export interface CapabilityView {
  name: string
  later: boolean // offered only once the resource is reconfigured
  meaning: string
  properties: Cell[][]
  realizedBy: string[]
  composedOf: string[]
  kindOf: string[]
  subjects: { name: string, stands: string }[]
  rules: Rule[]
  duration: string
  durationArguments: { name: string, of: string, reads: string }[]
  cost: string
  call: { input: string, value: string }[]
  answer: string
}
export interface CapabilityGroup { name: string, title: string, note: string, capabilities: CapabilityView[] }

const GROUPS: Record<string, [string, string]> = {
  OfferedCapabilities: ['Offered', 'What it can do for others.'],
  ChangeoverCapabilities: ['Between orders', 'What the line is made ready with for the next order. No unit is planned with these.'],
  RecoveryCapabilities: ['After a fault', 'What brings the line back once something failed. No unit is planned with these.'],
  OnRequestCapabilities: ['Only when asked for', 'What a recovery does only where a person asks for it.'],
  AuxiliaryCapabilities: ['Its own steps', 'What its offered capabilities are made of; not offered on their own.'],
  RequiredCapabilities: ['Required', 'What it needs others to do, with the values it needs.'],
}
const RULES: [string, string, string][] = [
  ['ConditionSet', 'Pre', 'Before it starts'], ['ConditionSet', 'Invariant', 'All the while'], ['ConditionSet', 'Post', 'When it ends'],
  ['EffectSet', 'Start', 'Changes at the start'], ['EffectSet', 'During', 'Holds while it runs'], ['EffectSet', 'End', 'Changes at the end'],
]
// The constraints of an AAS from before the execution semantics: IDTA 02020's own, a comparison as text on one property.
const PHASES: [string, string][] = [['Pre', 'Before it starts'], ['Invariant', 'All the while'], ['Post', 'When it ends']]
function constraints (relations?: Element): Rule[] {
  const held = children(field(relations, 'ConstraintSet')).map(item => ({
    phase: String(field(item, 'PropertyConditionalType')?.value ?? ''),
    line: `${children(field(item, 'ConstraintPropertyRelations')).map(relation => target(relation.second)).join(', ')} ${field(item, 'BasicConstraint')?.value ?? field(item, 'OCLConstraint')?.value ?? ''}`.trim(),
  }))
  return PHASES.map(([phase, title]) => ({ label: title, lines: held.filter(item => item.phase === phase).map(item => item.line) }))
}
const all = (node?: Element): Element[] => node ? [node, ...children(node).flatMap(item => all(item))] : []

/** How to read a property's value. */
function remark (value?: Element): string {
  if (!valueOf(value)) {
    return 'known only while it runs'
  }
  return value!.modelType === 'Range' ? 'any value in the range' : (value!.modelType === 'SubmodelElementList' ? 'one of these' : '')
}

function read (container: Element): CapabilityView {
  const capability = children(container).find(item => item.modelType === 'Capability')
  const relations = children(container).find(item => is(item, 'CapabilityDescription/CapabilityRelations')) ?? field(container, 'CapabilityRelations')
  const related = (name: string): string[] => all(relations).filter(item => item.modelType === 'RelationshipElement' && is(item, `CapabilityDescription/${name}`)).map(item => target(item.second))
  const call = field(relations, 'SkillInvocation')
  const success = field(call, 'Success')
  return {
    name: displayName(capability) || label(container),
    later: Boolean(capability?.qualifiers?.some((q: Element) => q.type === 'Availability' && q.value === 'AfterReconfiguration')),
    meaning: capability?.supplementalSemanticIds?.[0]?.keys?.[0]?.value ?? '',
    properties: children(field(container, 'PropertySet')).map(property => {
      const value = children(property).find(item => ['Property', 'Range', 'SubmodelElementList', 'ReferenceElement', 'MultiLanguageProperty', 'SubmodelElementCollection'].includes(item.modelType))
      return [cell(words(property.idShort ?? '')), cell(valueOf(value) || '—'), cell(remark(value))]
    }),
    realizedBy: related('CapabilityRealizedBy'),
    composedOf: related('CapabilityComposedOf'),
    kindOf: related('CapabilityGeneralizedBy'),
    subjects: children(field(container, 'SubjectSet')).map(item => ({ name: label(item), stands: target(field(item, 'Subject')?.value) })),
    rules: [...RULES.map(([set, phase, title]) => ({ label: title, lines: lines(at(relations, set, phase)) })), ...constraints(relations)].filter(rule => rule.lines.length > 0),
    duration: operandText(field(relations, 'Duration')),
    durationArguments: formulaArguments(operandFormula(field(relations, 'Duration'))),
    cost: operandText(field(relations, 'Cost')),
    call: children(field(call, 'Inputs')).map(input => ({ input: target(field(input, 'Variable')?.value), value: operandText(input) })),
    answer: success ? `it succeeded when ${target(field(success, 'Output')?.value)} is ${valueOf(field(success, 'Value'))}` : (field(call, 'ErrorCode') ? `it failed when ${path(field(call, 'ErrorCode')?.value).split(' / ').at(-1)} is not 0` : ''),
  }
}

export function readCapabilityGroups (submodel: Element): CapabilityGroup[] {
  return children(submodel).filter(set => is(set, 'CapabilityDescription/CapabilitySet') || (set.idShort ?? '') in GROUPS).map(set => {
    const [title, note] = GROUPS[set.idShort] ?? [words(set.idShort ?? ''), '']
    return {
      name: set.idShort ?? title, title, note,
      capabilities: children(set).filter(item => children(item).some(child => child.modelType === 'Capability')).map(item => read(item)),
    }
  }).filter(group => group.capabilities.length > 0)
}
