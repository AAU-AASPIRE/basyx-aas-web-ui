import { describe, expect, it } from 'vitest'
import slice from './fillingSlice.fixture.json'
import { columns, layout, readProcessGraph, STRUCTURE } from './processGraph'

// The filling slice as aas-model writes it (examples/aas/Vial2mLFillingSliceAAS.json, its ProcessStructure).

describe('the flat ProcessStructure read for the view', () => {
  const graph = readProcessGraph(slice)

  it('has every process with its capability and the resource type that runs it', () => {
    expect(graph.processes).toHaveLength(14)
    const filling = graph.processes.find(p => p.name === 'Filling')!
    expect(filling).toMatchObject({ capability: 'Filling', role: 'FillingModule', resourceType: 'Module', origin: 'resource' })
    expect(graph.processes.find(p => p.name === 'MoveToModule')!.resourceType).toBe('PlanarShuttle')
    expect(graph.lanes).toEqual(['PlanarShuttle', 'Module', 'UnloadingStation', 'RejectionStation'])
  })

  it('reads the guards on the edges out of Filling', () => {
    const guarded = graph.edges.filter(e => e.outcome).map(e => [e.second, e.outcome])
    expect(guarded).toEqual(expect.arrayContaining([['MoveToUnloading', 'InTolerance'], ['MoveToRejection', 'OutOfTolerance']]))
    expect(graph.edges.filter(e => !e.outcome)).toHaveLength(12)
  })

  it('marks a process that refines a product step as the product\'s', () => {
    const copy = structuredClone(slice) as any
    const processes = copy.submodelElements.find((e: any) => e.idShort === 'Processes')
    processes.value.find((p: any) => p.idShort === 'Filling').value.push({
      idShort: 'Refines', modelType: 'ReferenceElement',
      semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `${STRUCTURE}/Refines/1/0` }] },
      value: { type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:seq' }, { type: 'SubmodelElementCollection', value: 'Steps' }, { type: 'SubmodelElementCollection', value: 'Step_0000' }] },
    })
    const filling = readProcessGraph(copy).processes.find(p => p.name === 'Filling')!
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
    expect(filling.lane).toBe(1)
    const lanes = new Set(placed.map(p => `${p.x},${p.y}`))
    expect(lanes.size).toBe(placed.length) // no two in one place
  })

  it('refuses a submodel that is not the flat ProcessStructure', () => {
    expect(() => readProcessGraph({ semanticId: { keys: [{ value: `${STRUCTURE}/1/0/Submodel` }] } })).toThrow('2.0')
  })
})
