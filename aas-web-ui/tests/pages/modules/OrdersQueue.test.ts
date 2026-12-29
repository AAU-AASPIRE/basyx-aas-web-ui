import type { Queue, QueuedOrder } from '@/composables/OrderManager'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import { amountText, placeText } from '@/composables/OrderManager'
import Orders from '@/pages/modules/Production/orders/OrdersSection.vue'
import QueuePanel from '@/pages/modules/Production/orders/QueuePanel.vue'

const B = 'https://smartproductionlab.aau.dk/aas'
const M = `${B}/StopperingModule`
function queued (more: Partial<QueuedOrder> = {}): QueuedOrder {
  const held = (amount: number) => ({ places: { [M]: 'Place_N1' }, holds: { [M]: { material: `${B}/RubberStopper13`, lot: null, amount } } })
  return {
    number: 2, id: `${B}/Order0002`, idShort: 'Order0002', product: 'p', quantity: 60, position: 1, configuration: null, layout: { [M]: 'Place_N1' }, start: held(40), end: held(2),
    changeover: { result: 'Planned', forecast: true, plannedAt: '2026-12-26T02:00:00+00:00', steps: ['Load StopperingModule with RubberStopper13: at least 62 pieces in it'], holds: [{ module: M, material: `${B}/RubberStopper13`, amount: 62, unit: 'piece' }] }, ...more,
  }
}
function panel (view: Partial<Queue>) {
  const calls: { path: string, body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
    calls.push({ path: path.split('order-manager/', 2)[1]!, body: JSON.parse(options.body as string) })
    return { ok: true, json: async () => ({}) }
  }))
  const wrapper = mount(QueuePanel, {
    props: { view: { running: false, said: '', waits: null, looking: false, turn: null, now: null, orders: [], ...view }, configurations: [], productName: () => 'Vial 2 mL' },
    global: { plugins: [createVuetify({ components })] },
  })
  const press = async (what: string) => {
    await wrapper.findAll('button').find(b => b.text().includes(what) || b.attributes('title') === what)!.trigger('click')
    await flushPromises()
  }
  return { wrapper, calls, press }
}

beforeEach(() => vi.stubGlobal('ResizeObserver', class {
  observe () {} unobserve () {} disconnect () {}
})) // jsdom has none
afterEach(() => vi.unstubAllGlobals())

describe('The queue', () => {
  it('shows what each order needs before it runs and what it leaves', () => {
    const text = panel({ orders: [queued()] }).wrapper.text()
    for (const part of ['1. Order0002', '60 × Vial 2 mL', 'To be approved', 'as the orders before it are expected to leave the line', 'at least 62 pieces in it', '40 pieces', '62 pieces', '2 pieces']) {
      expect(text).toContain(part)
    }
  })
  it('has the changeover a person saw approved, orders moved and the queue started', async () => {
    const { calls, press, wrapper } = panel({ orders: [queued({ number: 1, changeover: { result: 'NotNeeded' } }), queued()] })
    await press('Approve this changeover')
    await wrapper.findAll('button[title=Later]')[0]!.trigger('click')
    await flushPromises()
    await press('Take it out of the queue')
    await press('Start the queue')
    expect(calls).toEqual([
      { path: 'orders/2/changeover/approve', body: { plannedAt: '2026-12-26T02:00:00+00:00' } }, { path: 'orders/1/queue', body: { position: 2 } },
      { path: 'orders/1/unqueue', body: {} }, { path: 'queue/start', body: {} }])
    expect(wrapper.emitted('changed')).toHaveLength(4)
  })
  it('says why it stopped or what it waits for, and is not there without one', () => {
    expect(panel({ orders: [queued()], said: 'Order0001 was aborted: look at the line before the next one' }).wrapper.text()).toContain('Order0001 was aborted: look at the line before the next one.')
    expect(panel({ orders: [queued()], running: true, waits: 'the changeover of Order0002 waits to be approved' }).wrapper.text()).toContain('The changeover of Order0002 waits to be approved.')
    expect(panel({}).wrapper.text()).toBe('')
  })
  it('says places and amounts as a person does', () => {
    expect([placeText(`${B}/Line/submodels/Variables#Measurements.Coordinates.Place_N2`), placeText('Storage'), placeText(null)]).toEqual(['N2', 'in storage', 'nowhere known'])
    expect([amountText(1, 'piece'), amountText(122.996, 'mL'), amountText(null)]).toEqual(['1 piece', '123 mL', 'not known'])
  })
})

describe('A new order', () => {
  it.each([[[], true], [undefined, false]])('has a line configuration to choose, and says where one comes from: %j', async (kept, there) => {
    vi.stubGlobal('fetch', vi.fn(async (path: string) => ({ ok: !path.endsWith('configurations') || !!kept, status: 404, json: async () => path.endsWith('configurations') ? kept ?? {} : (path.endsWith('queue') ? undefined : []) })))
    const wrapper = mount(Orders, { global: { plugins: [createPinia(), createVuetify({ components })], stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.text().includes('Line configuration')).toBe(there)
    expect(wrapper.text().includes('None kept yet: make one on the Simulation page')).toBe(there)
    wrapper.unmount()
  })
})
