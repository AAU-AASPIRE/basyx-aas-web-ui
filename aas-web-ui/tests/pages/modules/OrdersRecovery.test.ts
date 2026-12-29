import type { Order } from '@/pages/modules/Production/orders/orders'
import type { Recovery } from '@/pages/modules/Production/orders/recovery'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import { partText, recovering, step } from '@/pages/modules/Production/orders/recovery'
import RecoveryPanel from '@/pages/modules/Production/orders/RecoveryPanel.vue'

const B = 'https://smartproductionlab.aau.dk/aas'
const UNIT = 'urn:uuid:12345678-aaaa', SHUTTLE = `${B}/PlanarShuttle2`, MODULE = `${B}/FillingModule`
const PLANNED = '2026-12-27T12:05:00.123456+00:00'

function recovery (more: Partial<Recovery> = {}): Recovery {
  return {
    id: `${B}/Order0007/recoveries/1`, requestedAt: '2026-12-27T12:00:00Z', units: [{ unit: UNIT, heldBy: SHUTTLE }], leftOut: [], inPlace: false, reasons: [], result: 'Planned', plannedAt: PLANNED,
    parts: [{ process: 'p1', unit: null, steps: ['PlanarShuttle1: Starting'], result: 'Planned' },
      { process: 'p2', unit: UNIT, steps: ['PlanarShuttle2: MoveToServicePoint', 'Operator1: RemoveUnit PlanarShuttle2'], result: 'Planned' }], ...more,
  }
}
function order (state: string, r?: Recovery, open = true) {
  return ({
    number: 7, id: `${B}/Order0007`, state, quantity: 5, progress: { admitted: 3, running: 1 }, recoveries: r ? [r] : [], deviations: open ? [{ state: 'Open' }] : [],
  }) as unknown as Order
}

function panel (o: Order, allowed = true) {
  const calls: { path: string, body: any }[] = []
  const question = { units: [{ unit: UNIT, task: 't', heldBy: SHUTTLE, onLine: true }], places: [MODULE, SHUTTLE], wrong: [{ resource: SHUTTLE, text: 'PlanarShuttle2 is Aborted' }, { resource: MODULE, text: 'FillingModule is Held' }] }
  vi.stubGlobal('fetch', vi.fn(async (path: string, options: RequestInit) => {
    calls.push({ path: path.split('order-manager/', 2)[1]!, body: options.body ? JSON.parse(options.body as string) : undefined })
    return { ok: true, json: async () => question }
  }))
  const wrapper = mount(RecoveryPanel, { props: { order: o, allowed }, global: { plugins: [createVuetify({ components })] } })
  const button = (text: string) => wrapper.findAll('button').find(b => b.text().includes(text))
  const press = async (text: string) => {
    await button(text)!.trigger('click')
    await flushPromises()
  }
  return { wrapper, calls, button, press }
}

beforeEach(() => vi.stubGlobal('ResizeObserver', class {
  observe () {} unobserve () {} disconnect () {}
})) // jsdom has none
afterEach(() => vi.unstubAllGlobals())

describe('the recovery of the line', () => {
  it('names each step\'s work and what it is done to, a capability not known by its own name', () => {
    expect(step('Operator1: RemoveUnit PlanarShuttle2')).toEqual({ resource: 'Operator1', text: 'take the unit off PlanarShuttle2 by hand at the service point', kind: 'person' })
    expect(step('Operator1: StartModule FillingModule')).toMatchObject({ text: 'put FillingModule right at the machine and start it', kind: 'person' })
    expect(step('PlanarShuttle2: MoveToServicePoint').kind).toBe('motion')
    expect(step('X: Polishing').text).toBe('Polishing')
    expect(partText(recovery().parts[1]!, recovery())).toBe('Take unit 12345678 off the line, from PlanarShuttle2')
    expect(partText({ process: null, steps: [], result: 'Planned' }, recovery())).toBe('Let go what is still held')
    expect([recovery(), recovery({ result: 'Running' })].map(r => recovering(order('Finished', r)))).toEqual([false, true])
  })

  it('is asked for while the order runs, which begins no more units', async () => {
    const { calls, press, button } = panel(order('Running'), false)
    expect(button('Make the other')).toBeUndefined()
    await press('Recover the line')
    expect(calls).toEqual([{ path: 'orders/7/recovery', body: { stop: false } }])
    const waiting = panel(order('Running', recovery({ result: 'Waiting', parts: [] })), false)
    expect(waiting.wrapper.text()).toContain('1 still on the line may end')
    await waiting.press('Stop these too')
    expect(waiting.calls.at(-1)!.body).toEqual({ stop: true })
  })

  it('asks where the units are before it is planned, and what is to be left as it is', async () => {
    const { calls, wrapper, press } = panel(order('Interrupted', recovery({ result: 'Asked', parts: [] })))
    await flushPromises()
    expect(wrapper.text()).toContain('where are these units now?')
    expect(wrapper.text()).toContain('FillingModule is Held')
    await wrapper.findAll('input[type=checkbox]')[1]!.setValue(false) // the module stays as it is
    wrapper.findComponent(components.VSelect).vm.$emit('update:modelValue', '')
    await flushPromises()
    await press('Plan it')
    expect(calls.map(c => c.path)).toEqual(['orders/7/recovery', 'orders/7/recovery/plan'])
    expect(calls[1]!.body).toEqual({ units: [{ unit: UNIT, heldBy: null }], leftOut: [MODULE], inPlace: false })
  })

  it('runs once the person approves the plan they see, and the order goes on', async () => {
    const { calls, wrapper, press, button } = panel(order('Interrupted', recovery()))
    expect(wrapper.text()).toContain('MOVE to the service point')
    expect(button('Approve and run')!.text()).toContain('then make the other 2')
    await press('Change it') // back to the question, and to the plan
    expect(wrapper.text()).toContain('where are these units now?')
    await press('Back to the plan')
    await press('Approve and run')
    expect(calls.at(-1)).toEqual({ path: 'orders/7/recovery/approve', body: { plannedAt: PLANNED } })
  })

  it('says why there is no plan, and asks again', async () => {
    const { wrapper } = panel(order('Finished', recovery({ result: 'Impossible', parts: [], reasons: ['no plan takes the unit off PlanarShuttle2'] })))
    await flushPromises()
    expect(wrapper.text()).toContain('no plan takes the unit off')
    expect(wrapper.text()).toContain('where are these units now?')
  })

  it('can be stopped, and says how it ended', async () => {
    const { press, calls } = panel(order('Finished', recovery({ result: 'Running' })), false)
    await press('Stop it')
    expect(calls.at(-1)!.path).toBe('orders/7/recovery/stop')
    const failed = panel(order('Interrupted', recovery({ result: 'Failed', endedAt: '2026-12-27T12:10:00Z', reasons: ['stopped on request'] })))
    expect(failed.wrapper.text()).toContain('did not end as planned')
    expect(failed.wrapper.text()).toContain('2 of 5 units are still to be made')
    await failed.press('Make the other 2')
    expect(failed.calls.at(-1)!.path).toBe('orders/7/continue')
  })

  it('is offered where something failed, and only while nothing else runs', () => {
    expect(panel(order('Finished', undefined, false)).wrapper.findAll('button')).toHaveLength(0)
    expect(panel(order('Finished'), false).button('Recover the line')!.attributes('disabled')).toBeDefined()
    expect(panel(order('Finished')).button('Recover the line')!.attributes('disabled')).toBeUndefined()
  })
})
