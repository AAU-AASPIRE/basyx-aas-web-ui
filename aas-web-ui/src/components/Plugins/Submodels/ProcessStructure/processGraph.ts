// The process structures of a Process AAS (aas-model's execution model, section 17; plan D54, D77) read for a view: one
// ProcessStructures submodel with a flat ProcessStructure per way to make the product. Of each: its processes, where
// each comes from (the product's Bill of Process where it refines a step, else what the resources need), the resource
// type that runs it (its role's Type), and the edges with their guards. Laid out in lanes, one per resource type, and in
// columns by the order.

export const STRUCTURE = 'https://smartproductionlab.aau.dk/ProcessStructure'
export const PROCESS_STRUCTURES = 'https://smartproductionlab.aau.dk/ProcessStructures/1/0/Submodel'
export const PROCESS_STRUCTURE = `${STRUCTURE}/3/0` // one of them, a collection in the submodel

export type Origin = 'product' | 'resource'

export interface ProcessView {
  name: string
  title: string
  capability: string // the IRI's last segment
  role: string
  resourceType: string // the role's Type (an AAS id's last segment), else the role's name
  origin: Origin
  refines?: string
}

export interface EdgeView {
  name: string
  first: string
  second: string
  outcome?: string // the IRI's last segment
  condition?: string // the Guard's name
  relation?: Relation // which ends it orders, where the two may overlap; none: the second starts once the first ended
}

// StartToStart: the second starts once the first has begun; EndToEnd: it ends once the first has ended; Overlap: both.
export type Relation = 'StartToStart' | 'EndToEnd' | 'Overlap'

export interface ProcessGraph {
  processes: ProcessView[]
  edges: EdgeView[]
  lanes: string[] // resource types, as in a Gantt chart: by the column they start in, then the one they end in
}

export interface StructureView {
  name: string // its idShort
  title: string
  graph: ProcessGraph
}

type Element = Record<string, any>

