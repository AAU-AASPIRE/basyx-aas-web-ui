import type { Deviation, Recovery } from '@/pages/modules/Orders/deviations'
import type { Order } from '@/pages/modules/Orders/orders'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import { causeText, closureText, concernsText, openDeviations, reasonText, recovering, step } from '@/pages/modules/Orders/deviations'
import DeviationsPanel from '@/pages/modules/Orders/DeviationsPanel.vue'

const B = 'https://smartproductionlab.aau.dk/aas'
function deviation (more: Partial<Deviation> = {}): Deviation {
  return {
    id: `${B}/P/tasks/1/deviation`, state: 'Open', raisedAt: '2026-12-22T12:00:00Z', task: `${B}/P/tasks/1`, unit: 'urn:uuid:12345678-aaaa',
    concerns: [`${B}/PlanarShuttle2`, 'urn:uuid:12345678-aaaa'], resource: `${B}/PlanarShuttle2`,
    capability: `${B}/PlanarShuttle2/submodels/CapabilityDescription/AuxiliaryCapabilities/MoveToPosition`, message: 'timed out', ...more,
  }
}
function recovery (more: Partial<Recovery> = {}): Recovery {
  return {
    inPlace: false, result: 'Planned', plannedAt: '2026-12-22T12:05:00+00:00', steps: ['PlanarShuttle2: MoveToServicePoint', 'Operator1: RemoveUnit'], ...more,
  }
}
const order = (...deviations: Deviation[]) => ({ number: 7, deviations }) as unknown as Order

function panel (d: Deviation, allowed = true) {
  const calls: { path: string, body: any }[] = []
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
    calls.push({ path, body: JSON.parse(options.body as string) })
    return { ok: true, json: async () => ({}) }
  }))
  const wrapper = mount(DeviationsPanel, { props: { order: order(d), allowed }, global: { plugins: [createVuetify({ components })] } })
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
    expect(recovering(order(deviation({ recovery: recovery({ result: 'Running' }) })))).toBe(true)
  })

  it('name a step\'s work, a capability not known by its own name', () => {
    expect(step('Operator1: RemoveUnit')).toMatchObject({ resource: 'Operator1', kind: 'person' })
    expect(step('PlanarShuttle2: MoveToServicePoint').kind).toBe('motion')
    expect(step('X: Polishing').text).toBe('Polishing')
  })

  it('are planned first, and in place only where that is asked for', async () => {
    const { button, calls, wrapper } = panel(deviation())
    expect(button('Approve')).toBeUndefined()
    await button('Plan recovery')!.trigger('click')
    await flushPromises()
    await button('in place')!.trigger('click')
    await flushPromises()
    expect(calls.map(c => c.body.inPlace)).toEqual([false, true])
    expect(calls[0]!.path).toContain('orders/7/recovery')
    expect(wrapper.emitted('changed')).toHaveLength(2)
  })

  it('run once the person approves the plan they see', async () => {
    const { button, calls, wrapper } = panel(deviation({ recovery: recovery() }))
    expect(wrapper.text()).toContain('MOVE to the service point')
    await button('Approve and run')!.trigger('click')
    await flushPromises()
    expect(calls).toEqual([{ path: expect.stringContaining('orders/7/recovery/approve'), body: { deviation: deviation().id, plannedAt: '2026-12-22T12:05:00+00:00' } }])
  })

  it('warn of a removal in place, and close with nothing left to do', () => {
    expect(panel(deviation({ recovery: recovery({ inPlace: true }) })).wrapper.text()).toContain('reach over the table')
    expect(panel(deviation({ recovery: recovery({ steps: [] }) })).button('Approve and close')).toBeDefined()
  })

  it('are closed without a recovery with a reason, after what is not in order is shown', async () => {
    const { button, calls, wrapper } = panel(deviation(), false) // also while the line runs: nothing moves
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
    expect(calls.at(-1)).toEqual({ path: expect.stringContaining('orders/7/recovery/close'), body: { deviation: deviation().id, reason: 'the vial is out', unresolved: left } })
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
    const first = deviation({ state: 'Closed', recovery: recovery({ result: 'Succeeded', approvedAt: 'A', endedAt: 'E' }) })
    const at = (t?: string) => t ?? '–'
    expect(closureText(first, order(first), at)).toBe('Recovery approved A, closed E')
    const other = deviation({ id: 'x', state: 'Closed', closure: { at: 'T', closedWith: first.id } })
    expect(closureText(other, order(first, other), at)).toBe(`Closed T with the recovery of: MoveToPosition on PlanarShuttle2 failed, ${first.raisedAt}`)
    expect(closureText(deviation({ closure: { at: 'T', reason: 'gone' } }), order(), at)).toBe('Closed without a recovery T: gone')
  })

  it('wait while the line runs, and offer nothing once closed', () => {
    expect(panel(deviation(), false).button('Plan recovery')!.attributes('disabled')).toBeDefined()
    expect(panel(deviation({ state: 'Closed', recovery: recovery({ result: 'Succeeded' }) })).wrapper.findAll('button')).toHaveLength(0)
  })
})
