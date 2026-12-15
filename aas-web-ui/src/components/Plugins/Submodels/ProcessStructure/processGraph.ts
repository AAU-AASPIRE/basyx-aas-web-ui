// The flat ProcessStructure 2.0 (aas-model's execution model, section 17; plan D54) read for a view: its processes, where
// each comes from (the product's Bill of Process where it refines a step, else what the resources need), the resource
// type that runs it (its role's Type), and the edges with their guards. Laid out in lanes, one per resource type, and in
// columns by the order.

export const STRUCTURE = 'https://smartproductionlab.aau.dk/ProcessStructure'
export const PROCESS_STRUCTURE = `${STRUCTURE}/2/0/Submodel`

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
}

export interface ProcessGraph {
  processes: ProcessView[]
  edges: EdgeView[]
  lanes: string[] // resource types, in the order their first process appears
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
  return {
    name: element.idShort,
    first: keys(element.first).at(-1) ?? '',
    second: keys(element.second).at(-1) ?? '',
    ...(outcome ? { outcome: lastSegment(outcome) } : {}),
    ...(condition ? { condition } : {}),
  }
}

/** The graph of a ProcessStructure 2.0 submodel (its JSON); throws for another submodel. */
export function readProcessGraph (submodel: Element): ProcessGraph {
  if (semanticId(submodel) !== PROCESS_STRUCTURE) {
    throw new Error(`not a ProcessStructure 2.0 (flat): ${semanticId(submodel) || 'no semanticId'}`)
  }
  const types = new Map<string, string>()
  for (const role of children(child(submodel, `${STRUCTURE}/Roles/1/0`) ?? {})) {
    const type = keys(child(role, `${STRUCTURE}/Role/Type/1/0`)?.value)[0]
    types.set(role.idShort, type ? lastSegment(type) : role.idShort)
  }
  const processes = children(child(submodel, `${STRUCTURE}/Processes/1/0`) ?? {}).map(e => readProcess(e, types))
  const edges = children(child(submodel, `${STRUCTURE}/PrecedesSet/1/0`) ?? {})
    .filter(e => semanticId(e) === `${STRUCTURE}/Precedes/1/0`)
    .map(e => readEdge(e))
  return { processes, edges, lanes: [...new Set(processes.map(p => p.resourceType))] }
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

/** Where each process goes: its column across, its lane down (a lane as tall as its most crowded column). */
export function layout (graph: ProcessGraph, width = 220, height = 90): { placed: Placed[], laneTops: number[], laneHeights: number[] } {
  const at = columns(graph)
  const rows = new Map<string, number>()
  const used = new Map<string, number>()
  for (const p of graph.processes) {
    const key = `${p.resourceType}|${at.get(p.name)}`
    rows.set(p.name, used.get(key) ?? 0)
    used.set(key, (used.get(key) ?? 0) + 1)
  }
  const laneRows = graph.lanes.map(lane =>
    Math.max(1, ...graph.processes.filter(p => p.resourceType === lane).map(p => rows.get(p.name)! + 1)))
  const laneTops: number[] = []
  let top = 0
  for (const n of laneRows) {
    laneTops.push(top)
    top += n * height
  }
  const placed = graph.processes.map(p => {
    const lane = graph.lanes.indexOf(p.resourceType)
    return { name: p.name, x: at.get(p.name)! * width, y: laneTops[lane]! + rows.get(p.name)! * height, lane }
  })
  return { placed, laneTops, laneHeights: laneRows.map(n => n * height) }
}

// Distinguishable on light and dark backgrounds; a lane's colour is its index's.
export const LANE_COLOURS = ['#1f77b4', '#d95f02', '#2ca02c', '#7570b3', '#e7298a', '#8c564b', '#17becf', '#bcbd22']

export function laneColour (lane: number): string {
  return LANE_COLOURS[lane % LANE_COLOURS.length]!
}
