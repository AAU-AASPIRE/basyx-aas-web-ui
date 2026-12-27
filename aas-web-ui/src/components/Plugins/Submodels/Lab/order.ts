import { type Cell, cell, children, type Element, facts, field, filled, formulaArguments, is, label, lines, nth, operandFormula, operandText, plain, type Rule, type Section, stateColour, target, valueOf, when, words } from './terms'

/** The submodels of an order and a batch, read for their views. */
const list = (node?: Element): string[] => children(node).map(item => valueOf(item)).filter(Boolean)
const unitName = (iri: string): string => iri.length > 24 ? `…${iri.slice(-12)}` : iri

function sampling (line: Element): string {
  const rule = field(line, 'Sampling')
  const text = (name: string): string => valueOf(field(rule, name))
  switch (text('Kind')) {
    case 'Every': {
      return `every ${nth(Number(text('Every')))} unit${Number(text('Offset')) > 0 ? `, from number ${Number(text('Offset')) + 1}` : ''}`
    }
    case 'Rate': {
      return `${Math.round(Number(text('Rate')) * 100)} % of the units${text('Method') ? `, ${text('Method').toLowerCase()}` : ''}`
    }
    case 'All': {
      return 'every unit'
    }
    case '':
    case 'None': {
      return 'none'
    }
    default: {
      return words(text('Kind'))
    }
  }
}

export function readOrderInformation (submodel: Element): Section[] {
  const goal = field(submodel, 'OrderGoal')
  const rejects = plain(field(goal, 'MaxRejectRate')?.value)
  const timed = facts(submodel, ['OrderNumber', 'Line', 'DueDate', 'Priority', 'Instances']).map(fact => fact.label === 'Due date' ? { ...fact, value: when(fact.value) } : fact)
  return filled([
    { title: 'About', facts: timed },
    {
      title: 'What it is after', facts: [
        ...facts(goal, ['Target', 'Objective']).map(fact => ({ ...fact, value: words(fact.value) })),
        ...(rejects ? [{ label: 'Rejects allowed', value: `${Math.round(Number(rejects) * 1000) / 10} %` }] : []),
      ],
    },
    {
      title: 'Order lines', columns: ['', 'Product', 'Units', 'Process', 'Sampled'],
      rows: children(field(submodel, 'OrderLines')).map((line, i) => [
        cell(String(i + 1)), cell(target(field(line, 'ProductType')?.value)), cell(valueOf(field(line, 'Quantity'))),
        cell([target(field(line, 'Process')?.value), valueOf(field(line, 'RecipeRevision')) ? `revision ${valueOf(field(line, 'RecipeRevision'))}` : ''].filter(Boolean).join(', ') || 'planned from the product'), cell(sampling(line)),
      ]),
    },
  ])
}

function span (from: string, to: string): string {
  const ms = new Date(to).getTime() - new Date(from).getTime()
  if (Number.isNaN(ms)) {
    return ''
  }
  const total = Math.round(ms / 1000)
  return total < 120 ? `${total} s` : (total < 7200 ? `${Math.round(total / 60)} min` : `${Math.round(total / 360) / 10} h`)
}

export function readOrderStatus (submodel: Element): Section[] {
  const progress = field(submodel, 'Progress')
  const count = (name: string): number => Number(field(progress, name)?.value ?? 0)
  const history = children(field(submodel, 'History'))
  const time = (entry?: Element): string => String(field(entry, 'At')?.value ?? '')
  const late = field(submodel, 'Late')?.value
  return filled([
    { title: 'Now', facts: [...facts(submodel, ['State', 'Outcome']).map(fact => ({ ...fact, value: words(fact.value) })), ...(late === undefined || late === null ? [] : [{ label: 'Late', value: String(late) === 'true' ? 'yes' : 'no' }])] },
    {
      title: 'Units', note: progress && children(progress).length > 0 ? `${count('Admitted')} let on to the line` : '',
      shares: [['Delivered', 'success'], ['Rejected', 'warning'], ['Failed', 'error'], ['Running', 'primary']].map(([name, colour]) => ({ label: name!, count: count(name!), colour: colour! })).filter(share => share.count > 0),
    },
    { title: 'To look at', rules: [{ label: 'Reasons', lines: list(field(submodel, 'Reasons')) }, { label: 'Warnings', lines: list(field(submodel, 'Warnings')) }] },
    {
      title: 'How it came here', columns: ['State', 'At', 'For', 'Note'],
      rows: history.map((entry, i) => [cell(words(valueOf(field(entry, 'State'))), { chip: stateColour(valueOf(field(entry, 'State'))) }), cell(when(time(entry))), cell(history[i + 1] ? span(time(entry), time(history[i + 1])) : ''), cell(valueOf(field(entry, 'Note')))]),
    },
  ])
}

