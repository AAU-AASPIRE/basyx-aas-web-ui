import type { Real } from '../../src/pages/modules/Production/simulation/useField'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import { MOTION } from '../../src/pages/modules/Production/simulation/engine/table'
import { provideSimulation, type SimulationState } from '../../src/pages/modules/Production/simulation/useSimulation'

const real = (name: string, kind: string, connected = true): Real => ({ aas: `aas/${name}`, name, kind, connected, why: '', state: 6, doing: null, took: null, sensors: {} })

class Socket extends EventTarget {
  static OPEN = 1
  static made: Socket[] = []
  readyState = 1
  constructor (readonly url: string) {
    super()
    Socket.made.push(this)
  }

  send () {}
  close () {}
  tell (modules: Real[]) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ modules }) }))
  }
}

describe('what the line of the page is', () => {
  let page: ReturnType<typeof mount>
  let simulation: SimulationState
  beforeEach(async () => {
    Socket.made = []
    localStorage.clear()
    setActivePinia(createPinia())
    vi.stubGlobal('Worker', class {
      postMessage () {} terminate () {} addEventListener () {}
    })
    vi.stubGlobal('WebSocket', Socket)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).endsWith('/simulate')
      ? Response.json({ service: 'aaspire-mas', workers: 8, live: true, field: true, commands: false })
      : Promise.reject(new TypeError('not here'))))
    page = mount({ setup: () => {
      simulation = provideSimulation()
      return () => h('div')
    } })
    await flushPromises()
  })
  afterEach(() => {
    page.unmount()
    vi.unstubAllGlobals()
  })
  const sources = () => simulation.line.value.modules.map(({ kind, source }) => source ? `${kind} ${source}` : kind)

  it('is simulated at first, and asks no real module for anything', () => {
    expect(simulation.mode.value).toBe('simulation')
    expect(Socket.made).toHaveLength(0)
  })

  it('is mixed with the real modules one by one as they answer, until a hand changes it', async () => {
    simulation.setMode('mixed')
    await nextTick()
    expect(simulation.mode.value).toBe('simulation') // nobody has answered yet
    const socket = Socket.made[0]!
    socket.tell([real('CappingModule', 'capping'), real('FillingModule', 'filling', false)])
    await nextTick()
    expect(simulation.mode.value).toBe('mixed')
    expect(sources()).toEqual(['stoppering', 'capping shadow', 'filling', 'inspection', 'stoppering'])
    socket.tell([real('FillingModule', 'filling')])
    await nextTick()
    expect(sources()).toEqual(['stoppering', 'capping shadow', 'filling shadow', 'inspection', 'stoppering'])
    simulation.change(line => {
      line.modules[1]!.source = undefined
    })
    socket.tell([real('StopperingModule', 'stoppering')])
    await nextTick()
    expect(sources()).toEqual(['stoppering', 'capping', 'filling shadow', 'inspection', 'stoppering'])
  })

  it('is only watched as a shadow, and only simulated again after', async () => {
    simulation.setMode('mixed')
    await nextTick()
    Socket.made[0]!.tell([real('CappingModule', 'capping')])
    await nextTick()
    simulation.setMode('shadow')
    expect(simulation.mode.value).toBe('shadow')
    simulation.setMode('simulation')
    await nextTick()
    expect(simulation.mode.value).toBe('simulation')
    expect(sources().join(' ')).not.toContain('shadow')
    expect(simulation.line.value.motion).toEqual({}) // MOTION as it is
    expect(MOTION.speed).toBe(500)
  })
})
