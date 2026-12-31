import type { TableMessage } from '../../src/pages/modules/Production/live'
import type { LineModule } from '../../src/pages/modules/Production/simulation/engine/config'
import type { Real } from '../../src/pages/modules/Production/simulation/useField'
import { flushPromises } from '@vue/test-utils'
import { Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { parseBatch } from '../../src/pages/modules/Production/live'
import { lineRequest } from '../../src/pages/modules/Production/simulation/agents'
import { dockOf, labLine, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { createRobot } from '../../src/pages/modules/Production/simulation/scene'
import { shadowOf } from '../../src/pages/modules/Production/simulation/shadow'
import { createTracks } from '../../src/pages/modules/Production/simulation/tracks'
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
    expect(followAll([{ kind: 'inspection', place: 'E2', aas: inspection.aas }], [inspection, { ...inspection, aas: 'aas/Another', connected: true }])).toEqual([{ kind: 'inspection', place: 'E2', aas: inspection.aas }]) // not taken for another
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
    expect(shadow.modules.N2).toEqual({ text: 'Filling, axis 40.0 mm', mark: 'busy', aas: filling.aas })
    expect(shadow.modules.E3).toMatchObject({ text: 'Aborted', mark: 'fault' })
    expect(shadow.modules.E2).toMatchObject({ text: 'out of reach', mark: 'out' })
    expect(shadow.modules.N1).toMatchObject({ text: 'not followed' })
    expect(shadow.robots).toEqual({ load: { name: 'Loading', text: 'Stopped', mark: 'soon', aas: 'aas/LoadingModule' } })
    expect(shadowOf([], [real('RejectingModule', 'rejecting')]).robots.reject?.name).toBe('Rejecting')
    expect(shadow.shuttles).toEqual([{ id: 1, unit: 'vial#3', pack: 'vial' }]) // one without a pose is not guessed at
    expect(shadowOf(modules, reals).shuttles).toEqual([])
    table.shuttles[0]!.product = 'cartridge'
    expect(shadowOf(modules, reals, table).shuttles).toEqual([{ id: 1, unit: 'vial#3', pack: 'cartridge' }])
  })
})

