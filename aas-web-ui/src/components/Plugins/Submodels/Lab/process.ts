import { type Cell, cell, children, type Element, facts, field, filled, label, nth, path, seconds, type Section, target, valueOf, words } from './terms'

/** The submodels of products and processes, read for their views. */

/** A product's ProcessParameters: per process what the unit asks of it, its materials and how long it is planned to take. */
export function readProcessParameters (submodel: Element): Section[] {
  return filled(children(field(submodel, 'Processes')).map(process => {
    const time = valueOf(field(process, 'PlannedProcessTime'))
    const kinds: [string, string][] = [['ProductParameters', 'product'], ['ProcessParameters', 'process'], ['ResourceParameters', 'resource']]
    const materials = children(field(process, 'ProcessBoM')).map((material): Cell[] => {
      const amount = field(material, 'QuantityParameterReference')
      return [cell(words(label(material))), cell(amount ? `as much as ${words(target(amount.value))}` : [valueOf(field(material, 'Quantity')), valueOf(field(material, 'Unit'))].filter(Boolean).join(' ')), cell(`material, ${valueOf(field(material, 'Role'))}`)]
    })
    return {
      title: valueOf(field(process, 'ProcessName')) || label(process),
      note: [time ? `Planned to take ${seconds(time) ?? time}${seconds(time) === undefined ? '' : ' s'}` : '', target(field(process, 'RequiredCapability')?.value) ? `needs ${words(target(field(process, 'RequiredCapability')?.value))}` : ''].filter(Boolean).join('; '),
      columns: ['What', 'Value', 'Of the'],
      rows: [...kinds.flatMap(([set, of]) => children(field(process, set)).map(item => [cell(words(item.idShort ?? '')), cell(valueOf(item) || '—'), cell(of)])), ...materials],
    }
  }))
}

const COMPARISONS: Record<string, string> = { equal: 'is', notEqual: 'is not', less: '<', lessOrEqual: '≤', greater: '>', greaterOrEqual: '≥' }
const KINDS: Record<string, string> = { step: 'step', decision: 'question', parallel: 'side by side', alternative: 'one of', choice: 'one of', optional: 'if', partial: 'part', sequence: 'another sequence', component: 'component' }

/** A bill of process: its steps in order, a branch's below it. */
export function readSequence (submodel: Element): Section[] {
  function condition (step: Element): string {
    const rule = field(step, 'Condition')
    const every = valueOf(field(rule, 'EveryNProducts'))
    if (every) {
      return `every ${nth(Number(every))} product`
    }
    const operand = field(rule, 'Operand')
    const wanted = field(rule, 'Expected')
    const value = valueOf(field(wanted, 'Value'))
    const expected = valueOf(field(wanted, 'DataType')) === 'boolean' ? (['1', '1.0', 'true'].includes(value) ? 'yes' : 'no') : value
    return operand
      ? `if ${words(valueOf(field(operand, 'OutputId')))} ${COMPARISONS[valueOf(field(rule, 'Operator'))] ?? valueOf(field(rule, 'Operator'))} ${expected}`
      : words(valueOf(field(rule, 'ConditionType')))
  }
  function steps (node: Element | undefined, above: string): Cell[][] {
    return children(node).toSorted((a, b) => Number(field(a, 'Order')?.value ?? 0) - Number(field(b, 'Order')?.value ?? 0)).flatMap((step, i) => {
      const order = `${above}${i + 1}`
      const kind = valueOf(field(step, 'Kind'))
      return [[
        cell(order), cell(valueOf(field(step, 'Name')) || label(step)), cell(KINDS[kind] ?? words(kind)),
        cell(children(field(step, 'RequiredCapabilities')).map(item => words(target(item.value))).join(', ') || words(target(field(step, 'ProcessReference')?.value))),
        cell(target(field(step, 'Resource')?.value), { hint: path(field(step, 'Resource')?.value) }), cell(condition(step)),
        cell(children(field(step, 'Outputs')).map(item => valueOf(field(item, 'Name'))).join(', ')),
      ], ...steps(field(step, 'Steps'), `${order}.`), ...children(field(step, 'Branches')).flatMap((branch, b) => [
        [cell(`${order}${String.fromCodePoint(97 + b)}`), cell(valueOf(field(branch, 'Name')) || label(branch)), cell('answer'), cell(''), cell(''), cell(''), cell('')],
        ...steps(field(branch, 'Steps'), `${order}${String.fromCodePoint(97 + b)}.`),
      ])]
    })
  }
  return filled([
    { title: 'About', facts: facts(submodel, ['Name', 'Subject', 'Role', 'Revision', 'PlanSchema', 'ArcheType']) },
    { title: 'Steps', columns: ['', 'Step', 'Kind', 'Needs', 'Done by', 'When', 'Gives'], rows: steps(field(submodel, 'Steps'), '') },
  ])
}

/** Which resource and skill each step of a process is bound to, and what the skill is given. */
export function readBindings (submodel: Element): Section[] {
  return filled([{
    title: 'Steps', columns: ['Step', 'Resource', 'Skill', 'Runs as', 'Given'],
    rows: children(submodel).map(step => [
      cell(valueOf(field(step, 'NodeId')) || label(step)),
      cell(target(field(step, 'Resource')?.value) || children(field(step, 'Candidates')).map(item => target(item.value)).join(' or ') || 'not chosen yet'),
      cell(target(field(step, 'Skill')?.value), { hint: path(field(step, 'Skill')?.value) }), cell(words(valueOf(field(step, 'ExecutionMode'))).toLowerCase()),
      cell(children(field(step, 'Bindings')).map(item => {
        const source = field(item, 'SourceElement')
        return `${valueOf(field(item, 'Name'))} := ${valueOf(field(item, 'Value')) || path(source?.value).split(' / ').slice(-3).filter(part => part !== 'ProductParameters').join(' / ')}`
      }).join(', ') || '—'),
    ]),
  }])
}

const record = (submodel: Element, title: string, names: string[]): Section[] => filled([{ title, facts: facts(submodel, names) }])
export const readProcessInformation = (submodel: Element): Section[] => record(submodel, 'About', ['Status', 'Product', 'Line', 'RecipeRevision'])
export function readValidation (submodel: Element): Section[] {
  const known = record(submodel, 'Result', ['Result', 'CheckedBy', 'CheckedAt'])
  return known.length > 0 ? known : [{ title: 'Result', facts: [{ label: 'Result', value: 'Not checked yet' }] }]
}

/** Any submodel at all, every value under the path it is at: for one whose template has no view of its own. */
export function readFlat (submodel: Element): Section[] {
  function rows (node: Element, above: string[]): Cell[][] {
    return children(node).flatMap((item, i) => {
      const name = [...above, item.idShort ? words(item.idShort) : String(i + 1)]
      return children(item).length > 0 ? rows(item, name) : (valueOf(item) ? [[cell(name.join(' / ')), cell(valueOf(item), { hint: item.modelType === 'ReferenceElement' ? path(item.value) : undefined })]] : [])
    })
  }
  return filled([{ title: 'Values', columns: ['What', 'Value'], rows: rows(submodel, []) }])
}
