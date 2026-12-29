import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import NewOrder from '@/pages/modules/Production/orders/NewOrderSection.vue'
import Orders from '@/pages/modules/Production/orders/OrdersSection.vue'
import SavedLayouts from '@/pages/modules/Production/orders/SavedLayouts.vue'
import SharedProcesses from '@/pages/modules/Production/orders/SharedProcesses.vue'

const B = 'https://smartproductionlab.aau.dk/aas'
const VIAL = `${B}/Vial2mL`, LAYOUT = `${B}/LineConfiguration01`, PROCESS = `${B}/Vial2mLProcess_0123456789ab`
function order (number: number, state: string, more = {}) {
  return {
    number, id: `${B}/Order000${number}`, idShort: `Order000${number}`, product: VIAL, quantity: 3, priority: 0, instances: 0, sampled: 3, state, reasons: [], warnings: [], progress: {},
    history: [{ state: 'Created', at: '2026-12-29T12:00:00+00:00' }], tasks: [], process: PROCESS, ...more,
  }
}
let answers: Record<string, unknown>
let calls: { method: string, path: string, body?: unknown }[]

beforeEach(() => {
  calls = []
  answers = {
    'health': { status: 'ok', backend: 'bt-controller', orders: 2 }, 'products': [{ id: VIAL, idShort: 'Vial2mL', name: 'Vial 2 mL' }],
    'configurations': [{ id: LAYOUT, idShort: 'LineConfiguration01', name: 'Stoppering at E3', line: `${B}/AAUFillingLine`, createdAt: null, note: null, modules: { [`${B}/StopperingModule`]: 'Place_E3' }, problems: [] }],
    'modules': { line: `${B}/AAUFillingLine`, modules: [], lots: [], places: [] }, 'orders': [order(1, 'Finished'), order(2, 'Checked')],
    'processes/for': { process: PROCESS }, 'processes': [{ id: PROCESS, idShort: 'Vial2mLProcess_0123456789ab', product: VIAL, line: null, status: 'Draft', current: true, orders: [1, 2] }],
  }
  vi.stubGlobal('ResizeObserver', class {
    observe () {} unobserve () {} disconnect () {}
  })
  vi.stubGlobal('fetch', vi.fn(async (address: string, options: RequestInit) => {
    const path = address.split('order-manager/', 2)[1]!
    calls.push({ method: options.method!, path, body: options.body && JSON.parse(options.body as string) })
    if (options.method === 'POST' && path === 'orders') {
      return { ok: true, json: async () => order(3, 'Created') }
    }
    const found = answers[path.split('?', 1)[0]!] ?? (path.endsWith('/units') ? [] : undefined)
    return { ok: found !== undefined || options.method === 'POST', status: 404, json: async () => found ?? {} }
  }))
})
afterEach(() => vi.unstubAllGlobals())

async function open (page: any, address: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)', component: { template: '<div />' } }] })
  await router.push(address)
  const wrapper = mount(page, { global: { plugins: [createPinia(), router, createVuetify({ components })] } })
  await flushPromises()
  const press = async (what: string) => {
    await wrapper.findAll('button').find(b => b.text() === what)!.trigger('click')
    await flushPromises()
  }
  return { wrapper, router, press }
}

