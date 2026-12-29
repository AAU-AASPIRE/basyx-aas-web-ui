import type { Element, Model } from '../../src/pages/modules/Production/configure/model'
import { jsonization } from '@aas-core-works/aas-core3.1-typescript'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LineEditor from '../../src/pages/modules/Production/configure/LineEditor.vue'
import { addMember, children, clone, coordinateRef, entry, field, isAsset, moduleBase, moduleCenter, moveServicePoint, newSystem, newTable, place, pose, processingPoints, servicePoint, shuttleMount } from '../../src/pages/modules/Production/configure/model'
import { useRepository } from '../../src/pages/modules/Production/configure/useRepository'

const state = vi.hoisted(() => ({ documents: new Map<string, any>(), writes: [] as { path: string, value: any }[] }))
vi.mock('@/composables/AAS/AASHandling', () => ({ useAASHandling: () => ({ fetchAasList: async () => [] }) }))
vi.mock('@/store/EnvironmentStore', () => ({ useEnvStore: () => ({ getAllowEditing: true, getAllowUploading: true }) }))
vi.mock('@/store/InfrastructureStore', () => ({ useInfrastructureStore: () => ({ getSelectedInfrastructure: { id: 'one', template: 'mono-repo' }, getAASRepoURL: 'shell', getSubmodelRepoURL: 'sm' }) }))
vi.mock('@/composables/RequestHandling', () => ({ useRequestHandling: () => ({ getRequest: async (path: string) => state.documents.has(path) ? { success: true, data: clone(state.documents.get(path)), status: 200 } : { success: false, status: 404 } }) }))
vi.mock('@/composables/Client/AASRepositoryClient', () => ({ useAASRepositoryClient: () => ({ getAasEndpointById: (id: string) => `shell/${id}`, postAas: async () => false, putAas: async () => false }) }))
vi.mock('@/composables/Client/SMRepositoryClient', () => ({ useSMRepositoryClient: () => ({ getSmEndpointById: (id: string) => `sm/${id}`, postSubmodel: async () => false, putSubmodel: async () => false, putSubmodelElement: async (element: any, path: string) => {
  state.writes.push({ path, value: jsonization.toJsonable(element) })
  return true
} }) }))
beforeEach(() => {
  state.documents.clear()
  state.writes = []
})

const property = (idShort: string, value: string) => ({ modelType: 'Property', idShort, valueType: 'xs:double', value })
const collection = (idShort: string, value: Element[], meaning?: string): Element => ({ modelType: 'SubmodelElementCollection', idShort, value, ...(meaning ? { supplementalSemanticIds: [{ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `https://smartproductionlab.aau.dk/semantics/${meaning}` }] }] } : {}) })
const variables = (id: string, coordinates: Element[]): Element => ({ modelType: 'Submodel', id: `${id}/Variables`, idShort: 'Variables', submodelElements: [collection('Measurements', [collection('Coordinates', coordinates)])] })
const relative = (table: Model): Element => ({ modelType: 'ReferenceElement', idShort: 'RelativeTo', value: coordinateRef(table, 'TableBase') })
const table = () => newTable(3, 4, 240)
/** A line whose AAS has a service point at (660, 360), as aas-model makes it. */
function line (t: Model): Model {
  const system = newSystem('Line', 'urn:line', t)
  system.submodels.push(variables('urn:line', [collection('Service', [property('X', '660.0'), property('Y', '360.0'), relative(t)], 'ServicePoint')]))
  system.shell.submodels.push({ type: 'ModelReference', keys: [{ type: 'Submodel', value: 'urn:line/Variables' }] })
  return system
}
/** A module west of the table's second row, its process point 60 mm onto the table: (60, 360). */
function placedModule (t: Model, system: Model): Model {
  const module: Model = {
    shell: { id: 'urn:module', idShort: 'Module', assetInformation: { assetKind: 'Instance', assetType: 'https://smartproductionlab.aau.dk/Resource/Module', globalAssetId: 'urn:module/asset' } },
    submodels: [variables('urn:module', [
      collection('ModuleBase', [property('X', '0'), property('Y', '0'), property('Yaw', '0')], 'ModuleBase'),
      collection('Process', [property('X', '300'), property('Y', '120')], 'ProcessingPoint'),
    ])],
  }
  place(module, t, moduleBase({ x: 0, y: 360, yaw: -90 }, 240))
  addMember(system, module)
  return module
}

