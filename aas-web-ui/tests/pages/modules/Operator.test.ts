import type { Call } from '../../../src/pages/modules/Production/operator/worklist'
import type { LineModule, Lot } from '@/composables/OrderManager'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import LoadForm from '../../../src/pages/modules/Production/operator/LoadForm.vue'
import ModulesPanel from '../../../src/pages/modules/Production/operator/ModulesPanel.vue'
import { enter, instruction, shortName, SKILLS } from '../../../src/pages/modules/Production/operator/worklist'

const AAS = 'https://example.org/aas'
const call = (skill: string, parameters: Record<string, string> = {}): Call => ({ id: '1', operator: 'Operator1', skill, session: 't', since: '', parameters })
const module: LineModule = { id: `${AAS}/StopperingModule`, idShort: 'StopperingModule', name: 'Stoppering module', place: 'Place_N1', movable: true, material: `${AAS}/Stopper`, lot: `${AAS}/StopperLotA`, left: 12, unit: 'piece' }
const lot = (name: string, more: Partial<Lot> = {}): Lot => ({ id: `${AAS}/${name}`, idShort: name, name, material: `${AAS}/Stopper`, expires: '2028-01-31', unfit: null, ...more })

beforeEach(() => vi.stubGlobal('ResizeObserver', class {
  observe () {} unobserve () {} disconnect () {}
})) // jsdom has none
afterEach(() => vi.unstubAllGlobals())

describe('What an operator is asked', () => {
  it('names what it is about as a person knows it', () => {
    expect(shortName('https://example.org/aas/PlanarShuttle2')).toBe('PlanarShuttle2')
    expect(shortName('urn:uuid:7f3a9c2e-5b1d-4e8a-9f60-2d4c8b1a0e57')).toBe('7f3a9c2e')
    expect(instruction(call('RemoveUnit', { Unit: 'urn:uuid:7f3a9c2e-5b1d-4e8a-9f60-2d4c8b1a0e57', Carrier: 'https://example.org/aas/PlanarShuttle2' })).title)
      .toBe('Remove unit 7f3a9c2e from PlanarShuttle2')
    const at = `${AAS}/Line/submodels/Variables#Measurements.Coordinates.Place_N2`
    expect(instruction(call('MountModule', { Module: module.id, Place: at })).title).toBe('Put StopperingModule at N2')
    const load = instruction(call('Replenish', { Module: module.id, Material: `${AAS}/Stopper`, Amount: '132' }))
    expect(load.title).toBe('Load StopperingModule with Stopper')
    expect(load.text).toContain('at least 132')
  })
  it('has instructions for every skill the work list takes', () => {
    for (const skill of Object.keys(SKILLS)) {
      expect(instruction(call(skill)).text).not.toBe('')
    }
  })
})

describe('What a step changes on the line', () => {
  it('is entered with the order manager', async () => {
    const asked: [string, object][] = []
    vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
      asked.push([path.split('order-manager/', 2)[1]!, JSON.parse(options.body as string)])
      return { ok: true, json: async () => ({}) }
    }))
    await enter(call('MountModule', { Module: module.id, Place: `${AAS}/Line/submodels/Variables#Measurements.Coordinates.Place_N2` }))
    await enter(call('DismountModule', { Module: module.id }))
    await enter(call('RemoveMaterial', { Module: module.id }))
    await enter(call('EmptyNest', { Module: `${AAS}/UnloadingModule` }))
    await enter(call('Replenish', { Module: module.id, Material: `${AAS}/Stopper`, Amount: '52' }), { Lot: 'L', Loaded: 60 })
    await enter(call('Replenish', { Module: module.id }), { Lot: 'M', Loaded: 60 }, true)
    await enter(call('ClearFault', { Resource: module.id }))
    expect(asked).toEqual([
      ['modules/StopperingModule/place', { place: 'Place_N2', by: 'Operator1' }], ['modules/StopperingModule/place', { place: 'Storage', by: 'Operator1' }],
      ['modules/StopperingModule/empty', { by: 'Operator1' }], ['modules/UnloadingModule/empty', { by: 'Operator1' }], ['modules/StopperingModule/load', { lot: 'L', amount: 60, by: 'Operator1', material: `${AAS}/Stopper` }],
      ['modules/StopperingModule/load', { lot: 'M', amount: 60, by: 'Operator1', emptied: true }]])
  })
  it('stays undone where it is not taken', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ reasons: ['not to be used: L, which is quarantined'] }) })))
    await expect(enter(call('Replenish', { Module: module.id }), { Lot: 'L', Loaded: 60 })).rejects.toThrow('which is quarantined')
  })
})

