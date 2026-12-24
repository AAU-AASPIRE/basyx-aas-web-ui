/**
 * Reading the lab's submodels for their views: small helpers over the AAS JSON, and the conditions, effects and formulas of the
 * execution semantics (aas-model, submodel_templates/execution.py) written out as one line of text each.
 */
// A submodel (element) as the repository gives it: plain JSON, of any shape.
export type Element = Record<string, any>

export const children = (node?: Element): Element[] => node?.submodelElements ?? node?.statements ?? (Array.isArray(node?.value) ? node.value : [])
export const field = (node: Element | undefined, name: string): Element | undefined => children(node).find(item => item.idShort === name)
export const semantic = (node?: Element): string => node?.semanticId?.keys?.[0]?.value ?? ''
/** Does an element's semantic id end so, its version left out: ``is(node, 'execution/Relation')``. */
export const is = (node: Element | undefined, name: string): boolean => semantic(node).replace(/\/\d+\/\d+(\/Submodel)?$/, '').endsWith(`/${name}`)

/** The element at a path of idShorts below a node. */
export function at (node: Element | undefined, ...path: string[]): Element | undefined {
  let found = node
  for (const name of path) {
    found = field(found, name)
  }
  return found
}

const english = (texts: unknown): string => Array.isArray(texts) ? (texts.find((t: Element) => t.language === 'en') ?? texts[0])?.text ?? '' : ''
export const displayName = (node?: Element): string => english(node?.displayName)
export const label = (node?: Element): string => displayName(node) || node?.idShort || ''

/** An idShort as words: ``MaxRejectRate`` is "Max reject rate", ``CAPA`` stays. */
export function words (name: string): string {
  const spaced = name.replaceAll('PackML', 'Packml').replaceAll('_', ' ').replaceAll(/([a-z\d])([A-Z])/g, '$1 $2').replaceAll(/([A-Z])([A-Z][a-z])/g, '$1 $2').trim()
  return spaced.split(' ').map((word, i) => i > 0 && /^[A-Z][a-z]*$/.test(word) ? word.toLowerCase() : word).join(' ').replace(/packml/i, 'PackML')
}

