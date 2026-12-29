import { type Cell, cell, children, type Element, field, filled, is, label, lines, path, plain, type Rule, type Section, short, target, valueOf, words } from './terms'

/** The Variables and Parameters of an AAS, read for their view: its places, what it knows of its state, its time series, its values. */
export interface Frame { name: string, relativeTo: string, x: number, y: number, z: number, roll: number, pitch: number, yaw: number }
export interface Placed { name: string, x: number, y: number, yaw: number }
/** The places given from one common frame, seen from above, in its axes. */
export interface Plan { from: string, places: Placed[] }

const number = (node: Element | undefined, name: string): number => Number(field(node, name)?.value ?? Number.NaN)
const isFrame = (node: Element): boolean => ['X', 'Y', 'Z'].every(name => field(node, name) !== undefined)
const isSeries = (node: Element): boolean => field(node, 'Metadata') !== undefined && field(node, 'Segments') !== undefined

/** Every element below a node that a test holds for, with the names of the groups it is in; it is not looked into further. */
function gather (node: Element, holds: (item: Element) => boolean, groups: string[] = []): { item: Element, groups: string[] }[] {
  return children(node).flatMap(item => holds(item) ? [{ item, groups }] : gather(item, holds, [...groups, item.idShort ?? '']))
}

/** The coordinates of a submodel: each a place given from another (``RelativeTo``), in mm and degrees. */
export function readFrames (submodel: Element): Frame[] {
  return gather(submodel, isFrame).map(({ item }) => ({
    name: item.idShort ?? '',
    relativeTo: target(field(item, 'RelativeTo')?.value),
    x: number(item, 'X'), y: number(item, 'Y'), z: number(item, 'Z'),
    roll: number(item, 'Roll') || 0, pitch: number(item, 'Pitch') || 0, yaw: number(item, 'Yaw') || 0,
  }))
}

/**
 * The frames seen from above, each group in the axes of the frame it all goes back to: a frame of this submodel is followed to the
 * one it is given from, turned by that one's yaw. A place whose numbers are missing, or that goes round in a circle, is left out.
 */
export function plans (frames: Frame[]): Plan[] {
  const byName = new Map(frames.map(frame => [frame.name, frame]))
  function place (frame: Frame, seen: Set<string>): { from: string, x: number, y: number, yaw: number } | undefined {
    if (seen.has(frame.name) || Number.isNaN(frame.x) || Number.isNaN(frame.y)) {
      return undefined
    }
    const parent = byName.get(frame.relativeTo)
    if (!parent || parent === frame) {
      return { from: frame.relativeTo, x: frame.x, y: frame.y, yaw: frame.yaw }
    }
    const base = place(parent, new Set([...seen, frame.name]))
    if (!base) {
      return undefined
    }
    const turn = base.yaw * Math.PI / 180
    return {
      from: base.from,
      x: base.x + frame.x * Math.cos(turn) - frame.y * Math.sin(turn),
      y: base.y + frame.x * Math.sin(turn) + frame.y * Math.cos(turn),
      yaw: base.yaw + frame.yaw,
    }
  }
  const found = new Map<string, Placed[]>()
  for (const frame of frames) {
    const { from, ...where } = place(frame, new Set()) ?? {}
    if (from !== undefined) {
      found.set(from, [...(found.get(from) ?? []), { name: frame.name, ...where } as Placed])
    }
  }
  return [...found].map(([from, places]) => ({ from, places }))
}

const stated = (node: Element): boolean => is(node, 'state/StateVariable')
function initial (node: Element): string {
  const value = plain(field(node, 'Initial')?.value)
  return /^https?:/.test(value) ? short(value) : value
}

function knowledge (submodel: Element): Section[] {
  const group = field(submodel, 'Knowledge')
  const variables = children(group).filter(item => stated(item))
  const store = field(group, 'Target')
  const derived: Rule[] = variables.filter(item => field(item, 'Derivation')).map(item => ({ label: `${words(item.idShort)} holds when`, lines: lines(field(field(item, 'Derivation'), 'Holds')) }))
  const moves: Rule[] = ['Processes', 'Events'].flatMap(name => children(field(group, name))).flatMap(item => [
    { label: `${label(item)}, while`, lines: lines(field(item, 'Condition')) }, { label: `${label(item)} changes`, lines: lines(field(item, 'Effects')) },
  ])
  return [{
    title: 'What is known of its state',
    note: store ? `Kept in the state store at ${valueOf(field(store, 'Endpoint'))}; here is only what each is and starts as.` : 'What each is and starts as.',
    columns: ['State', 'Kind', 'Starts as', 'Of', 'Meaning'],
    rows: variables.map(item => [
      cell(words(item.idShort)),
      cell([valueOf(field(item, 'ValueType')), field(item, 'Cardinality')?.value === 'single' ? '' : valueOf(field(item, 'Cardinality'))].filter(Boolean).join(', ')),
      cell(initial(item) || (field(item, 'Derivation') ? 'worked out' : '—')),
      cell(target(field(item, 'Subject')?.value)),
      cell(short(item.supplementalSemanticIds?.[0]?.keys?.[0]?.value ?? ''), { hint: item.supplementalSemanticIds?.[0]?.keys?.[0]?.value }),
    ]),
  }, { title: 'What follows from it', rules: [...derived, ...moves] }]
}

