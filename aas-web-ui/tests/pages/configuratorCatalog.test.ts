import { describe, expect, it, vi } from 'vitest'
import { shellKind } from '../../src/pages/modules/Production/configure/model'
import { useRepository } from '../../src/pages/modules/Production/configure/useRepository'
import { uuid } from '../../src/pages/modules/Production/configure/uuid'
import { base64Encode } from '../../src/utils/EncodeDecodeUtils'

const HS = 'https://admin-shell.io/idta/HierarchicalStructures/1/1/Submodel'
const VARIABLES = 'https://smartproductionlab.aau.dk/submodels/Variables/1/0'
const ref = (id: string) => ({ type: 'ModelReference', keys: [{ type: 'Submodel', value: id }] })
const shell = (id: string, type: string, submodels: string[]) => ({ id, idShort: id, assetInformation: { assetKind: 'Instance', assetType: type }, submodels: submodels.map(id => ref(id)) })
const SHELLS = [
  shell('A', 'https://smartproductionlab.aau.dk/Resource/Module', ['A/HS', 'A/Variables', 'A/AID']),
  shell('B', 'https://smartproductionlab.aau.dk/Resource/System', ['B/HS']),
  shell('P', 'https://smartproductionlab.aau.dk/Product', ['P/HS']),
]
const DESCRIPTORS = [
  { id: 'A/HS', idShort: 'HierarchicalStructures', semanticId: { keys: [{ value: HS }] } },
  { id: 'B/HS', idShort: 'HierarchicalStructures', semanticId: { keys: [{ value: HS }] } },
  { id: 'P/HS', idShort: 'HierarchicalStructures', semanticId: { keys: [{ value: HS }] } },
  { id: 'A/Variables', idShort: 'Variables', semanticId: { keys: [{ value: VARIABLES }] } },
  { id: 'A/AID', idShort: 'AssetInterfacesDescription', semanticId: { keys: [{ value: 'https://admin-shell.io/idta/AssetInterfacesDescription/1/0/Submodel' }] } },
]
const hs = (id: string) => ({ modelType: 'Submodel', id, idShort: 'HierarchicalStructures', semanticId: { keys: [{ value: HS }] }, submodelElements: [] })
const COORDINATES = { idShort: 'Coordinates', modelType: 'SubmodelElementCollection', value: [{ idShort: 'ModuleBase', modelType: 'SubmodelElementCollection', value: [] }] }

const asked = vi.hoisted(() => [] as string[])
vi.mock('@/store/EnvironmentStore', () => ({ useEnvStore: () => ({ getAllowEditing: true, getAllowUploading: true }) }))
vi.mock('@/store/InfrastructureStore', () => ({ useInfrastructureStore: () => ({ getSelectedInfrastructure: { id: 'one', template: 'full' }, getAASRepoURL: 'http://repo/shells', getSubmodelRepoURL: 'http://repo/submodels' }) }))
vi.mock('@/composables/Client/SMRegistryClient', () => ({ useSMRegistryClient: () => ({ fetchSmDescriptorList: async () => DESCRIPTORS }) }))
vi.mock('@/composables/Client/AASRepositoryClient', () => ({ useAASRepositoryClient: () => ({ getAasEndpointById: (id: string) => `http://repo/shells/${id}` }) }))
vi.mock('@/composables/Client/SMRepositoryClient', () => ({ useSMRepositoryClient: () => ({ getSmEndpointById: (id: string) => `http://repo/submodels/${id}` }) }))
vi.mock('@/composables/RequestHandling', () => ({ useRequestHandling: () => ({ getRequest: async (path: string) => {
  asked.push(path)
  const ok = (data: any) => ({ success: true, status: 200, data })
  if (path.startsWith('http://repo/shells?')) {
    return ok({ result: SHELLS })
  }
  if (path.startsWith('http://repo/submodels?') && path.includes(`semanticId=${base64Encode(HS)}`)) {
    return ok({ result: ['A/HS', 'B/HS', 'P/HS'].map(id => hs(id)) })
  }
  if (path === 'http://repo/submodels/A/Variables/submodel-elements/Measurements.Coordinates') {
    return ok(COORDINATES)
  }
  if (/^http:\/\/repo\/submodels\/[A-Z]\/HS$/.test(path)) {
    return ok(hs(path.slice('http://repo/submodels/'.length)))
  }
  return { success: false, status: 404 }
} }) }))

describe('Reading the catalog by part and by kind', () => {
  it('tells an AAS\'s kind from its shell', () => {
    expect(SHELLS.map(item => shellKind(item))).toEqual(['Module', 'System', 'Product'])
    expect(shellKind({ assetInformation: { assetType: 'https://smartproductionlab.aau.dk/Resource/Component/LinearAxis' } })).toBe('Component')
    expect(shellKind({ assetInformation: { assetType: 'ProductionOrder' } })).toBe('Order')
  })

  it('takes a kind below Module or System for that kind, and a resource\'s Type AAS for none', () => {
    const shell = (assetType: string, assetKind = 'Instance') => ({ assetInformation: { assetType, assetKind } })
    expect(shellKind(shell('https://smartproductionlab.aau.dk/Resource/Module/CappingModule'))).toBe('Module')
    expect(shellKind(shell('https://smartproductionlab.aau.dk/Resource/System/FillingLine'))).toBe('System')
    expect(shellKind(shell('https://smartproductionlab.aau.dk/Resource/Component/Shuttle/PlanarShuttle'))).toBe('Component')
    expect(shellKind(shell('https://smartproductionlab.aau.dk/Resource/Module/CappingModule', 'Type'))).toBe('Other')
    expect(shellKind(shell('https://smartproductionlab.aau.dk/Resource/ModuleLike'))).toBe('Other')
    expect(shellKind(shell('https://smartproductionlab.aau.dk/Product/VialProduct', 'Type'))).toBe('Product')
  })

  it('reads whole submodels once for all AASs by their semanticId and of the Variables only the coordinates', async () => {
    asked.length = 0
    const { models, interfaces, failures } = await useRepository().overview({ HierarchicalStructures: '', Variables: 'Measurements.Coordinates' })
    expect(failures).toEqual([])
    expect(models.map(model => model.submodels.map(sm => sm.idShort))).toEqual([['HierarchicalStructures', 'Variables'], ['HierarchicalStructures'], ['HierarchicalStructures']])
    expect(models.every(model => model.partial)).toBe(true)
    const variables = models[0]!.submodels[1]!
    expect(variables.semanticId.keys[0].value).toBe(VARIABLES)
    expect(variables.submodelElements[0].idShort).toBe('Measurements')
    expect(variables.submodelElements[0].value[0]).toEqual(COORDINATES)
    expect(interfaces).toEqual({ A: 'A/AID' })
    // the shells, one listing of the hierarchies, the coordinates: nothing else (no AID, no whole Variables)
    expect(asked).toHaveLength(3)
  })

  it('loads only the AASs of the kinds a section shows, each whole but for its interfaces', async () => {
    asked.length = 0
    const { models } = await useRepository().catalog({ kinds: ['System', 'Product'] })
    expect(models.map(model => model.shell.id)).toEqual(['B', 'P'])
    expect(asked.filter(path => path.includes('/A/'))).toEqual([])
  })
})

describe('Configurator: ids over plain http', () => {
  it('makes a version 4 UUID where crypto.randomUUID is missing (no secure context)', () => {
    const randomUUID = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    try {
      const made = [uuid(), uuid()]
      expect(made[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(made[0]).not.toBe(made[1])
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: randomUUID, configurable: true })
    }
  })
})
