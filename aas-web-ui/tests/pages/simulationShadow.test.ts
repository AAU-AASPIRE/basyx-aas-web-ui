import type { TableMessage } from '../../src/pages/modules/Production/live'
import type { LineModule } from '../../src/pages/modules/Production/simulation/engine/config'
import type { Real } from '../../src/pages/modules/Production/simulation/useField'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { lineRequest } from '../../src/pages/modules/Production/simulation/agents'
import { dockOf, labLine, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { nearer, shadowOf, turnNearer } from '../../src/pages/modules/Production/simulation/shadow'
import { about, candidates, createField, followAll } from '../../src/pages/modules/Production/simulation/useField'
import { createLive } from '../../src/pages/modules/Production/simulation/useLive'

const real = (name: string, kind: string, more: Partial<Real> = {}): Real => ({ aas: `aas/${name}`, name, kind, connected: true, why: '', state: 6, doing: null, took: null, sensors: {}, ...more })
const filling = real('FillingModule', 'filling', { doing: 'Filling', took: { mean: 10.62, spread: 0.1, n: 4 }, sensors: { 'LinearAxis/ActualPosition': 40, 'LinearAxis/AtHome': false } })
const stoppering = real('StopperingModule', 'stoppering')
const second = real('Stoppering2Module', 'stoppering', { state: 9 })
const inspection = real('InspectionModule', 'inspection', { connected: false, state: 0 })
const loading = real('LoadingModule', 'loading', { state: 2 })
const reals = [filling, stoppering, second, inspection, loading]

class Socket extends EventTarget {
  static OPEN = 1
  static made: Socket[] = []
  readyState = 1
  sent: any[] = []
  constructor (readonly url: string) {
    super()
    Socket.made.push(this)
  }

  send (text: string) {
    this.sent.push(JSON.parse(text))
  }

  close () {
    this.readyState = 3
    this.dispatchEvent(new Event('close'))
  }

  tell (row: object) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(row) }))
  }
}
beforeEach(() => {
  Socket.made = []
  vi.stubGlobal('WebSocket', Socket)
})
afterEach(() => vi.unstubAllGlobals())

describe('the real modules', () => {
  it('are followed from when they are wanted, and only listened to', async () => {
    const wanted = ref(false)
    const scope = effectScope()
    const field = scope.run(() => createField(() => 'http://there:8097', () => wanted.value))!
    expect(Socket.made).toHaveLength(0)
    wanted.value = true
    await nextTick()
    const socket = Socket.made[0]!
    expect(socket.url).toBe('ws://there:8097/simulate/shadow')
    socket.tell({ modules: [filling, stoppering] })
    socket.tell({ modules: [{ ...stoppering, state: 9 }] })
    expect(field.reals.value.map(({ name, state }) => [name, state])).toEqual([['FillingModule', 6], ['StopperingModule', 9]])
    expect(field.of('aas/FillingModule')?.took?.n).toBe(4)
    socket.close() // the service went: nothing old is shown as if it were now
    expect(field.reals.value).toEqual([])
    expect(field.trouble.value).toContain('http://there:8097')
    scope.stop()
    expect(socket.sent).toEqual([])
  })

  it('are paired with the line\'s, those that do not answer left to the simulation', () => {
    const line: LineModule[] = [{ kind: 'stoppering', place: 'W2' }, { kind: 'inspection', place: 'E2', aas: inspection.aas }, { kind: 'stoppering', place: 'E3', aas: stoppering.aas }, { kind: 'capping', place: 'N1' }]
    expect(followAll(line, reals)).toEqual([
      { kind: 'stoppering', place: 'W2', aas: second.aas, source: 'shadow' },
      { kind: 'inspection', place: 'E2', aas: inspection.aas },
      { kind: 'stoppering', place: 'E3', aas: stoppering.aas, source: 'shadow' },
      { kind: 'capping', place: 'N1' },
    ])
    const followed = followAll(line, reals)
    expect(candidates(followed[0]!, followed, reals)).toEqual([second]) // the other one is taken
  })

  it('are told of in a line', () => {
    expect(about(filling)).toBe('Execute, Filling runs, axis 40.0 mm, 10.6 s a vial (4 seen)')
    expect(about(inspection)).toBe('out of reach')
  })
})