/** The last part of an IRI that says something: its version and a generic end are left out. */
export function short (iri: string): string {
  const parts = iri.split(/[/#]/).filter(Boolean)
  while (parts.length > 1 && /^(?:\d+|asset|submodel)$/i.test(parts.at(-1)!)) {
    parts.pop()
  }
  return parts.at(-1) ?? iri
}

const GENERIC = new Set(['Value', 'Capability', 'Start', 'Subject'])

/** What a reference points at, in a word: the last named element on its path, or what its IRI ends with. */
export function target (reference?: Element): string {
  const keys: string[] = (reference?.keys ?? []).map((key: Element) => String(key.value))
  const named = keys.filter(key => !/^\d+$/.test(key))
  while (named.length > 1 && GENERIC.has(named.at(-1)!)) {
    named.pop()
  }
  return named.length > 0 ? short(named.at(-1)!) : ''
}

/** The whole path of a reference, its submodel's IRI shortened. */
export const path = (reference?: Element): string => (reference?.keys ?? []).map((key: Element) => short(String(key.value))).join(' / ')

/** The unit of a value: its Unit qualifier, else its data specification's. */
export function unit (node?: Element): string {
  return node?.qualifiers?.find((q: Element) => q.type === 'Unit')?.value
    ?? node?.embeddedDataSpecifications?.find((spec: Element) => spec.dataSpecificationContent?.unit)?.dataSpecificationContent.unit ?? ''
}

/** A count said in order: 1st, 2nd, 3rd, 11th. */
export function nth (count: number): string {
  const ending = Math.floor(count / 10) % 10 === 1 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[count % 10] ?? 'th'
  return `${count}${ending}`
}

/** A number without the noise of floating point; anything else as it is. */
export function plain (value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /^-?\d+\.\d+(?:e-?\d+)?$/i.test(text) ? String(Number(Number(text).toPrecision(10))) : text
}

/** Any element's value as text: a literal with its unit, a range, a list, what a reference points at. */
export function valueOf (node?: Element): string {
  if (!node) {
    return ''
  }
  const after = unit(node) ? ` ${unit(node)}` : ''
  switch (node.modelType) {
    case 'Range': {
      const from = plain(node.min)
      const to = plain(node.max)
      if (from && to) {
        return `${from} – ${to}${after}`
      }
      return from || to ? `${from ? '≥' : '≤'} ${from || to}${after}` : ''
    }
    case 'MultiLanguageProperty': {
      return english(node.value)
    }
    case 'ReferenceElement': {
      return target(node.value)
    }
    case 'SubmodelElementList':
    case 'SubmodelElementCollection': {
      return children(node).map(item => valueOf(item)).filter(Boolean).join(', ') + after
    }
    default: {
      const text = plain(node.value)
      return text ? text + after : ''
    }
  }
}

const OPERATORS: Record<string, string> = {
  'relation1#eq': '=', 'relation1#neq': '≠', 'relation1#lt': '<', 'relation1#leq': '≤', 'relation1#gt': '>', 'relation1#geq': '≥',
  'set1#in': 'in', 'set1#notin': 'not in',
  'exec-effects#assign': ':=', 'exec-effects#increase': '+=', 'exec-effects#decrease': '−=', 'exec-effects#add': 'gains', 'exec-effects#remove': 'loses',
  'exec-effects#measured': 'is measured', 'exec-effects#clear': 'is cleared', 'exec-conditions#unchanged': 'unchanged',
}
const supplements = (node?: Element): string[] => (node?.supplementalSemanticIds ?? []).map((ref: Element) => String(ref.keys?.at(-1)?.value ?? ''))
function operator (node: Element): string {
  const symbol = supplements(node).map(id => id.split('/').at(-1)!).find(id => id in OPERATORS)
  return symbol ? OPERATORS[symbol]! : (label(node) || '?')
}
const terms = (node?: Element): Element[] => children(node).filter(item => /^Term_\d+$/.test(item.idShort ?? '')).toSorted((a, b) => a.idShort.localeCompare(b.idShort))
const operand = (node?: Element): Element | undefined => ['Value', 'ValueReference', 'Formula', 'Fluent'].map(name => field(node, name)).find(Boolean)

/** What an argument or operand reads, named; an element with a generated name (``Binding_0001``) is said to be bound in its skill. */
function named (node: Element): string {
  const name = displayName(node) || target(node.value ?? node.second)
  if (/^(?:Binding|Step|Term)_\d+$/.test(name)) {
    const keys: string[] = ((node.value ?? node.second)?.keys ?? []).map((key: Element) => String(key.value))
    const skills = keys.findIndex(key => short(key) === 'Skills')
    return skills !== -1 && keys[skills + 1] ? `the value set in the skill ${keys[skills + 1]}` : 'a bound value'
  }
  return name
}

/** A formula with its arguments' names in place of ``$0``, ``$1``, ...: ``2 · (AxisOrigin − Mount) / Speed``. */
export function formula (node?: Element): string {
  const names = children(field(node, 'Arguments')).map(argument => named(argument))
  return String(field(node, 'Text')?.value ?? '').replaceAll(/\$(\d+)/g, (all, i) => names[Number(i)] ?? all).replaceAll(' * ', ' · ').replaceAll(' - ', ' − ')
}

/** The arguments of a formula: the name each has in it, whose value it is, and which. */
export function formulaArguments (node?: Element): { name: string, of: string, reads: string }[] {
  return children(field(node, 'Arguments')).map(argument => ({ name: named(argument), of: target(argument.first), reads: path(argument.second).replace(/^Submodel \/ /, '') }))
}

const joined = (items: string[], by: string): string => items.length > 1 ? items.map(item => / (?:and|or) /.test(item) ? `(${item})` : item).join(` ${by} `) : (items[0] ?? '')

/** A term of a condition or effect as one line: ``ContentVolume(Unit being filled) += Volume``. */
export function term (node?: Element): string {
  if (!node) {
    return ''
  }
  if (is(node, 'execution/Fluent')) {
    const subject = field(node, 'Subject')
    const property = short(supplements(node)[0] ?? '') || label(node)
    return subject ? `${property}(${displayName(subject) || target(subject.value)})` : property
  }
  if (is(node, 'execution/Relation') || is(node, 'execution/Effect')) {
    const [left, right] = terms(node)
    const rate = field(node, 'Rate')
    return [term(left), operator(node), right ? term(right) : '', rate ? `at ${named(rate)}` : ''].filter(Boolean).join(' ')
  }
  if (is(node, 'execution/And')) {
    return joined(terms(node).map(item => term(item)), 'and')
  }
  if (is(node, 'execution/Or')) {
    return joined(terms(node).map(item => term(item)), 'or')
  }
  if (is(node, 'execution/Not')) {
    return `not (${joined(terms(node).map(item => term(item)), 'and')})`
  }
  if (is(node, 'execution/Exists') || is(node, 'execution/ForAll')) {
    const variable = field(node, 'Variable')
    const over = displayName(variable) || target(variable?.value)
    return `${is(node, 'execution/Exists') ? 'some' : 'every'} ${over}: ${joined(terms(field(node, 'Body')).map(item => term(item)), 'and')}`
  }
  if (is(node, 'execution/When')) {
    return `when ${joined(terms(field(node, 'Condition')).map(item => term(item)), 'and')}: ${terms(field(node, 'Then')).map(item => term(item)).join(', ')}`
  }
  if (is(node, 'Term/Formula')) {
    return formula(node)
  }
  if (node.modelType === 'ReferenceElement') {
    return named(node)
  }
  if (node.modelType === 'Property') {
    return plain(node.value) + (unit(node) ? ` ${unit(node)}` : '')
  }
  return label(node)
}

/** The lines of a group of terms (a Pre, an End, a goal's Condition), a choice of outcomes as one line for each. */
export function lines (group?: Element): string[] {
  return terms(group).flatMap(item => {
    if (!is(item, 'execution/OneOf')) {
      return [term(item)]
    }
    return children(item).map(outcome => {
      const expected = outcome.qualifiers?.some((q: Element) => q.type === 'ExpectedOutcome' && String(q.value) === 'true')
      const condition = joined(terms(field(outcome, 'Condition')).map(part => term(part)), 'and')
      return `${label(outcome)}${expected ? ' (expected)' : ''}${condition ? `, if ${condition}` : ''}: ${terms(outcome).map(part => term(part)).join(', ')}`
    })
  })
}

/** What an operand gives (a Duration's, a Cost's, a call input's): its value, reference, formula or fluent. */
export const operandText = (node?: Element): string => term(operand(node))
export const operandFormula = (node?: Element): Element | undefined => field(node, 'Formula')

export interface Rule { label: string, lines: string[] }
/** What a view shows, one after the other: facts, a table, or lines of text under labels. */
export interface Cell { text: string, chip?: string, mono?: boolean, hint?: string }
export interface Section {
  title: string
  note?: string
  facts?: { label: string, value: string, hint?: string }[]
  columns?: string[]
  rows?: Cell[][]
  rules?: Rule[]
  shares?: { label: string, count: number, colour: string }[] // how many are in which state, drawn as one bar
}
export const cell = (text: string, more: Omit<Cell, 'text'> = {}): Cell => ({ text, ...more })
/** The facts that have a value, of the named fields of a node. */
export function facts (node: Element | undefined, names: string[]): { label: string, value: string, hint?: string }[] {
  return names.map(name => field(node, name)).filter(item => item !== undefined).map(item => ({
    label: words(item.idShort), value: valueOf(item), ...(item.modelType === 'ReferenceElement' ? { hint: path(item.value) } : {}),
  })).filter(fact => fact.value !== '')
}
/** A table without the columns that say nothing in any row (the first stays). */
function used (section: Section): Section {
  if (!section.rows || !section.columns) {
    return section
  }
  const keep = section.columns.map((_, c) => c === 0 || section.rows!.some(row => row[c]?.text))
  return { ...section, columns: section.columns.filter((_, c) => keep[c]), rows: section.rows.map(row => row.filter((_, c) => keep[c])) }
}
/** Sections with something in them. */
export const filled = (sections: Section[]): Section[] => sections.map(section => used(section)).filter(s => s.facts?.length || s.rows?.length || s.shares?.length || s.rules?.some(rule => rule.lines.length > 0))
/** An ISO time as the reader's own; text that is no time as it is. */
export function when (text: string): string {
  const time = new Date(text)
  return text && !Number.isNaN(time.getTime()) ? time.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' }) : text
}
/** An xs:duration (PT1M30S) as seconds; nothing for text that is none. */
export function seconds (duration: string): number | undefined {
  const parts = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(duration)
  return parts && parts[0] !== 'PT' ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : undefined
}
const STATES: [RegExp, string][] = [
  [/^(?:finished|completed|closed|passed|succeeded|valid|released|delivered|done)$/i, 'success'],
  [/^(?:failed|aborted|rejected|invalid|cancelled|open)$/i, 'error'],
  [/^(?:running|active|executing|started|planning)$/i, 'primary'],
  [/^(?:held|suspended|paused|draft|approved|blocked)$/i, 'warning'],
]
/** The colour of a state's chip, shared by the views: what is done, under way, waiting for a person, or wrong. */
export function stateColour (state: string): string {
  return STATES.find(([names]) => names.test(state))?.[1] ?? 'grey'
}