describe('What a module was loaded with', () => {
  it('is a lot that may be used, and at least what was asked for', async () => {
    const wrapper = mount(LoadForm, { props: { module, material: module.material, atLeast: 52, lots: [lot('StopperLotA'), lot('StopperLotB', { unfit: 'StopperLotB, which is rejected' }), lot('CapLotA', { material: `${AAS}/Cap` })] }, global: { plugins: [createVuetify({ components })] } })
    const amount = wrapper.find('input[type=number]')
    await amount.setValue(40)
    expect(wrapper.find('button[type=submit]').attributes('disabled')).toBeDefined()
    await amount.setValue(60)
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('loaded')).toEqual([[`${AAS}/StopperLotA`, 60, false]]) // the lot it has already
  })
  it('is of the lot that is in it, unless that was taken out first', async () => {
    const wrapper = mount(LoadForm, { props: { module, material: module.material, lots: [lot('StopperLotA', { unfit: 'StopperLotA, which is expired' }), lot('StopperLotB')] }, global: { plugins: [createVuetify({ components })] } })
    await wrapper.find('input[type=number]').setValue(60)
    expect(wrapper.text()).toContain('It still holds 12 pieces of StopperLotA')
    expect(wrapper.find('button[type=submit]').attributes('disabled')).toBeDefined()
    await wrapper.find('input[type=checkbox]').setValue(true)
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('loaded')).toEqual([[`${AAS}/StopperLotB`, 60, true]])
  })
  it('is counted by places where it goes into a nest', async () => {
    const nest: LineModule = { id: `${AAS}/UnloadingModule`, idShort: 'UnloadingModule', name: 'Unloading module', place: null, movable: false, places: 25, taken: 7 }
    const wrapper = mount(ModulesPanel, { props: { modules: [nest], lots: [], places: [], by: 'Operator1', busy: false }, global: { plugins: [createVuetify({ components })] } })
    expect(wrapper.text()).toContain('18 of 25 places free')
    expect(wrapper.findAll('button').map(b => b.text())).toEqual(['Correct', 'Emptied'])
    await wrapper.findAll('button')[0]!.trigger('click')
    const button = () => wrapper.findAll('button').find(b => b.text() === 'Enter')!
    for (const [count, taken] of [[26, false], [6.5, false], [6, true]] as const) {
      await wrapper.find('input[type=number]').setValue(count)
      expect(button().attributes('disabled') === undefined).toBe(taken)
    }
    await wrapper.setProps({ modules: [{ ...nest, taken: null }] })
    expect(wrapper.text()).toContain('not known')
  })
  it('is corrected by the last place used where it stands in a nest', async () => {
    const asked: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (_: string, options: RequestInit) => {
      asked.push(JSON.parse(options.body as string))
      return { ok: true, json: async () => ({}) }
    }))
    const nest: LineModule = { ...module, id: `${AAS}/LoadingModule`, idShort: 'LoadingModule', movable: false, nest: true, capacity: 25, left: 11 }
    const wrapper = mount(ModulesPanel, { props: { modules: [nest], lots: [lot('StopperLotA')], places: [], by: 'Operator1', busy: false }, global: { plugins: [createVuetify({ components })] } })
    await wrapper.findAll('button')[1]!.trigger('click')
    const field = wrapper.find<HTMLInputElement>('input[type=number]')
    expect(field.element.value).toBe('14')
    await field.setValue(15)
    await wrapper.findAll('button').find(b => b.text() === 'Enter')!.trigger('click')
    await (wrapper.emitted('enter')![0] as [() => Promise<unknown>, () => void])[0]()
    expect(asked).toEqual([{ amount: 10 }])
    await wrapper.findAll('button')[0]!.trigger('click') // a refill: a full nest
    await wrapper.find('input[type=number]').setValue(15)
    expect(wrapper.find('button[type=submit]').attributes('disabled')).toBeDefined()
  })
  it('is listed for every module, to be refilled or corrected without being asked', async () => {
    const wrapper = mount(ModulesPanel, {
      props: { modules: [module, { ...module, id: `${AAS}/InspectionModule`, idShort: 'InspectionModule', place: 'Place_E2', left: undefined }], lots: [], places: [{ name: 'Place_N1', iri: '', storage: false }, { name: 'Storage', iri: '', storage: true }], by: 'Operator1', busy: false },
      global: { plugins: [createVuetify({ components })] },
    })
    expect(wrapper.text()).toContain('12 pieces')
    expect(wrapper.findAll('button').map(b => b.text())).toEqual(['Refill', 'Correct', 'Emptied', 'Moved', 'Moved'])
    await wrapper.findAll('button')[1]!.trigger('click')
    await wrapper.find('input[type=number]').setValue(11)
    await wrapper.findAll('button').find(b => b.text() === 'Enter')!.trigger('click')
    expect(wrapper.emitted('enter')).toHaveLength(1)
    await wrapper.setProps({ modules: [{ ...module, left: 11 }] }) // read anew: what somebody is typing stays
    expect(wrapper.find('input[type=number]').exists()).toBe(true)
    const [, entered] = wrapper.emitted('enter')![0] as [unknown, () => void]
    entered()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('input[type=number]').exists()).toBe(false)
  })
})