function learned (submodel: Element): Section[] {
  const rows = children(field(submodel, 'LearnedVariables')).map(item => {
    const quantile = (name: string): string => plain(field(field(item, 'Quantiles'), name)?.value)
    return [
      cell(words(item.idShort ?? '')), cell(quantile('P50')), cell([quantile('P05'), quantile('P95')].filter(Boolean).join(' – ')),
      cell({ Duration: 'seconds', Difference: 'seconds added to the formula', Ratio: 'times the formula' }[String(field(item, 'Residual')?.value)] ?? ''), cell(valueOf(field(item, 'Count'))),
    ]
  })
  return [{ title: 'How long it takes, learned from its runs', columns: ['Capability', 'Median', '5 – 95 %', 'In', 'Runs'], rows }]
}

function series (submodel: Element): Section[] {
  const rows = gather(submodel, isSeries).map(({ item, groups }): Cell[] => {
    const segment = children(field(item, 'Segments'))[0]
    return [
      cell(valueOf(field(field(item, 'Metadata'), 'Name')) || words(item.idShort ?? '')), cell(groups.map(name => words(name)).join(' / ')),
      cell(children(field(field(item, 'Metadata'), 'Record')).map(column => column.idShort).filter(name => name !== 'Time').join(', ')),
      cell(valueOf(field(segment, 'Endpoint')).replace(/\/api\/.*$/, ''), { mono: true, hint: String(field(segment, 'Query')?.value ?? '') }),
    ]
  })
  return [{ title: 'What is recorded over time', note: 'A series opens in its own chart when it is selected in the tree.', columns: ['Series', 'Group', 'Columns', 'Kept at'], rows }]
}

const degrees = (value: number): string => value ? `${plain(value)}°` : ''
export function readVariables (submodel: Element): Section[] {
  const single = children(submodel).filter(item => ['Property', 'Range'].includes(item.modelType)).map(item => ({ label: words(item.idShort), value: valueOf(item) || '—' }))
  return filled([
    { title: 'Values now', facts: single },
    {
      title: 'Places', note: 'In mm, each from the place named; turned about z unless said otherwise.', columns: ['Place', 'From', 'x', 'y', 'z', 'Turned'],
      rows: readFrames(submodel).map(frame => [cell(words(frame.name)), cell(words(frame.relativeTo)), ...[frame.x, frame.y, frame.z].map(value => cell(Number.isNaN(value) ? '—' : plain(value))),
        cell([degrees(frame.yaw), frame.roll ? `roll ${degrees(frame.roll)}` : '', frame.pitch ? `pitch ${degrees(frame.pitch)}` : ''].filter(Boolean).join(', '))]),
    },
    ...knowledge(submodel), ...learned(submodel), ...series(submodel),
  ])
}

/** The Parameters of an AAS: each a value with its unit, a limit, or a group of them; a small group of bare values (a point) is one row. */
export function readParameters (submodel: Element): Section[] {
  const bare = (item: Element): boolean => item.modelType === 'Property' && children(item).length === 0
  function rows (node: Element, above: string[]): Cell[][] {
    return children(node).flatMap((item, i) => {
      const inner = children(item)
      const value = field(item, 'Value') ?? field(item, 'parameter')
      const name = [...above, words(item.idShort ?? '') || String(i + 1)]
      if (value || inner.length === 0) {
        const text = [valueOf(value ?? item), valueOf(field(item, 'Unit'))].filter(Boolean).join(' ')
        return [[cell(name.join(' / ')), cell(text || '—', { hint: value?.modelType === 'ReferenceElement' ? path(value.value) : undefined })]]
      }
      if (!item.idShort && inner.length <= 4 && inner.every(part => bare(part))) {
        return [[cell(name.join(' / ')), cell(inner.map(part => `${words(part.idShort ?? '')} ${valueOf(part)}`.trim()).join(', '))]]
      }
      return rows(item, name)
    })
  }
  return filled([{ title: 'Values', columns: ['Parameter', 'Value'], rows: rows(submodel, []) }])
}
