import type { Element, Model } from './model'
import { jsonization } from '@aas-core-works/aas-core3.1-typescript'
import { useAASRepositoryClient } from '@/composables/Client/AASRepositoryClient'
import { useSMRegistryClient } from '@/composables/Client/SMRegistryClient'
import { useSMRepositoryClient } from '@/composables/Client/SMRepositoryClient'
import { useRequestHandling } from '@/composables/RequestHandling'
import { useEnvStore } from '@/store/EnvironmentStore'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { isHardware } from '@/utils/AAS/Hardware'
import { base64Encode } from '@/utils/EncodeDecodeUtils'
import { AAS_REPOSITORY_ENDPOINT_PATH, endpointUrl, SUBMODEL_REPOSITORY_ENDPOINT_PATH } from '@/utils/EndpointUrls'
import { usesSubmodelSuperpath } from '@/utils/InfrastructureUtils'
import { canonical, coordinate, field, label, shellKind, submodel } from './model'

/** Submodels a model is loaded without (the first: where a module's endpoints are). */
export const INTERFACE_SUBMODELS = ['AssetInterfacesDescription', 'AssetInterfacesMappingConfiguration']

/** Keep raw repository documents: viewer-enriched objects must never be written back. */
export function useRepository () {
  const infrastructure = useInfrastructureStore()
  const environment = useEnvStore()
  // The catalog and writes target the selected repository. New shells cannot have
  // registry descriptors yet, and indexing may still be pending during readback.
  const { postAas, putAas, getAasEndpointById } = useAASRepositoryClient()
  const { getSmEndpointById, putSubmodel, postSubmodel, putSubmodelElement } = useSMRepositoryClient()
  const { fetchSmDescriptorList } = useSMRegistryClient()
  const { getRequest, postRequest } = useRequestHandling()
  const identity = () => JSON.stringify([infrastructure.getSelectedInfrastructure?.id, infrastructure.getAASRepoURL, infrastructure.getSubmodelRepoURL])
  async function read (endpoint: string): Promise<Element> {
    if (!endpoint) {
      throw new Error('Configure the AAS and submodel repositories in Infrastructure settings.')
    }
    const result = await getRequest(endpoint, 'loading configurator models', true)
    if (!result.success || !result.data) {
      throw new Error(`Could not load ${endpoint}.`)
    }
    return result.data as Element
  }
  // What the submodel registry says of each submodel (its idShort and semanticId), read with the catalog.
  let descriptors = new Map<string, Element>()
  /** The interface submodels: none of the configurator's, and megabytes each (a module's whole OPC UA
   * interface), so never loaded with a model. Known by the registry's descriptor, else by the id's end. */
  function isInterface (id: string): string | undefined {
    const descriptor = descriptors.get(id)
    const names: string[] = descriptor ? [descriptor.idShort, ...(descriptor.semanticId?.keys ?? []).map((key: Element) => key.value)] : [id.split('/').at(-1) ?? '']
    return INTERFACE_SUBMODELS.find(name => names.some(found => typeof found === 'string' && found.includes(name)))
  }
  /** Every item of a listing (``/shells``, ``/submodels?semanticId=``), page by page. */
  async function listAll (url: string, params: Record<string, string> = {}): Promise<Element[]> {
    if (!url) {
      throw new Error('Configure the AAS and submodel repositories in Infrastructure settings.')
    }
    const found: Element[] = []
    let cursor = ''
    do {
      const query = new URLSearchParams({ ...params, limit: '500', ...(cursor ? { cursor } : {}) })
      const result = await getRequest(`${url}?${query}`, 'loading the catalog', true)
      if (!result.success || !result.data) {
        throw new Error(`Could not load ${url}.`)
      }
      found.push(...(result.data.result ?? []))
      cursor = result.data.paging_metadata?.cursor ?? ''
    } while (cursor)
    return found
  }
  /** The shells, raw, in one listing (each read again would double the requests), without the parts that have no skills: they are
   * many, and nothing here shows or uses them. */
  const shellList = async () => (await listAll(endpointUrl(infrastructure.getAASRepoURL, AAS_REPOSITORY_ENDPOINT_PATH))).filter(shell => !isHardware(shell))
  const submodelIds = (shell: Element): string[] => (shell.submodels ?? []).map((ref: Element) => ref.keys?.find((key: Element) => key.type === 'Submodel')?.value).filter(Boolean)
  async function readDescriptors () {
    descriptors = new Map((await fetchSmDescriptorList().catch(() => [])).map((descriptor: Element) => [descriptor.id, descriptor]))
  }
  /** A model without its interface submodels (``interfaces`` gets their ids). */
  async function load (id: string, interfaces?: string[]): Promise<Model> {
    return loadShell(await read(await getAasEndpointById(id)), interfaces)
  }
  async function loadShell (shell: Element, interfaces?: string[]): Promise<Model> {
    const ids = submodelIds(shell)
    const kept = ids.filter(sm => {
      const skipped = isInterface(sm)
      if (skipped === INTERFACE_SUBMODELS[0]) {
        interfaces?.push(sm)
      }
      return !skipped
    })
    return { shell, submodels: await Promise.all(kept.map(sm => read(getSmEndpointById(sm, shell.id)))) }
  }
  /** The models on the server (with ``kinds``, only the AASs of those kinds: see shellKind; an AAS of no
   * known kind is always loaded), and the id of each one's AssetInterfacesDescription (left out of the models). */
  async function catalog (options: { kinds?: string[] } = {}): Promise<{ models: Model[], failures: string[], interfaces: Record<string, string> }> {
    const [all] = await Promise.all([shellList(), readDescriptors()])
    const shells = options.kinds ? all.filter(shell => [...options.kinds!, 'Other'].includes(shellKind(shell))) : all
    const lists = shells.map(() => [] as string[])
    const results = await Promise.allSettled(shells.map((shell, i) => loadShell(shell, lists[i])))
    return {
      models: results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
      failures: results.flatMap((result, i) => result.status === 'rejected' ? [label(shells[i])] : []),
      interfaces: Object.fromEntries(shells.flatMap((shell, i) => lists[i]![0] ? [[shell.id, lists[i]![0]]] : [])),
    }
  }
  /** Every AAS with only the submodels ``parts`` names (by idShort): each whole (``''``), or only the
   * element at an idShort path (``'Measurements.Coordinates'``), put back where it is in its submodel.
   * Whole ones are read for all AASs at once by their semanticId where the registry gives it. The
   * models are partial: for showing, never to be written back. ``interfaces``: as catalog's. */
  async function overview (parts: Record<string, string>): Promise<{ models: Model[], failures: string[], interfaces: Record<string, string> }> {
    const [shells] = await Promise.all([shellList(), readDescriptors()])
    const nameOf = (id: string): string => descriptors.get(id)?.idShort ?? id.split('/').at(-1) ?? ''
    const wanted = shells.flatMap(shell => submodelIds(shell).filter(id => nameOf(id) in parts).map(id => ({ shell, id, name: nameOf(id) })))
    const got = new Map<string, Element>()
    const failures: string[] = []
    const submodels = endpointUrl(infrastructure.getSubmodelRepoURL, SUBMODEL_REPOSITORY_ENDPOINT_PATH)
    const semantics = new Set(usesSubmodelSuperpath(infrastructure.getSelectedInfrastructure)
      ? []
      : wanted.filter(item => parts[item.name] === '').map(item => descriptors.get(item.id)?.semanticId?.keys?.[0]?.value).filter(Boolean))
    await Promise.all([...semantics].map(async semantic => {
      try {
        for (const sm of await listAll(submodels, { semanticId: base64Encode(semantic) })) {
          got.set(sm.id, sm)
        }
      } catch {
        // read one by one below
      }
    }))
    await Promise.all(wanted.filter(item => !got.has(item.id)).map(async item => {
      const url = getSmEndpointById(item.id, item.shell.id)
      const path = parts[item.name]!
      try {
        if (path === '') {
          got.set(item.id, await read(url))
          return
        }
        const result = await getRequest(`${url}/submodel-elements/${path}`, 'loading a part of a submodel', true, undefined, { suppressStatuses: [404] })
        if (result.success && result.data) {
          const wrap = path.split('.').slice(0, -1).reduceRight<Element>((inner, idShort) => ({ modelType: 'SubmodelElementCollection', idShort, value: [inner] }), result.data)
          got.set(item.id, { modelType: 'Submodel', id: item.id, idShort: item.name, semanticId: descriptors.get(item.id)?.semanticId, submodelElements: [wrap] })
        }
      } catch {
        failures.push(`${label(item.shell)} ${item.name}`)
      }
    }))
    return {
      models: shells.map(shell => ({ shell, submodels: submodelIds(shell).flatMap(id => got.get(id) ?? []), partial: true })),
      failures,
      interfaces: Object.fromEntries(shells.flatMap(shell => {
        const found = submodelIds(shell).find(id => isInterface(id) === INTERFACE_SUBMODELS[0])
        return found ? [[shell.id, found]] : []
      })),
    }
  }
  /** The base URL of an interface in an AssetInterfacesDescription (the OPC UA endpoint of a module):
   * only that property is read, not the whole description. */
  async function interfaceEndpoint (shellId: string, smId: string): Promise<string | undefined> {
    const url = getSmEndpointById(smId, shellId)
    for (const name of ['interface_opcua', 'InterfaceOPCUA']) {
      const result = await getRequest(`${url}/submodel-elements/${name}.EndpointMetadata.base`, 'reading a module\'s endpoint', true, undefined, { suppressStatuses: [404] })
      if (result.success && typeof result.data?.value === 'string') {
        return result.data.value
      }
    }
  }
  async function checkOrderReferences (model: Model, baselines: Model[]) {
    const order = submodel(model, 'OrderInformation')
    if (order) {
      for (const name of ['Product', 'ProductionSystem']) {
        const id = field(order, name)?.value?.keys?.[0]?.value
        const baseline = baselines.find(model => model.shell.id === id)
        if (!baseline || canonical(await load(id)) !== canonical(baseline)) {
          throw new Error('The order product or line changed in the repository. Reload and review before placing the order.')
        }
      }
    }
  }
  const historyEndpoint = `${import.meta.env.BASE_URL}api/configurator/coordinates`
  async function historyEnabled (): Promise<boolean> {
    const result = await getRequest(`${historyEndpoint}/status`, 'checking coordinate history', true, undefined, { suppressStatuses: [404] })
    return result.success && result.data?.enabled === true
  }
  async function recordCoordinates (models: Model[]): Promise<number> {
    if (!environment.getAllowEditing) {
      throw new Error('Editing is disabled.')
    }
    if (!await historyEnabled()) {
      throw new Error('Coordinate history is not configured for this Web UI.')
    }
    let count = 0
    for (const model of models) {
      const expected = field(field(submodel(model, 'Variables'), 'Measurements'), 'Coordinates')
      if (!expected) {
        continue
      }
      const result = await postRequest(`${historyEndpoint}/sync`, JSON.stringify({ aasId: model.shell.id, repository: infrastructure.getAASRepoURL, expected }), new Headers({ 'Content-Type': 'application/json' }), 'recording coordinate history', true)
      if (!result.success) {
        throw new Error(result.data?.error ?? 'Coordinate history failed. Refresh and use Record coordinate history to retry; AAS changes may already be saved.')
      }
      count += result.data?.count ?? 0
    }
    return count
  }
  async function writeSubmodel (model: Model, sm: Parameters<typeof putSubmodel>[0], created: boolean, baseline?: Model): Promise<boolean> {
    // Coordinates share Variables with live data. Never replace that entire submodel.
    const base = !created && (coordinate(model, 'ModuleBase') ?? coordinate(model, 'ServicePoint'))
    if (base && base.sm.id === sm.id) {
      const element = jsonization.submodelElementFromJsonable(base.node as never)
      const endpoint = `${getSmEndpointById(sm.id, model.shell.id)}/submodel-elements/${base.path.map(segment => encodeURIComponent(segment)).join('.')}`
      return await putSubmodelElement(element.mustValue(), endpoint, true)
    }
    // A submodel new to an existing model (a line's first Parameters) is created; the shell's
    // reference to it is written with the shell.
    const fresh = created || !baseline?.submodels.some(old => old.id === sm.id)
    return fresh ? await postSubmodel(sm, true, model.shell.id) : await putSubmodel(sm, true, model.shell.id)
  }
  async function save (drafts: Model[], baselines: Model[], created = false): Promise<Model[]> {
    if (!environment.getAllowEditing || (created && !environment.getAllowUploading)) {
      throw new Error('Editing or creation is disabled for this account.')
    }
    const start = identity()
    const guard = () => {
      if (identity() !== start || !environment.getAllowEditing) {
        throw new Error('Infrastructure or editing permissions changed. Reload before saving.')
      }
    }
    const parsed = drafts.map(model => {
      const shell = jsonization.assetAdministrationShellFromJsonable(model.shell as never)
      if (shell.error) {
        throw new Error(`Invalid AAS: ${shell.error.message}`)
      }
      const submodels = model.submodels.map(sm => {
        const parsed = jsonization.submodelFromJsonable(sm as never)
        if (parsed.error) {
          throw new Error(`${label(sm)}: ${parsed.error.message}`)
        }
        return parsed.mustValue()
      })
      const baseline = baselines.find(old => old.shell.id === model.shell.id)
      return { model, shell: shell.mustValue(), submodels, baseline, created: created && !baseline }
    })
    // Preflight the entire change set before the first write. AAS repositories are not transactional.
    for (const item of parsed) {
      if (item.created) {
        if (usesSubmodelSuperpath(infrastructure.getSelectedInfrastructure)) {
          throw new Error('Creating AASs currently requires a separate submodel repository endpoint.')
        }
        await checkOrderReferences(item.model, baselines)
        const endpoints = [await getAasEndpointById(item.model.shell.id), ...item.model.submodels.map(sm => getSmEndpointById(sm.id, item.model.shell.id))]
        for (const endpoint of endpoints) {
          const result = await getRequest(endpoint, 'checking new identifiers', true, undefined, { suppressStatuses: [404] })
          if (result.success) {
            throw new Error('This identifier already exists. Choose another identifier.')
          }
          if (result.status !== 404) {
            throw new Error('Could not verify that the new identifiers are unused.')
          }
        }
      } else if (!item.baseline || canonical(await load(item.model.shell.id)) !== canonical(item.baseline)) {
        throw new Error(`${label(item.model.shell)} changed in the repository. Reload before saving.`)
      }
    }
    let writes = 0
    try {
      for (const item of parsed) {
        const baseline = baselines.find(model => model.shell.id === item.model.shell.id)
        for (const [index, sm] of item.submodels.entries()) {
          if (!item.created && canonical(item.model.submodels[index]) === canonical(baseline?.submodels.find(old => old.id === sm.id))) {
            continue
          }
          guard()
          if (!await writeSubmodel(item.model, sm, item.created, baseline)) {
            throw new Error(`Could not save ${sm.idShort}.`)
          }
          writes++
        }
        if (item.created || canonical(item.model.shell) !== canonical(baseline?.shell)) {
          guard()
          if (!(item.created ? await postAas(item.shell, true) : await putAas(item.shell, true))) {
            throw new Error('Could not save the AAS shell.')
          }
          writes++
        }
      }
      guard()
      const saved = await Promise.all(drafts.map(model => load(model.shell.id)))
      const coordinates = saved.filter(model => {
        const current = field(field(submodel(model, 'Variables'), 'Measurements'), 'Coordinates')
        const baseline = baselines.find(old => old.shell.id === model.shell.id)
        return current && canonical(current) !== canonical(baseline && field(field(submodel(baseline, 'Variables'), 'Measurements'), 'Coordinates'))
      })
      if (coordinates.length > 0 && await historyEnabled()) {
        await recordCoordinates(coordinates)
        return await Promise.all(drafts.map(model => load(model.shell.id)))
      }
      return saved
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : error}${writes ? ` ${writes} document(s) were saved; reload and review the partial result before retrying.` : ''}`, { cause: error })
    }
  }
  return { catalog, overview, load, save, recordCoordinates, getAasEndpointById, identity, interfaceEndpoint }
}