describe('the digital shadow', () => {
  const table = { at: 0, table: { name: 'Table', state: 'Execute' }, shuttles: [{ id: 1, name: 'Shuttle1', state: 'Execute', x: 120, y: 360, rz: 90, unit: 'vial#3' }, { id: 2, name: 'Shuttle2', state: 'Aborted' }] } as TableMessage

  it('shows every module and shuttle as its data has it', () => {
    const modules: LineModule[] = [{ kind: 'filling', place: 'N2', aas: filling.aas }, { kind: 'stoppering', place: 'E3', aas: second.aas }, { kind: 'inspection', place: 'E2', aas: inspection.aas }, { kind: 'capping', place: 'N1', aas: 'aas/other' }]
    const shadow = shadowOf(modules, reals, table)
    expect(shadow.modules.N2).toEqual({ text: 'Filling, axis 40.0 mm', mark: 'busy', down: 0.04 })
    expect(shadow.modules.E3).toMatchObject({ text: 'Aborted', mark: 'fault' })
    expect(shadow.modules.E2).toMatchObject({ text: 'out of reach', mark: 'out', down: 0 })
    expect(shadow.modules.N1).toMatchObject({ text: 'not followed' })
    expect(shadow.robots).toEqual({ load: { name: 'Loading', text: 'Stopped', mark: 'soon' } })
    expect(shadowOf([], [real('RejectingModule', 'rejecting')]).robots.scrap?.name).toBe('Rejecting')
    expect(shadow.shuttles).toEqual([{ id: 1, x: 120, y: 360, turn: 90, unit: 'vial#3' }]) // one without a pose is not guessed at
    expect(shadowOf(modules, reals).shuttles).toEqual([])
  })

  it('goes after what is told, the short way round', () => {
    expect(nearer(0, 10, 0.05, 60)).toBeCloseTo(10 - 10 / Math.E)
    expect(nearer(0, 300, 0.01, 60)).toBe(300)
    expect(turnNearer(179, -179, 0)).toBeCloseTo(-181)
    expect(turnNearer(-181, -179, 1)).toBeCloseTo(-179)
  })
})

describe('real modules in a live run', () => {
  const line = () => {
    const config = labLine()
    Object.assign(config.modules[0]!, { source: 'shadow', aas: stoppering.aas })
    Object.assign(config.modules[1]!, { source: 'real', aas: 'aas/CappingModule' })
    return config
  }

  it('are named to the service, which hears nothing of them otherwise', () => {
    expect(lineRequest(line(), true).modules.map(({ source, aas }: any) => [source, aas]).slice(0, 3)).toEqual([['shadow', stoppering.aas], ['real', 'aas/CappingModule'], [undefined, undefined]])
    expect(JSON.stringify(lineRequest(line()))).not.toContain('aas')
    expect(parseLine(line())?.modules[1]?.source).toBe('real')
    expect(parseLine({ ...line(), modules: [{ kind: 'filling', place: 'N2', source: 'real' }] })).toBeUndefined() // of which module?
  })

  it('keep the run to the real time, and say what they do', async () => {
    const [time, playing, speed] = [ref(0), ref(true), ref(16)]
    const scope = effectScope()
    const live = scope.run(() => createLive({ line: shallowRef(line()), url: () => 'http://there', time, playing, speed, say: () => {} }))!
    live.start()
    const socket = Socket.made[0]!
    socket.dispatchEvent(new Event('open'))
    expect(speed.value).toBe(1)
    expect(socket.sent[0].line.live.speed).toBe(1)
    socket.tell({ began: { shuttles: [], motion: {}, vials: 12, problems: [] } })
    socket.tell({
      t: 0,
      stations: [{ id: 'Stoppering', kind: 'stoppering', steps: [] }, { id: 'Filling', kind: 'filling', steps: [] }],
      modules: [{ t: 0, id: 'Stoppering', state: 'at the module', dock: dockOf('stoppering', 'W2') }, { t: 0, id: 'Filling', state: 'on', dock: dockOf('filling', 'N2') }],
      real: [{ id: 'Stoppering', ...stoppering, state: 2 }],
    })
    playing.value = false
    await flushPromises()
    expect(socket.sent).toHaveLength(1) // only the picture stops
    expect(live.now.value.map(({ id, source, state }) => [id, source, state])).toEqual([['Stoppering', 'shadow', 'at the module'], ['Filling', undefined, 'on']])
    expect(about(live.run.value!.real.Stoppering)).toBe('Stopped')
    scope.stop()
  })
})