describe('what moves on the real line', () => {
  /** The source's clock is 1000 s ahead of the page's, a message takes 20 ms. */
  const AHEAD = 1000
  let now = 0
  const tracks = () => createTracks(() => now, { waited: () => undefined, now: () => 0.5 })
  const pose = (at: number, x: number, rz = 0) => ({ at: at + AHEAD, table: { name: 'T', state: 'Execute' }, shuttles: [{ id: 1, name: 'S1', state: 'Execute', x, y: 60, rz }] }) as TableMessage

  it('is shown where it was half a second ago by the clock of who measured it, however the messages came', () => {
    const line = tracks()
    now = 0.02
    line.told(pose(0, 100))
    for (let i = 0; i < 10; i++) { // 1000 mm/s from 9.98 s on, a sample every 20 ms, a batch every 100 ms, each some time under way
      const from = 9.98 + 0.1 * i
      now = from + 0.1 + (i % 3 === 0 ? 0.02 : 0.19)
      line.moved({ at: from + AHEAD, ms: [0, 20, 40, 60, 80, 100], of: { 1: [0, 20, 40, 60, 80, 100].flatMap(ms => [100 + 100 * i + ms, 60, 0]) } })
    }
    for (const time of [10, 10.333, 10.5, 10.91]) {
      const [x] = line.shuttle(1, time + 0.02 + 0.5)!
      expect(Math.abs(x! - (100 + 1000 * (time - 9.98)))).toBeLessThan(3) // 3 ms
    }
    expect(line.shuttle(1, 8)).toEqual([100, 60, 0]) // it stood until it moved
    expect(line.shuttle(1, 99)![0]).toBe(1100)
    expect(line.fastest.value).toBeCloseTo(1000)
    expect(line.moving()).toBe(true) // the picture is drawn anew only then
    now += 3
    expect(line.moving()).toBe(false)
    line.moved({ at: now + AHEAD, ms: [0], of: { 1: [1100.01, 60, 0] } })
    expect(line.moving()).toBe(false) // noise
  })

  it('needs no fast channel: the states of an older controller will do', () => {
    const line = tracks()
    for (const [at, x, rz] of [[0, 100, 179], [5, 110, 179], [5.1, 120, -179]] as const) {
      now = at + 0.02
      line.told(pose(at, x, rz))
    }
    expect(line.shuttle(1, 4.4 + 0.52)![0]).toBe(100) // nothing was said for five seconds: it stood
    const [x, , turn] = line.shuttle(1, 5.05 + 0.52)!
    expect([x, turn]).toEqual([expect.closeTo(115), expect.closeTo(180)]) // the short way round
    expect(line.shuttle(2, 5)).toBeUndefined()
  })

  it('is a module\'s axis by its controller\'s time, or when its value came', () => {
    const line = tracks()
    for (const [at, mm] of [[0, 0], [0.25, 3], [0.5, 6]] as const) {
      now = at + 0.1
      line.followed({ ...filling, axis: { at: at + AHEAD, mm } })
      line.followed({ ...stoppering, sensors: { 'LinearAxis/ActualPosition': mm } })
    }
    expect(line.axis(filling.aas, 0.35 + 0.6)).toBeCloseTo(0.35 * 12)
    expect(line.axis(stoppering.aas, 0.35 + 0.6)).toBeCloseTo(0.35 * 12)
    expect(line.axis('aas/CappingModule')).toBeUndefined()
  })

  it('is a robot\'s six joints', () => {
    const line = tracks()
    now = 0.1
    line.robotMoved('Loading', { at: AHEAD, ms: [0, 50], of: { axes: [0, -90, 90, 0, 90, 0, 10, -90, 90, 0, 90, 0] } })
    expect(line.joints('Loading', 0.025 + 0.05 + 0.5)![0]).toBeCloseTo(5)
    expect(line.joints('Unloading')).toBeUndefined()
    expect([line.robotMoves('Loading'), line.robotMoves('Unloading')]).toEqual([true, false])
    line.robotMoved('Unloading', { at: AHEAD, ms: [0, 50], of: { axes: [1, 2] } }) // not whole: left out
    expect(line.joints('Unloading')).toBeUndefined()
  })

  it('is a robot\'s hand on its way through its step, while nobody tells its joints', () => {
    const line = tracks()
    const loads = (more: Partial<Real>) => line.followed({ ...loading, state: 6, took: { mean: 9.5, spread: 0, n: 3 }, ...more }, 5000 + now)
    const hand = (time: number) => line.hand(loading.aas, time + 0.5)! // the picture is half a second behind
    now = 10
    loads({})
    expect(line.hand(loading.aas)).toBeUndefined() // it did nothing yet
    now = 21
    loads({ doing: 'Loading', began: 5020 }) // told a second late, by the service's clock
    now = 21.3
    loads({ doing: 'Loading', began: 5020 }) // the same step
    expect(hand(20)).toMatchObject({ from: 'rest', holds: false })
    expect(hand(23)).toEqual({ from: 'over from', to: 'from', part: expect.closeTo(0.5), holds: false })
    expect(hand(25)).toMatchObject({ from: 'over from', to: 'over to', holds: true })
    expect(hand(27.4)).toMatchObject({ from: 'to', to: 'to', holds: false }) // let go on the shuttle
    expect(line.moving(25)).toBe(true)
    now = 28.5 // a second sooner than it takes: home at once
    loads({ steps: [[5020, 5028.5, true]] })
    expect(hand(28.8)).toMatchObject({ to: 'rest', part: 1 })
    expect(line.moving(31)).toBe(false)

    now = 40
    loads({ doing: 'Loading', began: 5040 })
    now = 45
    loads({ state: 9, steps: [[5040, 5045, false]] })
    expect(hand(60)).toEqual(hand(45)) // failed: it stands where it was
    expect(hand(60).holds).toBe(true)
    expect(line.moving(60)).toBe(false)
    now = 70
    loads({ doing: 'Loading' }) // told without when it began, and not how long it takes
    expect(hand(73)).toMatchObject({ from: 'over from', to: 'from' })
    line.followed({ ...stoppering, doing: 'Stoppering' })
    expect(line.hand(stoppering.aas)).toBeUndefined() // no robot
  })

  it('is a robot\'s hand that takes and lets go when its gripper is told to', () => {
    const line = tracks()
    const grips = (time: number, closed: boolean, more: Partial<Real> = {}) => {
      now = time
      line.followed({ ...loading, state: 6, took: { mean: 9.5, spread: 0, n: 3 }, sensors: { 'Gripper/Closed': closed }, doing: 'Loading', began: 5000 + Math.floor(time / 20) * 20, ...more }, 5000 + now)
    }
    const hand = (time: number) => line.hand(loading.aas, time + 0.5)! // the picture is half a second behind
    grips(20.1, false)
    grips(23.9, true)
    grips(26.1, false) // a second sooner than loading does: Rejecting's way is shorter
    expect(hand(23.8)).toMatchObject({ from: 'from', to: 'from', holds: false })
    expect(hand(23.95).holds).toBe(true)
    expect(hand(26)).toMatchObject({ to: 'to', holds: true })
    expect(hand(26.2)).toMatchObject({ from: 'to', to: 'to', holds: false })
    grips(28.7, false, { doing: null, steps: [[5020, 5028.7, true]] })
    expect(hand(29.1)).toMatchObject({ to: 'rest', part: 1 })

    grips(40.1, true) // still closed from before: that is not the vial
    grips(40.3, false)
    expect(hand(47)).toMatchObject({ from: 'from', to: 'from', holds: false }) // it waits at the vial
    grips(48, true)
    expect(hand(47.6)).toMatchObject({ from: 'from', to: 'from', holds: false })
    expect(hand(59)).toMatchObject({ to: 'to', holds: true }) // and where the vial goes
    expect(line.moving(59)).toBe(true)
    grips(59.5, true, { doing: null, state: 9, began: 5040, steps: [[5040, 5059.5, false]] })
    expect(hand(70)).toMatchObject({ to: 'to', holds: true }) // failed with the vial in its hand

    grips(85, true) // first seen on its way
    expect(hand(84.9)).toMatchObject({ from: 'over from', to: 'over to', holds: true })
    grips(108, false)
    expect(hand(107.9)).toMatchObject({ from: 'to', holds: false }) // it let go before it was seen
  })

  it('is a module\'s axis, every value of it, when they are told in batches', () => {
    const line = tracks()
    now = 0.3
    line.axisMoved(filling.aas, { at: AHEAD, ms: [0, 100, 200], of: { axis: [0, 4, 6] } })
    expect(line.axis(filling.aas, 0.05 + 0.1 + 0.5)).toBeCloseTo(2)
    expect(line.axis(filling.aas, 0.15 + 0.1 + 0.5)).toBeCloseTo(5)
  })

  it('is as far behind as its values need to come in time, and no further', () => {
    const line = createTracks(() => now)
    const moves = (from: number, to: number, late: (i: number) => number) => {
      for (let i = 0; from + 0.1 * i < to; i++) {
        const at = from + 0.1 * i
        now = at + 0.1 + late(i)
        line.behind()
        line.moved({ at: at + AHEAD, ms: [0, 50, 100], of: { 1: [0, 50, 100].flatMap(ms => [1000 * at + ms, 60, 0]) } })
      }
      return line.behind()
    }
    expect(line.behind(0)).toBe(0.5)
    expect(moves(0, 10, () => 0.02)).toBeCloseTo(0.13, 2) // a value every 0.1 s
    expect(moves(10, 20, i => i % 10 === 0 ? 0.25 : 0.02)).toBeCloseTo(0.36, 2) // now and then one late
    expect(moves(20, 50, () => 0.02)).toBeCloseTo(0.13, 2) // that is over
    expect(moves(50, 60, i => i === 40 ? 0.7 : 0.02)).toBeCloseTo(0.13, 2) // a single one says nothing of the next
    let last = 0
    for (let i = 0; i < 100; i++) { // the picture never goes back
      now = 60 + 0.02 * i
      const [x] = line.shuttle(1)!
      expect(x).toBeGreaterThanOrEqual(last)
      last = x!
    }
  })

  it('takes a halt between two moves for no late value', () => {
    let now = 0
    const line = createTracks(() => now)
    for (let i = 0; i < 300; i++) { // an axis measured every 0.2 s that halts for 0.8 s after every second
      const at = 0.2 * i
      now = at + 0.02
      line.behind()
      if (i % 8 < 5) {
        line.axisMoved(filling.aas, { at: at + 1000, ms: [0], of: { axis: [i] } })
      }
    }
    expect(line.behind()).toBeCloseTo(0.33, 2)
    for (let i = 300; i < 600; i++) { // and says until when it stood
      const at = 0.2 * i
      now = at + 0.02
      line.behind()
      if (i % 8 < 5) {
        line.axisMoved(filling.aas, i % 8 ? { at: at + 1000, ms: [0], of: { axis: [i] } } : { at: at + 999.9, ms: [0, 100], of: { axis: [i - 4, i] } })
      }
    }
    expect(line.behind()).toBeCloseTo(0.23, 2)
  })

  it('is read only when it is a batch', () => {
    expect(parseBatch('{"at":1,"ms":[0],"of":{"1":[1,2,3]}}')?.of[1]).toEqual([1, 2, 3])
    for (const text of ['', '{}', '{"at":1,"ms":[0]}', '{"at":1,"ms":[0],"of":{"1":["x"]}}']) {
      expect(parseBatch(text)).toBeUndefined()
    }
  })

  it('puts the robot where its controller says it is', () => {
    const at = (axes: number[]) => {
      const robot = createRobot(0)
      robot.hold(axes)
      const tip = robot.vial.object.parent!.parent!.getWorldPosition(new Vector3())
      return [tip.x, tip.y, -tip.z].map(value => Math.round(1000 * value) + 0)
    }
    expect(at([0, -90, 90, 0, 0, 0])).toEqual([20 + 260 + 75, 345 + 260 + 20, 0]) // KUKA's drawing: arm up, forearm level
    expect(at([90, -90, 90, 0, 0, 0])).toEqual([0, 625, -355]) // its first axis turns clockwise, seen from above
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
      moduleSteps: [{ id: 'Stoppering', kind: 'stoppering', steps: [] }, { id: 'Filling', kind: 'filling', steps: [] }],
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
