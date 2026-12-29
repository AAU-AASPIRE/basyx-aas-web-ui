import type { Job } from '../../src/pages/modules/Production/simulation/engine/experiment'
import type { SimulationState } from '../../src/pages/modules/Production/simulation/useSimulation'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, shallowRef } from 'vue'
import { labLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { run } from '../../src/pages/modules/Production/simulation/engine/run'
import { digits } from '../../src/pages/modules/Production/simulation/format'
import { provideSimulation, SEEDS } from '../../src/pages/modules/Production/simulation/useSimulation'

const model = vi.fn((jobs: Job[], options: { log?: boolean } = {}) => Promise.resolve(jobs.map(({ config, seed }) => run(config, seed, options.log))))
vi.mock('../../src/pages/modules/Production/simulation/pool', () => ({
  Dropped: class extends Error {},
  createPool: () => ({ runs: model, drop: () => {}, close: () => {} }),
}))
vi.mock('../../src/pages/modules/Production/useLine', () => ({
  useLine: () => ({ models: shallowRef([]), modules: shallowRef([]), geometry: shallowRef(), table: shallowRef(), line: shallowRef(), members: shallowRef(new Set()), loading: shallowRef(false), refresh: () => {} }),
}))
vi.mock('../../src/pages/modules/Production/configure/useRepository', () => ({ useRepository: () => ({}) }))
vi.mock('@/store/InfrastructureStore', () => ({ useInfrastructureStore: () => ({ getAASRepoURL: 'http://lab:8081' }) }))

/** The runs are computed here, in the test's own thread: on a busy computer that takes a while. */
const RUNS = 30_000

describe('the runs of a line', { timeout: 2 * RUNS }, () => {
  let asked: string[]
  let page: ReturnType<typeof mount>
  let there: boolean

  beforeEach(() => {
    asked = []
    there = true
    model.mockClear()
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (!there) {
        throw new TypeError('Failed to fetch')
      }
      if (!url.endsWith('/simulate/runs')) {
        return Response.json({ workers: 2 })
      }
      asked.push(String(init!.body))
      const { seeds } = JSON.parse(String(init!.body)) as { seeds: number[] }
      return new Response(seeds.map(seed => `${JSON.stringify(run(labLine(), seed, seed === 1))}\n`).join(''))
    }))
  })
  afterEach(() => {
    page.unmount()
    vi.unstubAllGlobals()
  })

  async function open (stored = {}) {
    localStorage.setItem('production.simulation', JSON.stringify(stored))
    let state: SimulationState | undefined
    page = mount(defineComponent({
      setup () {
        state = provideSimulation()
        return () => h('div')
      },
    }))
    await vi.waitFor(() => expect(state!.engine.value === 'model' || state!.service.value.state !== 'asking').toBe(true))
    return state!
  }
  /** Longer than a line has to stay as it is before a service runs it. */
  const settled = () => new Promise(resolve => setTimeout(resolve, 750))

  it('wait until somebody asks for them', async () => {
    const page = await open()
    await settled()
    expect([asked.length, model.mock.calls.length, page.ran.value, page.log.value]).toEqual([0, 0, false, undefined])
    void page.simulate()
    await vi.waitFor(() => expect(page.outcome.value).toMatchObject({ by: 'agents', runs: SEEDS }), RUNS)
    expect(asked).toHaveLength(1)
    expect(page.log.value).toBeDefined()
  })

  it('are put away with a change of the line, and not begun again', async () => {
    const page = await open()
    void page.simulate()
    await vi.waitFor(() => expect(page.outcome.value?.by).toBe('agents'), RUNS)
    page.change(line => {
      line.shuttles++
    })
    expect([page.ran.value, page.outcome.value, page.log.value]).toEqual([false, undefined, undefined])
    await settled()
    expect(asked).toHaveLength(1)
  })

  it('are shown from the first one while it is computed', async () => {
    const whole = run(labLine(), 1, true)
    const upTo = (span: number) => `${JSON.stringify({ ...whole, ok: false, span, partial: true })}\n`
    let more: ReadableStreamDefaultController<Uint8Array>
    const page = await open()
    const answer = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => url.endsWith('/simulate/runs')
      ? new Response(new ReadableStream<Uint8Array>({
          start (controller) {
            more = controller
          },
        }))
      : answer(url, init)))
    const say = (text: string) => more.enqueue(new TextEncoder().encode(text))
    void page.simulate()
    await vi.waitFor(() => expect(more).toBeDefined(), RUNS)
    expect(page.growing.value).toBe(false)

    page.time.value = 40 // the quick model's run has been playing meanwhile
    say(upTo(10))
    await vi.waitFor(() => expect(page.growing.value).toBe(true))
    expect([page.time.value, page.span.value, page.playedBy.value]).toEqual([0, 10, 'agents'])
    for (let i = 0; i < 2000; i++) {
      page.tick(1 / 60)
    }
    expect(page.time.value).toBeGreaterThan(9.9) // it waits where the run is computed
    expect(page.time.value).toBeLessThanOrEqual(10)
    say(upTo(30))
    await vi.waitFor(() => expect(page.span.value).toBe(30))
    page.tick(0.1)
    expect(page.time.value).toBeGreaterThan(10)

    const here = page.time.value
    say(`${JSON.stringify(whole)}\n`)
    await vi.waitFor(() => expect(page.growing.value).toBe(false))
    expect([page.time.value, page.span.value]).toEqual([here, whole.span]) // and goes on from there
    page.rest()
    expect([page.log.value, page.growing.value]).toEqual([undefined, false])
  })

  it('stop before the service is asked', async () => {
    const page = await open()
    void page.simulate()
    page.rest()
    await settled()
    expect([asked.length, page.running.value, page.outcome.value]).toEqual([0, undefined, undefined])
  })

  it('follow each change on the quick model, once it is chosen', async () => {
    const page = await open({ engine: 'model' })
    expect(model).not.toHaveBeenCalled()
    page.change(line => {
      line.shuttles++
    })
    await vi.waitFor(() => expect(page.outcome.value).toMatchObject({ by: 'model', config: { shuttles: labLine().shuttles + 1 } }))
    page.engine.value = 'real'
    await nextTick()
    expect(page.ran.value).toBe(false)
    expect(asked).toHaveLength(0)
  })

  it('are the quick model\'s when the service is away', async () => {
    there = false
    const page = await open()
    void page.simulate()
    await vi.waitFor(() => expect(page.outcome.value?.by).toBe('model'))
    expect(page.running.value).toBeUndefined()
  })

  it('say what a line lacks before it is run', async () => {
    const page = await open()
    page.change(line => {
      line.modules = line.modules.filter(({ kind }) => kind !== 'filling')
    })
    expect(page.problems.value).toHaveLength(1)
    void page.simulate()
    expect(page.ran.value).toBe(false)
  })

  it('leave the kept lines of the browser\'s store to a button', async () => {
    const page = await open({ kept: [labLine()] })
    expect(page.keptLack.value).toBe(1)
    const runs = page.runKept()
    expect(page.keptLack.value).toBe(0)
    await runs
    expect(page.kept.value[0]!.outcomes.agents).toMatchObject({ runs: SEEDS })
    expect([page.keptLack.value, asked.length]).toEqual([0, 1])
  })
})

it('numbers are written as before', () => {
  expect([digits(1234.56), digits(1234.56, 1), digits(0.5, 2), digits(Number.NaN)]).toEqual(['1,235', '1,234.6', '0.50', '–'])
})
