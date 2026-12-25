import { describe, expect, it } from 'vitest'
import slice from './fillingSlice.fixture.json'
import { columns, drawnEdges, ganttOrder, layout, PROCESS_STRUCTURES, readProcessStructures, STRUCTURE } from './processGraph'

// The filling slice as aas-model writes it (examples/aas/Vial2mLFillingSlice.json, its ProcessStructures).

describe('the flat ProcessStructure read for the view', () => {
  const [main] = readProcessStructures(slice)
  const graph = main!.graph

  it('has every process with its capability and the resource type that runs it', () => {
    expect(graph.processes).toHaveLength(14)
    const filling = graph.processes.find(p => p.name === 'Filling')!
    expect(filling).toMatchObject({ capability: 'Filling', role: 'FillingModule', resourceType: 'Module', origin: 'resource' })
    expect(graph.processes.find(p => p.name === 'MoveToModule')!.resourceType).toBe('PlanarShuttle')
    expect(graph.lanes).toEqual(['Module', 'PlanarShuttle', 'UnloadingModule', 'RejectionStation'])
  })

  it('orders the lanes as a Gantt chart: by the column they start in, then the one they end in', () => {
    const at = columns(graph)
    const span = (lane: string): number[] => graph.processes.filter(p => p.resourceType === lane).map(p => at.get(p.name)!)
    const starts = graph.lanes.map(lane => Math.min(...span(lane)))
    expect(starts).toEqual(starts.toSorted((a, b) => a - b))
    expect(Math.max(...span('Module'))).toBeLessThan(Math.max(...span('PlanarShuttle'))) // both start in column 0
    expect(ganttOrder({ ...graph, lanes: graph.lanes.toReversed() })).toEqual(graph.lanes) // whatever order they came in
  })

  it('reads the guards on the edges out of Filling', () => {
    const guarded = graph.edges.filter(e => e.outcome).map(e => [e.second, e.outcome])
    expect(guarded).toEqual(expect.arrayContaining([['MoveToUnloading', 'InTolerance'], ['MoveToRejection', 'OutOfTolerance']]))
    expect(graph.edges.filter(e => !e.outcome)).toHaveLength(12)
  })

  it('reads which ends an edge orders, and draws the two of an overlap as one', () => {
    const copy = structuredClone(slice) as any
    const precedes = copy.submodelElements[0].value.find((e: any) => e.idShort === 'Precedes')
    const plain = precedes.value.find((e: any) => e.modelType === 'RelationshipElement')
    const timed = (relation: string): any => ({
      ...plain, idShort: `${plain.idShort}_${relation}`, modelType: 'AnnotatedRelationshipElement',
      annotations: [{
        idShort: 'Relation', modelType: 'Property', valueType: 'xs:string', value: relation,
        semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `${STRUCTURE}/Precedes/Relation/1/0` }] },
      }],
    })
    precedes.value.splice(precedes.value.indexOf(plain), 1, timed('StartToStart'), timed('EndToEnd'))
    const { edges } = readProcessStructures(copy)[0]!.graph
    expect(edges.map(e => e.relation).filter(Boolean)).toEqual(['StartToStart', 'EndToEnd'])
    const drawn = drawnEdges(edges)
    expect(drawn).toHaveLength(graph.edges.length)
    expect(drawn.filter(e => e.relation)).toMatchObject([{ relation: 'Overlap' }])
    expect(drawnEdges(edges.filter(e => e.relation !== 'StartToStart')).filter(e => e.relation)).toMatchObject([{ relation: 'EndToEnd' }])
    expect(drawnEdges(graph.edges)).toEqual(graph.edges)
  })

  it('marks a process that refines a product step as the product\'s', () => {
    const copy = structuredClone(slice) as any
    const processes = copy.submodelElements[0].value.find((e: any) => e.idShort === 'Processes')
    processes.value.find((p: any) => p.idShort === 'Filling').value.push({
      idShort: 'Refines', modelType: 'ReferenceElement',
      semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `${STRUCTURE}/Refines/1/0` }] },
      value: { type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:seq' }, { type: 'SubmodelElementCollection', value: 'Steps' }, { type: 'SubmodelElementCollection', value: 'Step_0000' }] },
    })
    const filling = readProcessStructures(copy)[0]!.graph.processes.find(p => p.name === 'Filling')!
    expect(filling).toMatchObject({ origin: 'product', refines: 'Step_0000' })
  })

  it('places a process after everything before it, in its resource type\'s lane', () => {
    const at = columns(graph)
    expect(at.get('OccupyShuttle')).toBe(0)
    expect(at.get('OccupyModule')).toBe(0)
    expect(at.get('Filling')).toBe(2)
    expect(at.get('ReleaseShuttle')).toBeGreaterThan(at.get('OccupyUnloading')!)
    const { placed } = layout(graph)
    const filling = placed.find(p => p.name === 'Filling')!
    expect(filling.lane).toBe(0)
    const lanes = new Set(placed.map(p => `${p.x},${p.y}`))
    expect(lanes.size).toBe(placed.length) // no two in one place
  })

  it('reads every structure of the submodel, each by its name', () => {
    const copy = structuredClone(slice) as any
    copy.submodelElements.push({ ...copy.submodelElements[0], idShort: 'TwoFillers' })
    expect(readProcessStructures(copy).map(s => [s.name, s.graph.processes.length])).toEqual([['Main', 14], ['TwoFillers', 14]])
  })

  it('refuses a submodel that is not a ProcessStructures or holds none', () => {
    expect(() => readProcessStructures({ semanticId: { keys: [{ value: `${STRUCTURE}/2/0/Submodel` }] } })).toThrow('1.0')
    expect(() => readProcessStructures({ semanticId: { keys: [{ value: PROCESS_STRUCTURES }] }, submodelElements: [] })).toThrow('no process structure')
  })
})
