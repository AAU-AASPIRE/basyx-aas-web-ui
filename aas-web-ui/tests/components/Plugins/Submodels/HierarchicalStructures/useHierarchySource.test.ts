// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useHierarchySource } from '@/components/Plugins/Submodels/HierarchicalStructures/useHierarchySource'
import { asset, structure } from './submodels'

const server = vi.hoisted(() => ({ documents: {} as Record<string, any>, references: {} as Record<string, string[]>, asked: [] as string[], pages: [] as any[] }))
vi.mock('@/composables/Client/AASDiscoveryClient', () => ({ useAASDiscoveryClient: () => ({ getAasId: async (id: string) => server.references[`aas:${id}`] ? `aas:${id}` : '' }) }))
vi.mock('@/composables/Client/AASRepositoryClient', () => ({ useAASRepositoryClient: () => ({
  getAasEndpointById: (id: string) => `shell/${id}`,
  getSubmodelRefsById: async (id: string) => server.references[id]!.map(value => ({ keys: [{ type: 'Submodel', value }] })),
}) }))
vi.mock('@/composables/Client/SMRepositoryClient', () => ({ useSMRepositoryClient: () => ({ getSmEndpointById: (id: string) => `sm/${id}` }) }))
vi.mock('@/composables/RequestHandling', () => ({ useRequestHandling: () => ({ getRequest: async (path: string) => {
  server.asked.push(path)
  if (path.startsWith('http')) {
    return { success: true, data: path.includes(btoa('https://admin-shell.io/idta/HierarchicalStructures/1/1/Submodel').replace(/=+$/, '')) ? server.pages.shift() : { result: [] } }
  }
  return server.documents[path] ? { success: true, data: server.documents[path] } : { success: false, status: 404 }
} }) }))
vi.mock('@/composables/UrlUtils', () => ({ useUrlUtils: () => ({ getBlobUrl: async (path: string) => `blob:${path}` }) }))
vi.mock('@/composables/AAS/SMHandling', () => ({ useSMHandling: () => ({ setData: async (submodel: any) => submodel }) }))
vi.mock('@/store/InfrastructureStore', () => ({ useInfrastructureStore: () => ({ getSubmodelRepoURL: 'http://server/submodels' }) }))

const module = structure('Module', 'OneDown', [{ name: 'Pump' }])
const shell = `aas:${asset('Module')}`

beforeEach(() => {
  server.documents = {
    [`sm/${module.id}`]: module,
    'sm/urn:nameplate': { id: 'urn:nameplate', submodelElements: [] },
    [`shell/${shell}`]: { id: shell, assetInformation: { defaultThumbnail: { path: '/pump.png' } } },
  }
  server.references = { [shell]: ['urn:nameplate', module.id] }
  server.asked = []
  server.pages = []
  URL.revokeObjectURL = vi.fn()
})

describe('useHierarchySource', () => {
  it('finds a hierarchy in the AAS of the asset, and asks once', async () => {
    const { hierarchyOf } = useHierarchySource()
    const part = { assetId: asset('Module'), submodelId: '' }
    expect((await hierarchyOf(part))?.parts.map(item => item.name)).toEqual(['Pump'])
    const asked = server.asked.length
    await hierarchyOf(part)
    expect(server.asked).toHaveLength(asked)
  })

  it('reads the submodel a node names, without looking for the AAS', async () => {
    const found = await useHierarchySource().hierarchyOf({ assetId: 'urn:unknown', submodelId: module.id })
    expect(found?.assetId).toBe(asset('Module'))
    expect(server.asked).toEqual([`sm/${module.id}`])
  })

  it('finds nothing of an asset without an AAS', async () => {
    const { hierarchyOf, pictureOf, modelOf } = useHierarchySource()
    expect(await Promise.all([hierarchyOf({ assetId: 'urn:unknown', submodelId: '' }), pictureOf('urn:unknown'), modelOf('urn:unknown')])).toEqual([null, '', null])
  })

  it('gives the thumbnail as the picture and lets go of it', async () => {
    const { pictureOf, close } = useHierarchySource()
    const url = await pictureOf(asset('Module'))
    expect(url).toBe(`blob:shell/${shell}/asset-information/thumbnail`)
    close()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url)
  })

  it('finds who names an asset as a part, over all pages', async () => {
    server.pages = [{ result: [module], paging_metadata: { cursor: 'next' } }, { result: [structure('Line', 'OneDown', [{ name: 'Module' }]), structure('Pump', 'OneUp', [{ name: 'Module' }])] }]
    expect(await useHierarchySource().namedBy(asset('Module'))).toEqual([asset('Line')])
  })
})