/** The tasks of an order, one per unit: what state each is in, and where it is made. */
export function readControlRecipe (submodel: Element): Section[] {
  const tasks = children(field(submodel, 'Tasks'))
  const counted = new Map<string, number>()
  for (const task of tasks) {
    const state = valueOf(field(task, 'Status')) || 'Not started'
    counted.set(state, (counted.get(state) ?? 0) + 1)
  }
  const columns: [string, (task: Element) => Cell][] = [
    ['Unit', task => cell(String(Number(field(task, 'Index')?.value ?? 0) + 1), { hint: String(field(task, 'Unit')?.value ?? '') })],
    ['Status', task => cell(words(valueOf(field(task, 'Status'))), { chip: stateColour(valueOf(field(task, 'Status'))) })],
    ['Order line', task => cell(String(Number(field(task, 'OrderLine')?.value ?? 0) + 1))],
    ['Sampled', task => cell(String(field(task, 'Sampled')?.value) === 'true' ? 'yes' : '')],
    ['From slot', task => cell(valueOf(field(task, 'SourceSlot')))],
    ['Made by', task => cell(children(field(task, 'Bindings')).map(item => `${target(field(item, 'Role')?.value)}: ${target(field(item, 'Instance')?.value)}`).join(', '))],
    ['Planned start', task => cell(when(String(field(task, 'PlannedStart')?.value ?? '')))],
    ['Planned end', task => cell(when(String(field(task, 'PlannedEnd')?.value ?? '')))],
    ['Its id', task => cell(unitName(String(field(task, 'Unit')?.value ?? '')), { mono: true, hint: String(field(task, 'Unit')?.value ?? '') })],
  ]
  return filled([
    { title: 'About', facts: facts(submodel, ['Process', 'RecipeRevision']) },
    { title: `${tasks.length} tasks, one per unit`, shares: [...counted].map(([state, count]) => ({ label: words(state), count, colour: stateColour(state) })), columns: columns.map(([name]) => name), rows: tasks.map(task => columns.map(([, read]) => read(task))) },
  ])
}

/** What went wrong in an order: a record per task that failed, the open ones first. */
export function readDeviations (submodel: Element): Section[] {
  const records = children(field(submodel, 'Records')).toSorted((a, b) => Number(field(a, 'State')?.value === 'Closed') - Number(field(b, 'State')?.value === 'Closed'))
  return filled(records.map((item, i) => {
    const cause = field(item, 'Cause')
    const recovery = field(item, 'Recovery')
    const closure = field(item, 'Closure')
    const dated = (node: Element | undefined, names: string[]): string[] => names.filter(name => field(node, name)?.value).map(name => `${words(name.replace(/At$/, '')) || 'At'} ${when(String(field(node, name)!.value))}`)
    return {
      title: `${valueOf(field(item, 'State')) || 'Open'}: ${words(valueOf(field(cause, 'Capability'))) || 'a task'} failed (${i + 1} of ${records.length})`,
      facts: [
        { label: 'Raised', value: when(String(field(item, 'RaisedAt')?.value ?? '')) },
        ...facts(item, ['Unit', 'Concerns']), ...facts(cause, ['Node', 'Resource', 'CallStatus', 'Error', 'Message']),
      ].filter(fact => fact.value),
      rules: [
        { label: 'What did not hold', lines: [valueOf(field(cause, 'Check'))].filter(Boolean) },
        { label: 'How it is put right', lines: recovery ? [target(field(recovery, 'Process')?.value), ...list(field(recovery, 'Steps')), ...dated(recovery, ['PlannedAt', 'ApprovedAt', 'StartedAt', 'EndedAt']), valueOf(field(recovery, 'Result'))].filter(Boolean) : [] },
        { label: 'How it was closed', lines: closure ? [...dated(closure, ['At']), valueOf(field(closure, 'Reason')), valueOf(field(closure, 'ClosedWith')), ...list(field(closure, 'StillOpen')).map(text => `still open: ${text}`)].filter(Boolean) : [] },
      ],
    }
  }))
}