describe('New order', () => {
  it('takes the product and the layout from the address, says whether the process is there, and opens the order placed', async () => {
    const { wrapper, router } = await open(NewOrder, `/modules/production/new-order?aas=x&product=${encodeURIComponent(VIAL)}&configuration=${encodeURIComponent(LAYOUT)}`)
    expect(router.currentRoute.value.query).toEqual({ aas: 'x' })
    expect(wrapper.text()).toContain('Its process is there already: Vial2mLProcess_0123456789ab.')
    expect(calls.some(c => c.path === `processes/for?${new URLSearchParams({ product: VIAL, configuration: LAYOUT })}`)).toBe(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ product: VIAL, configuration: LAYOUT, quantity: 1 })
    expect(router.currentRoute.value.fullPath).toBe('/modules/production/orders?aas=x&order=3')
    wrapper.unmount()
  })
  it('says when a process is to be planned, and nothing where the order manager does not tell', async () => {
    answers['processes/for'] = { process: null }
    const address = `/modules/production/new-order?product=${encodeURIComponent(VIAL)}`
    const planned = await open(NewOrder, address)
    expect(planned.wrapper.text()).toContain('it is planned when the order is placed')
    planned.wrapper.unmount()
    delete answers['processes/for']
    const older = await open(NewOrder, address)
    expect(older.wrapper.text()).not.toMatch(/it is planned when|is there already/)
    older.wrapper.unmount()
  })
  it('gives an order to the agents where the order manager can, but not what they do not make', async () => {
    const address = `/modules/production/new-order?product=${encodeURIComponent(VIAL)}`
    const without = await open(NewOrder, address)
    const items = (wrapper: any) => wrapper.findAllComponents({ name: 'VSelect' }).find((s: any) => s.props('label') === 'Controller').props('items')
    expect(items(without.wrapper)[1]).toMatchObject({ value: 'mas', disabled: true })
    without.wrapper.unmount()
    answers.health = { status: 'ok', backend: 'bt-controller', orders: 2, controllers: ['bt', 'mas'] }
    const { wrapper } = await open(NewOrder, address)
    expect(items(wrapper)[1]).toMatchObject({ title: 'Agents (MAS)', disabled: false })
    const select = (label: string) => wrapper.findAllComponents({ name: 'VSelect' }).find((s: any) => s.props('label') === label)!
    select('Controller').vm.$emit('update:modelValue', 'mas')
    select('Sampled units').vm.$emit('update:modelValue', 'Every')
    await flushPromises()
    expect(wrapper.text()).toContain('no sampled units')
    select('Sampled units').vm.$emit('update:modelValue', 'All')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ product: VIAL, controller: 'mas' })
    wrapper.unmount()
  })
})

describe('Orders', () => {
  it('shows the orders and the chosen one with its commands, and no form', async () => {
    const { wrapper, press } = await open(Orders, '/modules/production/orders')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Order0002')
    expect(wrapper.text()).not.toContain('Order0001')
    await press('Release')
    expect(calls.filter(c => c.method === 'POST').map(c => c.path)).toEqual(['orders/2/release'])
    wrapper.unmount()
  })
  it('says who runs an order, and offers one for the agents neither the queue nor a recovery', async () => {
    answers.orders = [order(1, 'Interrupted', { controller: 'mas' }), order(2, 'Checked', { controller: 'mas' })]
    const { wrapper } = await open(Orders, '/modules/production/orders?order=2')
    expect(wrapper.text()).toContain('Run by: Agents (MAS).')
    expect(wrapper.findAll('button').map(b => b.text())).toEqual(expect.arrayContaining(['Release', 'Abort']))
    expect(wrapper.findAll('button').some(b => b.text() === 'Queue')).toBe(false)
    expect(wrapper.findComponent({ name: 'RecoveryPanel' }).exists()).toBe(false)
    wrapper.unmount()
  })
  it('opens the order the address names, also one that has ended', async () => {
    const { wrapper, router } = await open(Orders, '/modules/production/orders?order=1')
    expect(router.currentRoute.value.query).toEqual({})
    expect(calls.some(c => c.path === 'orders/1/units')).toBe(true)
    expect(wrapper.text()).toContain('Order0001')
    expect(wrapper.findAll('button').some(b => ['Release', 'Abort'].includes(b.text()))).toBe(false)
    wrapper.unmount()
  })
})

describe('What orders are made from', () => {
  it('has a shared process planned again', async () => {
    const { wrapper, press } = await open(SharedProcesses, '/')
    expect(wrapper.text()).toContain('2, last 2')
    await press('Plan again')
    expect(calls.find(c => c.method === 'POST')?.path).toBe('processes/Vial2mLProcess_0123456789ab/withdraw')
  })
  it('leads from a saved layout to an order on it', async () => {
    const { wrapper } = await open(SavedLayouts, '/')
    expect(wrapper.text()).toContain('StopperingModule E3')
    expect(wrapper.find('a').attributes('href')).toBe(`/modules/production/new-order?configuration=${LAYOUT}`)
  })
  it('shows neither without an order manager', async () => {
    answers = {}
    expect((await open(SharedProcesses, '/')).wrapper.text()).toBe('')
    expect((await open(SavedLayouts, '/')).wrapper.text()).toBe('')
  })
})
