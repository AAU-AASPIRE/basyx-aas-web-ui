import type { Order } from '../../../src/pages/modules/Production/orders/orders'
import { describe, expect, it } from 'vitest'
import { ran, traceRange } from '../../../src/pages/modules/Production/orders/orders'

const hour = 3_600_000
const now = Date.parse('2026-12-21T12:00:00Z')
const order = (history: Order['history']) => ({ history }) as Order

describe('An order opens its trace', () => {
  it('only once it ran', () => {
    expect(ran(order([{ state: 'Created', at: '2026-12-21T11:00:00Z' }]))).toBe(false)
    expect(ran(order([{ state: 'Running', at: '2026-12-21T11:00:00Z' }, { state: 'Finished', at: '2026-12-21T11:10:00Z' }]))).toBe(true)
  })
  it('in the smallest range that holds its run', () => {
    const since = (ms: number) => order([{ state: 'Running', at: new Date(now - ms).toISOString() }])
    expect(traceRange(since(10 * 60_000), now)).toBe('-1h')
    expect(traceRange(since(5 * hour), now)).toBe('-1d')
    expect(traceRange(since(3 * 24 * hour), now)).toBe('-7d')
    expect(traceRange(since(20 * 24 * hour), now)).toBe('-30d')
  })
})
