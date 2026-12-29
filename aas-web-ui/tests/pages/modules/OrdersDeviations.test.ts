import type { Deviation } from '@/pages/modules/Production/orders/deviations'
import type { Order } from '@/pages/modules/Production/orders/orders'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import { causeText, closureText, concernsText, openDeviations, reasonText } from '@/pages/modules/Production/orders/deviations'
import DeviationsPanel from '@/pages/modules/Production/orders/DeviationsPanel.vue'

const B = 'https://smartproductionlab.aau.dk/aas'
function deviation (more: Partial<Deviation> = {}): Deviation {
  return {
    id: `${B}/P/tasks/1/deviation`, state: 'Open', raisedAt: '2026-12-22T12:00:00Z', task: `${B}/P/tasks/1`, unit: 'urn:uuid:12345678-aaaa',
    concerns: [`${B}/PlanarShuttle2`, 'urn:uuid:12345678-aaaa'], resource: `${B}/PlanarShuttle2`,
    capability: `${B}/PlanarShuttle2/submodels/CapabilityDescription/AuxiliaryCapabilities/MoveToPosition`, message: 'timed out', ...more,
  }
}
const order = (...deviations: Deviation[]) => ({ number: 7, deviations }) as unknown as Order

function panel (d: Deviation) {
  const calls: { path: string, body: any }[] = []
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
    calls.push({ path, body: JSON.parse(options.body as string) })
    return { ok: true, json: async () => ({}) }
  }))
  const wrapper = mount(DeviationsPanel, { props: { order: order(d) }, global: { plugins: [createVuetify({ components })] } })
  const button = (text: string) => wrapper.findAll('button').find(b => b.text().includes(text))
  return { wrapper, calls, button }
}

beforeEach(() => vi.stubGlobal('ResizeObserver', class {
  observe () {} unobserve () {} disconnect () {}
})) // jsdom has none
afterEach(() => vi.unstubAllGlobals())

describe('an order\'s deviations', () => {
  it('say what failed, where, and what is left in question', () => {
    expect(causeText(deviation())).toBe('MoveToPosition on PlanarShuttle2 failed')
    expect(reasonText(deviation())).toBe('timed out')
    expect(causeText(deviation({ capability: undefined, node: '00 Occupying' }))).toBe('Occupying on PlanarShuttle2 failed')
    expect(causeText(deviation({ capability: undefined, resource: undefined, message: undefined }))).toBe('A task failed')
    expect(causeText(deviation({ callStatus: 'Cancelled' }))).toBe('Halted with the run, during MoveToPosition on PlanarShuttle2')
    expect(causeText(deviation({ callStatus: 'Cancelled', capability: undefined, resource: undefined }))).toBe('Halted with the run')
    expect(concernsText(deviation())).toBe('PlanarShuttle2, unit 12345678')
    expect(openDeviations(order(deviation(), deviation({ state: 'Closed' })))).toHaveLength(1)
  })

  it('are closed without a recovery with a reason, after what is not in order is shown', async () => {
    const { button, calls, wrapper } = panel(deviation())
    const left = ['PlanarShuttle2 is Aborted, in Production']
    vi.mocked(fetch).mockImplementation(async (path, options) => {
      calls.push({ path: path as string, body: JSON.parse(options!.body as string) })
      return { ok: true, json: async () => ({ unresolved: left }) } as Response
    })
    await button('Close without recovery')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(left[0])
    expect(button('Close it')!.attributes('disabled')).toBeDefined()
    await wrapper.find('textarea').setValue('the vial is out')
    await button('Close it')!.trigger('click')
    await flushPromises()
    expect(calls.at(-1)).toEqual({ path: expect.stringContaining('orders/7/deviation/close'), body: { deviation: deviation().id, reason: 'the vial is out', unresolved: left } })
    expect(button('Close it')).toBeUndefined()
  })

  it('show what changed, and keep the reason, where closing is refused', async () => {
    const { button, wrapper } = panel(deviation())
    let asked = 0
    vi.mocked(fetch).mockImplementation(async path => (path as string).endsWith('close')
      ? { ok: false, status: 409, json: async () => ({ reasons: ['it has changed'] }) } as Response
      : { ok: true, json: async () => ({ unresolved: asked++ ? ['the unit is still on PlanarShuttle2'] : [] }) } as Response)
    await button('Close without recovery')!.trigger('click')
    await flushPromises()
    await wrapper.find('textarea').setValue('gone')
    await button('Close it')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('it has changed')
    expect(wrapper.text()).toContain('still on PlanarShuttle2')
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('gone')
  })

  it('say how they were closed', () => {
    const first = deviation({ state: 'Closed', recovery: { result: 'Succeeded', approvedAt: 'A', endedAt: 'E' } })
    const at = (t?: string) => t ?? '–'
    expect(closureText(first, order(first), at)).toBe('Recovery approved A, closed E')
    const other = deviation({ id: 'x', state: 'Closed', closure: { at: 'T', closedWith: first.id } })
    expect(closureText(other, order(first, other), at)).toBe(`Closed T with the recovery of: MoveToPosition on PlanarShuttle2 failed, ${first.raisedAt}`)
    const whole = deviation({ closure: { at: 'T', closedWith: `${B}/Order0007/recoveries/1` } })
    expect(closureText(whole, { ...order(), id: `${B}/Order0007` }, at)).toBe('Closed T, once the line was brought back')
    expect(closureText(whole, { ...order(), id: `${B}/Order0008` }, at)).toBe('Closed T, once the line was brought back for Order0007')
    expect(closureText(deviation({ closure: { at: 'T', reason: 'gone' } }), order(), at)).toBe('Closed without a recovery T: gone')
  })

  it('offer nothing once closed, or while they are put right', () => {
    expect(panel(deviation({ state: 'Closed', closure: { at: 'T', reason: 'gone' } })).wrapper.findAll('button')).toHaveLength(0)
    expect(panel(deviation({ state: 'Approved' })).wrapper.findAll('button')).toHaveLength(0)
  })
})