/** How the line was brought back for an order, the last time first. */
export function readRecoveries (submodel: Element): Section[] {
  const records = children(field(submodel, 'Records'))
  return filled(records.map((item, i) => {
    const said = (name: string): string => when(String(field(item, name)?.value ?? ''))
    return {
      title: `${valueOf(field(item, 'Result')) || 'Asked'} (${i + 1} of ${records.length})`,
      facts: ['RequestedAt', 'PlannedAt', 'ApprovedAt', 'StartedAt', 'EndedAt'].filter(name => field(item, name)?.value).map(name => ({ label: words(name.replace(/At$/, '')), value: said(name) })),
      rules: [
        { label: 'Units on the line', lines: children(field(item, 'Units')).map(unit => `${unitName(valueOf(field(unit, 'Unit')))}: ${target(field(unit, 'HeldBy')?.value) || 'no longer on the line'}`) },
        { label: 'Left as it was', lines: list(field(item, 'LeftOut')) },
        ...children(field(item, 'Parts')).map((part, n) => ({
          label: `Part ${n + 1}: ${words(valueOf(field(part, 'Result'))).toLowerCase()}`,
          lines: [valueOf(field(part, 'Unit')) ? `takes ${unitName(valueOf(field(part, 'Unit')))} off the line` : '', ...list(field(part, 'Steps'))].filter(Boolean),
        })),
        { label: 'Why', lines: list(field(item, 'Reasons')) },
      ],
    }
  }).toReversed())
}

/** Which resource can do which step of a process, and why another cannot. */
export function readEligibility (submodel: Element): Section[] {
  const yes = (item: Element): boolean => String(field(item, 'Eligible')?.value) === 'true'
  return filled([
    {
      title: 'Steps', columns: ['Step', 'Needs', 'Resource', 'Can do it', 'Why not'],
      rows: children(field(submodel, 'Steps')).map(item => [
        cell(valueOf(field(item, 'Step'))), cell(words(valueOf(field(item, 'Required')))), cell(target(field(item, 'Resource')?.value)),
        cell(yes(item) ? 'yes' : 'no', { chip: yes(item) ? 'success' : 'secondary' }), cell(list(field(item, 'Reasons')).join('; ')),
      ]),
    },
    { title: 'Who can take which role', columns: ['Role', 'Resources'], rows: children(field(submodel, 'Roles')).map(item => [cell(valueOf(field(item, 'Role'))), cell(list(field(item, 'Instances')).join(', '))]) },
  ])
}

export const readBatchInformation = (submodel: Element): Section[] => filled([{ title: 'About', facts: facts(submodel, ['ProductType', 'Quantity']) }])

/** What a batch is after: what holds for every unit at the end, what must hold on the way, and what is made as small or large as can be. */
export function readGoal (submodel: Element): Section[] {
  const about = (node: Element): string[] => {
    const trigger = field(node, 'Trigger')
    const time = plain(field(node, 'Time')?.value)
    return [...(trigger ? [`${lines(trigger).join(' and ')} → ${lines(field(node, 'Witness')).join(' and ')}`] : lines(node)), time ? `within ${time} s` : ''].filter(Boolean)
  }
  const metric = field(submodel, 'Metric')
  const objectives: Rule[] = children(metric).map(item => ({
    label: is(item, 'Minimize') || item.idShort === 'Minimize' ? 'As small as can be' : 'As large as can be',
    lines: [operandText(item), ...formulaArguments(operandFormula(item)).map(argument => `${argument.name}: ${argument.reads}, of ${argument.of}`)].filter(Boolean),
  }))
  return filled([{
    title: 'What it is after', rules: [
      { label: 'For', lines: children(field(submodel, 'Subjects')).map(item => `${label(item)}: ${target(item.value)}`) },
      { label: 'At the end', lines: lines(field(submodel, 'Condition')) },
      ...children(field(submodel, 'Constraints')).map(item => ({ label: words(label(item)), lines: about(item) })),
      ...children(field(submodel, 'Preferences')).map(item => ({ label: `Rather: ${words(label(item))}`, lines: about(item) })),
      ...objectives,
    ],
  }])
}