const lastSegment = (value: string): string => value.split(/[#/]/).findLast(Boolean) ?? value

function semanticId (element: Element): string {
  return element?.semanticId?.keys?.[0]?.value ?? ''
}

function children (element: Element): Element[] {
  if (Array.isArray(element?.submodelElements)) {
    return element.submodelElements
  }
  if (element?.modelType === 'AnnotatedRelationshipElement') {
    return element.annotations ?? []
  }
  return Array.isArray(element?.value) ? element.value : []
}

function child (element: Element, id: string): Element | undefined {
  return children(element).find(c => semanticId(c) === id)
}

function keys (reference: Element | undefined): string[] {
  return (reference?.keys ?? []).map((k: Element) => String(k.value))
}

function title (element: Element): string {
  const shown = (element.displayName ?? []).find((d: Element) => d.language === 'en') ?? element.displayName?.[0]
  return shown?.text ?? element.idShort
}

function readProcess (element: Element, types: Map<string, string>): ProcessView {
  const capability = children(element)
    .flatMap(c => children(c))
    .find(c => c.modelType === 'Capability')
  const meaning = capability?.supplementalSemanticIds?.[0]?.keys?.[0]?.value ?? ''
  const binding = child(element, `${STRUCTURE}/Binding/1/0`)
  const role = keys(child(binding ?? {}, `${STRUCTURE}/Binding/Resource/1/0`)?.value).at(-1) ?? ''
  const refines = keys(child(element, `${STRUCTURE}/Refines/1/0`)?.value).at(-1)
  return {
    name: element.idShort,
    title: title(element),
    capability: meaning ? lastSegment(meaning) : '',
    role,
    resourceType: types.get(role) ?? (role || 'unbound'),
    origin: refines ? 'product' : 'resource',
    ...(refines ? { refines } : {}),
  }
}

function readEdge (element: Element): EdgeView {
  const outcome = keys(child(element, `${STRUCTURE}/Precedes/Outcome/1/0`)?.value)[0]
  const condition = keys(child(element, `${STRUCTURE}/Precedes/Condition/1/0`)?.value).at(-1)
  const relation = child(element, `${STRUCTURE}/Precedes/Relation/1/0`)?.value
  return {
    name: element.idShort,
    first: keys(element.first).at(-1) ?? '',
    second: keys(element.second).at(-1) ?? '',
    ...(outcome ? { outcome: lastSegment(outcome) } : {}),
    ...(condition ? { condition } : {}),
    ...(relation === 'StartToStart' || relation === 'EndToEnd' ? { relation } : {}),
  }
}

/** The edges as drawn: the two that let one process overlap another (its start and its end each after the other's) as one. */
export function drawnEdges (edges: EdgeView[]): EdgeView[] {
  const twin = (e: EdgeView, relation: Relation): EdgeView | undefined =>
    edges.find(o => o.first === e.first && o.second === e.second && o.relation === relation)
  return edges
    .filter(e => e.relation !== 'EndToEnd' || !twin(e, 'StartToStart'))
    .map(e => e.relation === 'StartToStart' && twin(e, 'EndToEnd') ? { ...e, relation: 'Overlap' } : e)
}

/** The structures of a ProcessStructures 1.0 submodel (its JSON), in its order; throws for another submodel or an empty one. */
export function readProcessStructures (submodel: Element): StructureView[] {
  if (semanticId(submodel) !== PROCESS_STRUCTURES) {
    throw new Error(`not a ProcessStructures 1.0: ${semanticId(submodel) || 'no semanticId'}`)
  }
  const structures = children(submodel).filter(e => semanticId(e) === PROCESS_STRUCTURE)
  if (structures.length === 0) {
    throw new Error('it holds no process structure')
  }
  return structures.map(e => ({ name: e.idShort, title: title(e), graph: readProcessGraph(e) }))
}

/** The graph of one ProcessStructure. */
export function readProcessGraph (structure: Element): ProcessGraph {
  const types = new Map<string, string>()
  for (const role of children(child(structure, `${STRUCTURE}/Roles/1/0`) ?? {})) {
    const type = keys(child(role, `${STRUCTURE}/Role/Type/1/0`)?.value)[0]
    types.set(role.idShort, type ? lastSegment(type) : role.idShort)
  }
  const processes = children(child(structure, `${STRUCTURE}/Processes/1/0`) ?? {}).map(e => readProcess(e, types))
  const edges = children(child(structure, `${STRUCTURE}/PrecedesSet/1/0`) ?? {})
    .filter(e => semanticId(e) === `${STRUCTURE}/Precedes/1/0`)
    .map(e => readEdge(e))
  const graph = { processes, edges, lanes: [...new Set(processes.map(p => p.resourceType))] }
  return { ...graph, lanes: ganttOrder(graph) }
}

/**
 * The lanes as in a Gantt chart: the one whose processes start earliest on top, then down the graph, so the work runs
 * from the top left to the bottom right. Lanes starting in one column: the one ending first on top; then the one whose
 * first process comes first in the submodel.
 */
export function ganttOrder (graph: ProcessGraph): string[] {
  const at = columns(graph)
  const span = new Map<string, { start: number, end: number }>()
  for (const p of graph.processes) {
    const column = at.get(p.name) ?? 0
    const seen = span.get(p.resourceType)
    span.set(p.resourceType, seen
      ? { start: Math.min(seen.start, column), end: Math.max(seen.end, column) }
      : { start: column, end: column })
  }
  const first = (lane: string): number => graph.processes.findIndex(p => p.resourceType === lane)
  return graph.lanes.toSorted((a, b) =>
    (span.get(a)!.start - span.get(b)!.start) || (span.get(a)!.end - span.get(b)!.end) || (first(a) - first(b)))
}

/** Each process's column: the length of the longest chain of edges before it (0 for one with none). */
export function columns (graph: ProcessGraph): Map<string, number> {
  const before = new Map<string, string[]>(graph.processes.map(p => [p.name, []]))
  for (const edge of graph.edges) {
    before.get(edge.second)?.push(edge.first)
  }
  const found = new Map<string, number>()
  const visiting = new Set<string>()
  const column = (name: string): number => {
    if (found.has(name)) {
      return found.get(name)!
    }
    if (visiting.has(name)) {
      return 0
    } // a cycle (graph.cycle): drawn, not laid out
    visiting.add(name)
    const value = Math.max(-1, ...(before.get(name) ?? []).filter(n => before.has(n)).map(n => column(n))) + 1
    visiting.delete(name)
    found.set(name, value)
    return value
  }
  for (const p of graph.processes) {
    column(p.name)
  }
  return found
}

export interface Placed {
  name: string
  x: number
  y: number
  lane: number
}

function mean (values: number[]): number | undefined {
  return values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined
}

/**
 * Where each process goes: its column across, its lane down (a lane as tall as its most crowded column). Within a lane's
 * column the processes are ordered by where their neighbours sit (the barycentre of the edges into them, then out of
 * them, a few sweeps each way), so that edges cross and overlap less.
 */
export function layout (graph: ProcessGraph, width = 260, height = 90): { placed: Placed[], laneTops: number[], laneHeights: number[] } {
  const at = columns(graph)
  const lane = new Map(graph.processes.map(p => [p.name, graph.lanes.indexOf(p.resourceType)]))
  const groups = new Map<string, string[]>() // lane|column -> processes, in their order
  for (const p of graph.processes) {
    const key = `${lane.get(p.name)}|${at.get(p.name)}`
    groups.set(key, [...(groups.get(key) ?? []), p.name])
  }
  const laneRows = graph.lanes.map((_, i) =>
    Math.max(1, ...[...groups].filter(([key]) => key.startsWith(`${i}|`)).map(([, names]) => names.length)))
  const laneTops: number[] = []
  let top = 0
  for (const n of laneRows) {
    laneTops.push(top)
    top += n * height
  }
  const into = new Map<string, string[]>()
  const outOf = new Map<string, string[]>()
  for (const e of graph.edges) {
    into.set(e.second, [...(into.get(e.second) ?? []), e.first])
    outOf.set(e.first, [...(outOf.get(e.first) ?? []), e.second])
  }
  const y = new Map<string, number>()
  const place = (): void => {
    for (const [key, names] of groups) {
      const laneIndex = Number(key.split('|', 1)[0])
      for (const [row, name] of names.entries()) {
        y.set(name, laneTops[laneIndex]! + row * height)
      }
    }
  }
  place()
  const order = [...groups.keys()].toSorted((a, b) => Number(a.split('|', 2)[1]) - Number(b.split('|', 2)[1]))
  for (let sweep = 0; sweep < 4; sweep++) {
    const forward = sweep % 2 === 0
    for (const key of forward ? order : order.toReversed()) {
      const names = groups.get(key)!
      const centre = (name: string): number =>
        mean((forward ? into : outOf).get(name)?.map(n => y.get(n)!) ?? [])
        ?? mean((forward ? outOf : into).get(name)?.map(n => y.get(n)!) ?? []) ?? y.get(name)!
      groups.set(key, names.toSorted((a, b) => centre(a) - centre(b)))
      place()
    }
  }
  const placed = graph.processes.map(p => ({ name: p.name, x: at.get(p.name)! * width, y: y.get(p.name)!, lane: lane.get(p.name)! }))
  return { placed, laneTops, laneHeights: laneRows.map(n => n * height) }
}

// Distinguishable on light and dark backgrounds; a lane's colour is its index's.
export const LANE_COLOURS = ['#1f77b4', '#d95f02', '#2ca02c', '#7570b3', '#e7298a', '#8c564b', '#17becf', '#bcbd22']

export function laneColour (lane: number): string {
  return LANE_COLOURS[lane % LANE_COLOURS.length]!
}