describe('The line\'s service point', () => {
  it('is read from the line\'s AAS in its own table\'s frame, and moved there', () => {
    const t = table(), system = line(t)
    expect(servicePoint(system, t)).toEqual({ x: 660, y: 360 })
    moveServicePoint(system, 180, 540)
    expect(servicePoint(system, t)).toEqual({ x: 180, y: 540 })
    const other = clone(t)
    other.submodels.find(sm => sm.idShort === 'Variables')!.id = 'urn:other/Variables'
    expect(servicePoint(system, other)).toBeUndefined()
    const none = newSystem('Bare', 'urn:bare', t)
    expect(servicePoint(none, t)).toBeUndefined()
    expect(() => moveServicePoint(none, 60, 60)).toThrow('no service point')
  })

  it('knows where a shuttle stands for a placed module', () => {
    const t = table(), module = placedModule(t, line(t))
    expect(processingPoints(module, moduleBase({ x: 0, y: 360, yaw: -90 }, 240))).toEqual([{ x: 60, y: 360 }])
  })

  it('is where the shuttle stands, which holds the unit beside its centre', () => {
    const t = table(), system = line(t), module = placedModule(t, system)
    const shuttle: Model = {
      shell: { id: 'urn:shuttle', idShort: 'Shuttle', assetInformation: { assetKind: 'Instance', globalAssetId: 'urn:shuttle/asset' } },
      submodels: [variables('urn:shuttle', [collection('Mount', [property('X', '30'), property('Y', '0'), property('Yaw', '0')], 'Mount')])],
    }
    expect(shuttleMount(t, [t, module, shuttle])).toEqual({ x: 0, y: 0, yaw: 0 }) // not one of this table's
    addMember(t, shuttle)
    const held = shuttleMount(t, [t, module, shuttle])
    expect(held).toEqual({ x: 30, y: 0, yaw: 0 })
    const process = field(field(field(module.submodels[0], 'Measurements'), 'Coordinates'), 'Process')!
    field(process, 'X')!.value = '270' // 30 mm onto the table, the unit towards the module
    process.value.push(property('Yaw', '180'))
    const base = moduleBase({ x: 0, y: 360, yaw: -90 }, 240)
    expect(processingPoints(module, base)).toEqual([{ x: 30, y: 360 }])
    expect(processingPoints(module, base, held)).toEqual([{ x: 60, y: 360 }])
    const service = field(field(field(system.submodels.find(sm => sm.idShort === 'Variables'), 'Measurements'), 'Coordinates'), 'Service')!
    service.value.push(property('Yaw', '90'))
    moveServicePoint(system, 180, 540, held)
    expect([field(service, 'X')?.value, field(service, 'Y')?.value]).toEqual(['180', '570'])
    expect(servicePoint(system, t, held)).toEqual({ x: 180, y: 540 })
  })

  it('is saved as that one element, not with the line\'s live Variables', async () => {
    const t = table(), before = line(t), draft = clone(before)
    state.documents.set('shell/urn:line', before.shell)
    for (const sm of before.submodels) {
      state.documents.set(`sm/${sm.id}`, sm)
    }
    moveServicePoint(draft, 180, 540)
    await useRepository().save([draft], [before])
    expect(state.writes.map(write => write.path)).toEqual(['sm/urn:line/Variables/submodel-elements/Measurements.Coordinates.Service'])
    expect(field(state.writes[0]!.value, 'X')?.value).toBe('180')
  })

  it('is moved by a click on a slot of the board, but not into a module\'s way', async () => {
    const t = table(), system = line(t), module = placedModule(t, system)
    const wrapper = mount(LineEditor, {
      props: { modelValue: [t, module, system], system, readonly: false },
      global: { stubs: { RoutingEditor: true }, renderStubDefaultSlot: true },
      shallow: true,
    })
    const board = wrapper.find('.line-board')
    // the board is the table and one flyway around it, drawn here a pixel to the millimetre
    board.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 1440 }) as DOMRect
    const click = (x: number, y: number) => board.trigger('click', { clientX: x + 240, clientY: 960 - y + 240 })
    await click(200, 500)
    expect(servicePoint(system, t)).toEqual({ x: 660, y: 360 }) // not asked to move it
    await wrapper.findAll('v-btn-stub').find(button => button.text().includes('Move the service point'))!.trigger('click')
    await click(70, 350)
    expect(servicePoint(system, t)).toEqual({ x: 660, y: 360 })
    expect(wrapper.text()).toContain('would block Module')
    await click(-100, 500)
    expect(servicePoint(system, t)).toEqual({ x: 660, y: 360 })
    await click(200, 500)
    expect(servicePoint(system, t)).toEqual({ x: 180, y: 540 })
    expect(wrapper.emitted('change')).toEqual([[['urn:line']]])
  })

  it('keeps a module from being placed over it', async () => {
    const t = table(), system = line(t), module = placedModule(t, system)
    moveServicePoint(system, 60, 600) // where the module's process would be one zone north
    const before = pose(module, t)
    const wrapper = mount(LineEditor, { props: { modelValue: [t, module, system], system, readonly: false }, global: { stubs: { RoutingEditor: true }, renderStubDefaultSlot: true }, shallow: true })
    await wrapper.find('.placed-module').trigger('click')
    await wrapper.find('[aria-label="Place selected module in West 3"]').trigger('click')
    expect(pose(module, t)).toEqual(before)
    expect(wrapper.text()).toContain('Move the service point first')
    await wrapper.find('[aria-label="Place selected module in West 4"]').trigger('click')
    expect(pose(module, t)).toEqual(moduleBase({ x: 0, y: 840, yaw: -90 }, 240))
  })

  it('takes a robot\'s module in the table\'s corners, turned so that its robot reaches the table', async () => {
    const t = table(), system = line(t), module = placedModule(t, system)
    const [x, y] = ['X', 'Y'].map(name => field(field(field(field(module.submodels[0], 'Measurements'), 'Coordinates'), 'Process'), name)!)
    x!.value = '360'
    y!.value = '-120' // the loading module's: the corner flyway's centre, to its front right
    const wrapper = mount(LineEditor, { props: { modelValue: [t, module, system], system, readonly: false }, global: { stubs: { RoutingEditor: true }, renderStubDefaultSlot: true }, shallow: true })
    await wrapper.find('.placed-module').trigger('click')
    for (const [zone, base, point] of [
      ['South west', { x: 0, y: -240, yaw: 90 }, { x: 120, y: 120 }],
      ['South east', { x: 960, y: 0, yaw: 180 }, { x: 600, y: 120 }],
      ['North east', { x: 720, y: 1200, yaw: -90 }, { x: 600, y: 840 }],
      ['North west', { x: -240, y: 960, yaw: 0 }, { x: 120, y: 840 }],
    ] as const) {
      await wrapper.find(`[aria-label="Place selected module in ${zone}"]`).trigger('click')
      expect(pose(module, t)).toEqual(base)
      expect(processingPoints(module, base)).toEqual([point])
    }
    expect(moduleCenter({ x: 0, y: -240, yaw: 90 }, 240)).toEqual({ x: -120, y: -120 })
    await wrapper.find('[aria-label="Place selected module in South 2"]').trigger('click')
    expect(pose(module, t)).toEqual({ x: -240, y: 960, yaw: 0 }) // where it was
    expect(wrapper.text()).toContain('choose a corner zone')
  })

  it('keeps every other module out of the corners', async () => {
    const t = table(), system = line(t), module = placedModule(t, system), before = pose(module, t)
    const wrapper = mount(LineEditor, { props: { modelValue: [t, module, system], system, readonly: false }, global: { stubs: { RoutingEditor: true }, renderStubDefaultSlot: true }, shallow: true })
    await wrapper.find('.placed-module').trigger('click')
    await wrapper.find('[aria-label="Place selected module in South west"]').trigger('click')
    expect(pose(module, t)).toEqual(before)
    expect(wrapper.text()).toContain('stands along an edge')
  })

  it('knows a module the line names by its AAS, and does not add it again', () => {
    const t = table(), system = newSystem('Line', 'urn:line', t), module = placedModule(t, system)
    const nodes = children(entry(system))
    nodes.find(node => node.globalAssetId === 'urn:module/asset')!.globalAssetId = 'urn:module'
    addMember(system, module)
    expect(children(entry(system))).toHaveLength(nodes.length)
    expect(children(entry(system)).filter(node => isAsset(node, module))).toHaveLength(1)
  })
})
