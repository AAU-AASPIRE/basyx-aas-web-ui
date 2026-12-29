// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { SubmodelElementLike } from '../shared/types'
import type { Hierarchy, HierarchyPart } from './hierarchy'
import { useSMHandling } from '@/composables/AAS/SMHandling'
import { useAASDiscoveryClient } from '@/composables/Client/AASDiscoveryClient'
import { useAASRepositoryClient } from '@/composables/Client/AASRepositoryClient'
import { useSMRepositoryClient } from '@/composables/Client/SMRepositoryClient'
import { useRequestHandling } from '@/composables/RequestHandling'
import { useUrlUtils } from '@/composables/UrlUtils'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { resolveCadFormat } from '@/utils/AAS/CadFormat'
import { getSemanticIdValue } from '@/utils/AAS/SemanticIdUtils'
import { base64Encode } from '@/utils/EncodeDecodeUtils'
import { endpointUrl, SUBMODEL_REPOSITORY_ENDPOINT_PATH } from '@/utils/EndpointUrls'
import { latestVersion, parseModels3D } from '../Models3D_v1_0/utils/parseModel3D'
import { HIERARCHY_SUBMODELS, readHierarchy } from './hierarchy'

const MODELS_3D = 'https://admin-shell.io/idta/Models3D/'

/** What the repository has of the assets in a bill of materials: their AASs, pictures, 3D models and own hierarchies. Each is asked for
 * once for as long as the view is open; what is not there is no error. */
export function useHierarchySource () {
  const { getAasId } = useAASDiscoveryClient()
  const { getAasEndpointById, getSubmodelRefsById } = useAASRepositoryClient()
  const { getSmEndpointById } = useSMRepositoryClient()
  const { getRequest } = useRequestHandling()
  const { getBlobUrl } = useUrlUtils()
  const { setData } = useSMHandling()
  const infrastructure = useInfrastructureStore()

  const asked = new Map<string, Promise<any>>()
  const pictures: string[] = []
  let closed = false

  function once<T> (key: string, ask: () => Promise<T>): Promise<T> {
    if (!asked.has(key)) {
      asked.set(key, ask())
    }
    return asked.get(key)!
  }

  async function read (url: string): Promise<any> {
    if (!url) {
      return null
    }
    const response = await getRequest(url, 'reading a bill of materials', true, undefined, { suppressStatuses: [404] })
    return response.success ? response.data : null
  }

  const aasOf = (assetId: string): Promise<string> => once(`aas ${assetId}`, () => assetId ? getAasId(assetId) : Promise.resolve(''))

  const submodel = (id: string, aasId?: string): Promise<any> => once(`submodel ${id}`, () => read(getSmEndpointById(id, aasId)))

  /** The AAS's submodel with one of the meanings; those whose id says so are read first. */
  async function submodelOf (aasId: string, name: string, means: (semanticId: string) => boolean): Promise<any> {
    const references = await once(`references ${aasId}`, () => getSubmodelRefsById(aasId))
    const ids = references.map((reference: any) => String(reference.keys?.[0]?.value ?? '')).filter(Boolean)
    for (const id of ids.toSorted((a, b) => Number(b.includes(name)) - Number(a.includes(name)))) {
      const found = await submodel(id, aasId)
      if (found && means(getSemanticIdValue(found) ?? '')) {
        return found
      }
    }
    return null
  }

  /** The hierarchy of an asset, from its own AAS; null where there is none. */
  async function hierarchyOf (part: Pick<HierarchyPart, 'assetId' | 'submodelId'>): Promise<Hierarchy | null> {
    const named = part.submodelId ? readHierarchy(await submodel(part.submodelId)) : null
    if (named) {
      return named
    }
    const aasId = await aasOf(part.assetId)
    return aasId ? readHierarchy(await submodelOf(aasId, 'HierarchicalStructures', id => HIERARCHY_SUBMODELS.includes(id))) : null
  }

  /** The picture of an asset: its AAS's thumbnail, as something an <img> shows; empty where it has none. */
  function pictureOf (assetId: string): Promise<string> {
    return once(`picture ${assetId}`, async () => {
      const aasId = await aasOf(assetId)
      const shell = aasId ? await once(`shell ${aasId}`, () => read(getAasEndpointById(aasId))) : null
      const path = String(shell?.assetInformation?.defaultThumbnail?.path ?? '')
      if (!path) {
        return ''
      }
      const external = path.startsWith('http')
      const url = await getBlobUrl(external ? path : `${getAasEndpointById(aasId)}/asset-information/thumbnail`, external)
      if (closed && url.startsWith('blob:')) {
        URL.revokeObjectURL(url)
        return ''
      }
      pictures.push(url)
      return url
    })
  }

  /** The file of an asset's 3D model that the browser shows (glTF), from its Models3D submodel; null where it has none. */
  function modelOf (assetId: string): Promise<SubmodelElementLike | null> {
    return once(`model ${assetId}`, async () => {
      const aasId = await aasOf(assetId)
      const found = aasId ? await submodelOf(aasId, 'Models3D', id => id.startsWith(MODELS_3D)) : null
      if (!found) {
        return null
      }
      const withPaths = await setData({ ...found }, getSmEndpointById(found.id, aasId))
      const files = parseModels3D(withPaths).flatMap(model => latestVersion(model.versions)?.digitalFile ?? [])
      return files.find(file => resolveCadFormat(file) === 'gltf') ?? null
    })
  }

  /** The assets whose hierarchies name the asset as a part. The repository lists them all for it, so only when it is asked. */
  async function namedBy (assetId: string): Promise<string[]> {
    const url = endpointUrl(infrastructure.getSubmodelRepoURL, SUBMODEL_REPOSITORY_ENDPOINT_PATH)
    const found: string[] = []
    for (const meaning of url ? HIERARCHY_SUBMODELS : []) {
      let cursor = ''
      do {
        const query = new URLSearchParams({ semanticId: base64Encode(meaning), limit: '500', ...(cursor ? { cursor } : {}) })
        const page = await read(`${url}?${query}`)
        for (const item of page?.result ?? []) {
          const hierarchy = readHierarchy(item)
          if (hierarchy?.parts.some(part => part.assetId === assetId) && !found.includes(hierarchy.assetId)) {
            found.push(hierarchy.assetId)
          }
        }
        cursor = page?.paging_metadata?.cursor ?? ''
      } while (cursor)
    }
    return found
  }

  function close (): void {
    closed = true
    for (const url of pictures.filter(url => url.startsWith('blob:'))) {
      URL.revokeObjectURL(url)
    }
  }

  return { aasOf, hierarchyOf, pictureOf, modelOf, namedBy, close }
}
