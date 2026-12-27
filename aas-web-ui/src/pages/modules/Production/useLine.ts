import type { Model, Pose } from '../Configurator/model'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { asset, children, coordinate, entry, inStorage, kind, label, pose, tableGeometry } from '../Configurator/model'
import { useRepository } from '../Configurator/useRepository'

/** The lab's table when the server has no planar table AAS: 3 by 4 flyways of 240 mm (deploy's places.yaml). */
export const LAB_TABLE = { columns: 3, rows: 4, pitch: 240 }

/** What the operating sections read of each AAS: the hierarchies (a line's members), the table's size, and
 * of the Variables only the coordinates (Measurements/Coordinates; a module's state and log stay on the
 * server). One request per kind of whole submodel (by semanticId), one per coordinates. */
export const LIVE_PARTS = { HierarchicalStructures: '', Parameters: '', Variables: 'Measurements.Coordinates' }

export type Geometry = NonNullable<ReturnType<typeof tableGeometry>>
export interface PlacedModule { id: string, name: string, pose: Pose, model: Model }

export function labGeometry (): Geometry {
  const { columns, rows, pitch } = LAB_TABLE
  const cells = Array.from({ length: columns * rows }, (_, i) => ({ x: (i % columns + 0.5) * pitch, y: (Math.floor(i / columns) + 0.5) * pitch }))
  return { cells, pitch, columns, rows, width: columns * pitch, height: rows * pitch, measured: false }
}

// One catalog for every section of the module: read once, again on request or when the infrastructure changes.
const models = shallowRef<Model[]>([])
// Each module's OPC UA endpoint by shell id, read apart from the models (see useRepository's catalog).
const endpoints = shallowRef<Record<string, string | undefined>>({})
const loading = ref(false)
const error = ref('')
const lineId = ref(localStorage.getItem('production.line') ?? '')
let loaded = ''

/** The production line's models from the AAS server: the lines, the chosen line's table and its placed modules. */
export function useLine () {
  const repository = useRepository()
  const infrastructure = useInfrastructureStore()

  const lines = computed(() => models.value.filter(model => kind(model) === 'System'))
  const line = computed(() => lines.value.find(model => model.shell.id === lineId.value) ?? lines.value[0])
  const tables = computed(() => models.value.filter(model => coordinate(model, 'TableBase')))
  const members = computed(() => new Set(children(entry(line.value)).map(node => node.globalAssetId)))
  const table = computed(() => tables.value.find(model => members.value.has(asset(model))) ?? tables.value[0])
  const geometry = computed<Geometry | undefined>(() => table.value ? tableGeometry(table.value) : undefined)
  const modules = computed<PlacedModule[]>(() => {
    if (!table.value) {
      return []
    }
    return models.value.flatMap(model => {
      const at = kind(model) === 'Module' && !inStorage(model) && (!line.value || members.value.has(asset(model)) || members.value.has(model.shell.id)) ? pose(model, table.value!) : undefined
      return at ? [{ id: model.shell.id, name: label(model.shell), pose: at, model }] : []
    })
  })

  watch(lineId, id => localStorage.setItem('production.line', id))
  const identity = computed(() => JSON.stringify([infrastructure.getSelectedInfrastructure?.id, infrastructure.getAASRepoURL, infrastructure.getSubmodelRepoURL]))
  watch(identity, next => {
    if (next !== loaded) {
      void refresh()
    }
  }, { immediate: true })

  async function refresh () {
    const ticket = identity.value
    loaded = ticket
    loading.value = true
    error.value = ''
    try {
      const result = await repository.overview(LIVE_PARTS)
      if (ticket !== identity.value) {
        return
      }
      models.value = result.models
      if (result.failures.length > 0) {
        error.value = `Could not load: ${result.failures.join(', ')}.`
      }
      const read = await Promise.all(Object.entries(result.interfaces).map(async ([shell, sm]) => [shell, await repository.interfaceEndpoint(shell, sm).catch(() => undefined)] as const))
      if (ticket === identity.value) {
        endpoints.value = Object.fromEntries(read)
      }
    } catch (error_) {
      error.value = String(error_)
    } finally {
      loading.value = false
    }
  }

  return { models, endpoints, loading, error, lineId, lines, line, members, table, geometry, modules, refresh }
}
