import type { LiveOrder, LiveRow } from '../../src/pages/modules/Production/simulation/live'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { dockOf, labLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { MOTION } from '../../src/pages/modules/Production/simulation/engine/table'
import { changeAt, emptyLog, grow, HOMES, lineAfter, nextName, placeOf, standingAt, STARTS } from '../../src/pages/modules/Production/simulation/live'
import { createLive, follow } from '../../src/pages/modules/Production/simulation/useLive'

const began = { shuttles: [{ id: 1, start: [60, 60] as [number, number] }, { id: 2, start: [180, 60] as [number, number] }], motion: { ...MOTION, settle: 0 }, vials: 12, problems: [] }
const unit = (n: number, more = {}) => ({ n, shuttle: 1, t0: 0, t1: null, steps: [], rejected: false, ...more })
/** The lab's line as the service tells of it at first. */
const first: LiveRow = {
  t: 0,
  units: [unit(1), unit(2)],
  moduleSteps: [{ id: 'Stoppering', kind: 'stoppering', steps: [] }, { id: 'Capping', kind: 'capping', steps: [] }],
  modules: [{ t: 0, id: 'Stoppering', state: 'on', dock: dockOf('stoppering', 'W2') }, { t: 0, id: 'Capping', state: 'on', dock: dockOf('capping', 'N1') }],
  docks: { Capping: dockOf('capping', 'N1') },
}
const change = (t: number, state: 'on' | 'unplugged' | 'starting' | 'reset', place: 'W2' | 'W3' = 'W2') => ({ t, id: 'Stoppering', state, dock: dockOf('stoppering', place) })

describe('a live run\'s log', () => {
  it('grows by what is told', () => {
    let log = grow(emptyLog(began), first)
    const { shuttles } = log
    const move = { t0: 1, t1: 3, a: [60, 60] as [number, number], b: [60, 180] as [number, number], h: 0, g: 0 }
    log = grow(log, { t: 2, units: [unit(2, { shuttle: 2 })], moves: [[1, 0, move]], messages: [{ t: 1.5, delay: 0, from: 'a', to: 'b', type: 'book', lost: false }] })
    log = grow(log, { t: 4, moves: [[1, 0, { ...move, t1: 2.5 }]], messages: [{ t: 1.2, delay: 1, from: 'b', to: 'a', type: 'agree', lost: false }] })
    expect(log.units.map(({ shuttle }) => shuttle)).toEqual([1, 2])
    expect(log.shuttles[0]!.moves).toEqual([{ ...move, t1: 2.5 }]) // stopped on its way: told again
    expect(log.messages.map(({ t }) => t)).toEqual([1.2, 1.5])
    expect(log.shuttles).toBe(shuttles) // by which the picture knows that it is the same run
    expect(log.docks).toEqual(first.docks)
  })

  it('has what each module has left, and every refill', () => {
    const stocks = [{ id: 'Capping', stock: 'Caps', left: 2, capacity: 7, low: 2, coming: { by: 'Operator', at: 90 } }]
    const refills = [{ at: 'Capping', stock: 'Caps', by: 'Operator', t0: 91, t1: 110 }]
    const log = grow(grow(grow(emptyLog(began), first), { t: 40, stocks }), { t: 111, refills })
    expect(log).toMatchObject({ stocks, refills })
  })

  it('knows where each module stands, and whether it is plugged in', () => {
    const log = grow(grow(emptyLog(began), first), { t: 90, modules: [change(30, 'unplugged'), change(40, 'starting', 'W3'), change(88, 'reset', 'W3')] })
    const at = (t: number) => standingAt(log, t).find(({ id }) => id === 'Stoppering')
    expect(at(10)).toMatchObject({ place: 'W2', state: 'on', out: false })
    expect(at(35)).toMatchObject({ place: 'W2', state: 'unplugged', out: true, since: 30 })
    expect(at(89)).toMatchObject({ place: 'W3', state: 'reset', out: false })
    expect(changeAt(log, 'Filling', 89)).toBeUndefined()
    expect(log.moduleSteps.map(({ place }) => place)).toEqual(['W3', 'N1'])
    expect(placeOf('filling', [0, 0])).toBeUndefined()
  })

  it('leaves a line behind', () => {
    const line = labLine()
    line.modules[0]!.faultEvery = 7
    let log = grow(emptyLog(began), first)
    log = grow(log, { t: 50, modules: [change(30, 'unplugged'), change(40, 'starting', 'W3')], moduleSteps: [{ id: 'Filling 2', kind: 'filling', steps: [] }] })
    log = grow(log, { t: 60, modules: [{ t: 55, id: 'Filling 2', state: 'starting', dock: dockOf('filling', 'E3') }, { t: 58, id: 'Capping', state: 'unplugged', dock: dockOf('capping', 'N1') }] })
    expect(lineAfter(line, log).modules).toEqual([{ kind: 'stoppering', place: 'W3', faultEvery: 7 }, { kind: 'filling', place: 'E3' }])
    expect(nextName('filling', ['Filling', 'Filling 2'])).toBe('Filling 3')
  })
})

describe('the picture of a live run', () => {
  it('follows a little behind what is told, evenly and never past it', () => {
    let time = 0
    let told = 0
    const steps: number[] = []
    for (let frame = 1; frame <= 600; frame++) { // 10 s at 4 times the speed, a row every 0.2 s
      if (frame % 12 === 0) {
        told = frame / 60 * 4
      }
      const next = follow(time, told, 1 / 60, 4)
      expect(next).toBeLessThanOrEqual(told)
      steps.push(next - time)
      time = next
    }
    const last = steps.slice(300)
    expect(Math.min(...last)).toBeGreaterThan(0.8 * 4 / 60)
    expect(Math.max(...last)).toBeLessThan(1.2 * 4 / 60)
    expect(told - time).toBeLessThan(0.8 * 4)
  })

  it('jumps when it is far behind', () => {
    expect(follow(10, 100, 0.016, 4)).toBeCloseTo(98.4)
  })
})

describe('what a person does to a live run', () => {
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

  function begin () {
    const said: string[] = []
    const scope = effectScope()
    const [time, playing, speed] = [ref(0), ref(true), ref(4)]
    const live = scope.run(() => createLive({ line: shallowRef(labLine()), url: () => 'http://there:8097', time, playing, speed, say: text => said.push(text) }))!
    live.start()
    const socket = Socket.made[0]!
    socket.dispatchEvent(new Event('open'))
    socket.tell({ began })
    socket.tell(first)
    return { live, socket, said, scope, time, playing, speed, orders: () => socket.sent.slice(1) as LiveOrder[] }
  }

  it('asks the service for the line, at the speed chosen', async () => {
    const { live, socket, orders, playing, speed } = begin()
    expect(socket.url).toBe('ws://there:8097/simulate/live')
    expect(socket.sent[0].line.live).toEqual({ speed: 4, starts: STARTS, homes: HOMES })
    expect(live.run.value?.state).toBe('running')
    speed.value = 16
    playing.value = false
    await nextTick()
    expect(orders()).toEqual(expect.arrayContaining([{ do: 'speed', speed: 16 }, { do: 'pause' }]))
  })

  it('unplugs a module dragged off the table and plugs it in where it is put down', () => {
    const { live, socket, orders, said } = begin()
    live.drop({ kind: 'stoppering', from: 'W2', over: 'W2', taken: false }) // put back
    live.drop({ kind: 'stoppering', from: 'W2', over: 'N1', taken: true })
    expect(orders()).toEqual([])
    expect(said[0]).toContain('N1 is taken')
    live.drop({ kind: 'stoppering', from: 'W2', taken: false })
    socket.tell({ t: 31, modules: [change(30, 'unplugged')] })
    live.drop({ kind: 'stoppering', from: 'W2', over: 'W2', taken: false })
    live.drop({ kind: 'capping', from: 'N1', over: 'E3', taken: false })
    live.drop({ kind: 'filling', over: 'W3', taken: false })
    expect(orders()).toMatchObject([
      { do: 'unplug', id: 'Stoppering' },
      { do: 'plug', id: 'Stoppering', dock: dockOf('stoppering', 'W2') },
      { do: 'unplug', id: 'Capping' },
      { do: 'plug', id: 'Capping', dock: dockOf('capping', 'E3') },
      { do: 'add', module: { id: 'Filling 2', dock: dockOf('filling', 'W3') } },
    ])
  })

  it('keeps the list of modules while none of them changes', () => {
    const { live, socket } = begin()
    const before = live.shown.value
    socket.tell({ t: 1, counts: { plans: 3 } })
    expect(live.shown.value).toBe(before) // else a module being dragged would be put back
    expect(live.run.value?.counts).toEqual({ plans: 3 })
  })

  it('says so when the service breaks off, and is over when the page is left', () => {
    const { live, socket, said, scope } = begin()
    socket.close()
    expect(live.run.value).toMatchObject({ state: 'broken' })
    expect(said[0]).toContain('broke off')
    live.start()
    scope.stop()
    expect(Socket.made[1]!.readyState).toBe(3)
  })
})
