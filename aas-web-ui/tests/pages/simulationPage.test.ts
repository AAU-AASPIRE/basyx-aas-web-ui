import type { LineConfig } from '../../src/pages/modules/Production/simulation/engine/config'
import type { RunResult } from '../../src/pages/modules/Production/simulation/engine/run'
import { Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAgents, lineRequest } from '../../src/pages/modules/Production/simulation/agents'
import { dockOf, labLine, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { gather } from '../../src/pages/modules/Production/simulation/engine/experiment'
import { poseAt } from '../../src/pages/modules/Production/simulation/engine/play'
import { run } from '../../src/pages/modules/Production/simulation/engine/run'
import { MOTION } from '../../src/pages/modules/Production/simulation/engine/table'
import { lineFromAas, placeAt } from '../../src/pages/modules/Production/simulation/fromAas'
import { wearSteel } from '../../src/pages/modules/Production/simulation/pharma'
import { createNest, GRIP, materials, NEST_FOOT, robotAngles, robotFrames, SLOTS } from '../../src/pages/modules/Production/simulation/scene'

const pose = (x: number, y: number, yaw: number) => ({ x, y, z: 0, roll: 0, pitch: 0, yaw })
/** The lab's modules as their AASs have them (ModuleBase, a corner of the plate), and a robot. */
const modules = [
  { name: 'CappingModuleAAS', pose: pose(0, 1200, -90) },
  { name: 'FillingModuleAAS', pose: pose(240, 1200, -90) },
  { name: 'InspectionModuleAAS', pose: pose(960, 480, 180) },
  { name: 'Stoppering2ModuleAAS', pose: pose(960, 720, 180) },
  { name: 'StopperingModuleAAS', pose: pose(-240, 240, 0) },
  { name: 'LoadingModuleAAS', pose: pose(-125, -125, 90) },
]
const geometry = { columns: 3, rows: 4 }

describe('the line from the AASs', () => {
  it('finds the place a module stands at', () => {
    expect(modules.map(module => placeAt(module.pose))).toEqual(['N1', 'N2', 'E2', 'E3', 'W2', undefined])
    expect(placeAt(pose(0, 0, 0))).toBeUndefined()
  })

  it('is the lab\'s when the AASs have the lab\'s line', () => {
    const found = lineFromAas({ geometry, modules, shuttles: 4 })
    expect(found).toMatchObject({ config: { shuttles: 4 }, left: [] })
    const places = (line: { modules: { kind: string, place: string }[] }) => line.modules.map(({ kind, place }) => `${kind} ${place}`).toSorted()
    expect(places((found as { config: ReturnType<typeof labLine> }).config)).toEqual(places(labLine()))
  })

  it('names the modules it cannot place, and says why there is no line', () => {
    expect(lineFromAas({ geometry, modules: [...modules, { name: 'Filling2ModuleAAS', pose: pose(240, 1200, -90) }], shuttles: 3 })).toMatchObject({ left: ['Filling2ModuleAAS'] })
    expect(lineFromAas({ modules, shuttles: 3 })).toHaveProperty('problem')
    expect(lineFromAas({ geometry: { columns: 4, rows: 4 }, modules, shuttles: 3 })).toHaveProperty('problem')
    expect(lineFromAas({ geometry, modules: [], shuttles: 3 })).toHaveProperty('problem')
  })
})

describe('the real agents', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** A run as the service gives it: without the places, which only the page has. */
  function answer (seed: number, more: Partial<RunResult> = {}) {
    const { modules, ...result } = run(labLine(), seed)
    return JSON.stringify({ ...result, modules: modules.map(({ place: _, ...module }) => module), agents: { plans: 70 + seed, gaveWay: 1, switched: 0, late: 0, heldUp: 2, collisions: 0 }, givenUp: 0, problems: ['near'], computing: 7, ...more })
  }
  /** A service whose answer comes in these pieces. */
  function serve (pieces: string[], status = 200) {
    const encoder = new TextEncoder()
    const fetched = vi.fn(async (_url: string, _init?: RequestInit) => new Response(new ReadableStream({
      start (stream) {
        for (const piece of pieces) {
          stream.enqueue(encoder.encode(piece))
        }
        stream.close()
      },
    }), { status }))
    vi.stubGlobal('fetch', fetched)
    return fetched
  }

  it('are asked for the line with its docks and times', () => {
    const line = labLine()
    const request = lineRequest({ ...line, modules: line.modules.map((module, i) => i === 0 ? { ...module, time: { mean: 5, spread: 0.5 }, faultEvery: 3 } : module) })
    expect(request.modules).toHaveLength(5)
    expect(request.modules[0]).toEqual({ id: 'Stoppering', kind: 'stoppering', dock: dockOf('stoppering', 'W2'), seconds: 5, spread: 0.5, faultEvery: 3, repair: 60 })
    expect(request.modules[4]).toMatchObject({ id: 'Stoppering 2', faultEvery: 0 })
    expect(request).toMatchObject({ shuttles: 3, vials: 12, network: { loss: 0 } })
    expect(request.motion.overhead).toBeCloseTo(0.1)
    expect(lineRequest({ ...line, motion: { overhead: MOTION.overhead + 0.5 } }).motion.overhead).toBeCloseTo(0.6)
  })

  it('are told of short fills, stocks and who refills them, and nobody else is', () => {
    expect(lineRequest(labLine())).not.toHaveProperty('stock')
    const line = { ...labLine(), short: 0.3, pieces: 7, person: 120, robot: 200 }
    expect(lineRequest(line)).toMatchObject({
      short: 0.3,
      stock: { stoppering: { capacity: 7, low: 2 }, capping: { capacity: 7, low: 2 } },
      refill: { ahead: true, by: [{ id: 'Operator', reach: 120, price: 60 }, { id: 'Mobile robot', reach: 200, price: 30 }] },
    })
    expect(lineRequest({ ...line, pieces: 1, robot: 0 })).toMatchObject({ stock: { capping: { capacity: 1, low: 0 } }, refill: { by: [{ id: 'Operator' }] } })
    expect(lineRequest({ ...line, control: 'scheduler' })).not.toHaveProperty('refill')
    expect(parseLine({ ...line, pieces: 2.5 })).toBeUndefined()
    const { short, pieces, person, robot, ahead, ...before } = labLine() // a line kept before there were any
    expect(parseLine(before)).toMatchObject({ short, pieces, person, robot, ahead })
  })

  it('bring the refills of their runs together', () => {
    const runs = [1, 2].map(seed => ({ ...run(labLine(), seed), refills: { trips: seed, stays: [], empty: { Capping: 10, Stoppering: 4 * seed } } }))
    expect(gather(labLine(), runs, 'agents').means?.refills).toEqual({ trips: 1.5, empty: 16 })
  })

  it('give each run as it ends, however their answer is cut', async () => {
    const text = `${answer(2)}\n${answer(1)}\n`
    const fetched = serve([text.slice(0, 700), text.slice(700, 701), text.slice(701)])
    const came: number[] = []
    const runs = await createAgents(() => 'http://lab:8097').runs(labLine(), [1, 2], { log: [1], each: ({ seed }) => came.push(seed) })
    expect(came).toEqual([2, 1])
    expect(runs.map(({ seed }) => seed)).toEqual([1, 2])
    expect(runs[0]!.modules.map(({ place }) => place)).toEqual(labLine().modules.map(({ place }) => place))
    expect(fetched.mock.calls[0]![0]).toBe('http://lab:8097/simulate/runs')
    expect(JSON.parse(fetched.mock.calls[0]![1]!.body as string)).toMatchObject({ seeds: [1, 2], log: [1] })
    expect(gather(labLine(), runs, 'agents')).toMatchObject({ by: 'agents', givenUp: 0, means: { agents: { plans: 71.5 }, computing: 7 } })
  })

  it('tell how far a run is before its end, to who asks for it', async () => {
    const { log, ...figures } = JSON.parse(answer(1)) as RunResult
    const early = { ...figures, ok: false, span: 12.5, log, partial: true }
    const fetched = serve([`${JSON.stringify(early)}\n${answer(1)}\n`])
    const came: [string, number][] = []
    const runs = await createAgents(() => 'http://lab:8099').runs(labLine(), [1], {
      log: [1],
      each: ({ span }) => came.push(['ended', span]),
      soFar: run => came.push(['partial' in run ? 'as it came' : 'so far', run.span]),
    })
    expect(came).toEqual([['so far', 12.5], ['ended', figures.span]])
    expect(runs).toHaveLength(1)
    expect(JSON.parse(fetched.mock.calls[0]![1]!.body as string).follow).toBe(true)
  })

  it('is the lab\'s scheduler\'s way of answering too', async () => {
    const line: LineConfig = { ...labLine(), control: 'scheduler' }
    const { agents: _, ...told } = JSON.parse(answer(1, { computing: 80 }))
    serve([`${JSON.stringify(told)}\n`])
    const runs = await createAgents(() => 'http://lab:8099').runs(line, [1])
    const outcome = gather(line, runs, 'scheduler')
    expect(outcome).toMatchObject({ by: 'scheduler', failed: 0, givenUp: 0 })
    expect(outcome.means!.agents).toBeUndefined()
    expect(parseLine(line)?.control).toBe('scheduler')
    // Until the service has answered, the page's own model stands in, as the central controller.
    // It takes nothing from the agents' ways, however they are set.
    expect(run({ ...line, network: 'slow', policy: 'nearest', lookAhead: 0 }, 1).span).toBe(run({ ...line, control: 'central' }, 1).span)
  })

  it('say what is wrong when they do not run it', async () => {
    const { runs } = createAgents(() => 'http://lab:8097')
    serve(['{"error": "shuttles is a whole number"}'], 400)
    await expect(runs(labLine(), [1])).rejects.toThrow('shuttles is a whole number')
    serve([`${answer(1)}\n`])
    await expect(runs(labLine(), [1, 2])).rejects.toThrow('broke off')
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(runs(labLine(), [1])).rejects.toThrow('does not answer')
  })

  it('counts the vials given up in the batches that ended', () => {
    const whole = JSON.parse(answer(1)) as RunResult
    expect(gather(labLine(), [whole, { ...whole, seed: 2, givenUp: 1, why: '1 of 12 vials given up' }], 'agents')).toMatchObject({ failed: 0, givenUp: 0.5, gaveUp: '1 of 12 vials given up' })
  })

  it('drive slanted ways and round corners', () => {
    const track = (move: object) => ({ start: [0, 0] as [number, number], moves: [{ t0: 0, t1: 5, a: [0, 0] as [number, number], h: 0, g: 0, ...move } as never] })
    const slanted = track({ b: [60, 80] })
    expect(poseAt(slanted, 5, MOTION)).toEqual([60, 80, 0])
    const [x, y] = poseAt(slanted, MOTION.overhead + 0.15, MOTION)
    expect(y / x).toBeCloseTo(80 / 60)
    const round = track({ b: [240, 240], corner: [0, 240], radius: 30 })
    expect(poseAt(round, 5, MOTION).slice(0, 2)).toEqual([240, 240])
    let [px, py] = [0, 0]
    let nearest = Infinity
    for (let t = 0; t < 5; t += 0.005) { // never jumps, never cuts the corner by more than the arc does
      const [x, y] = poseAt(round, t, MOTION)
      expect(Math.hypot(x - px, y - py)).toBeLessThan(MOTION.speed * 0.005 + 1e-6)
      nearest = Math.min(nearest, Math.hypot(x, y - 240))
      ;[px, py] = [x, y]
    }
    expect(nearest).toBeCloseTo(30 * (Math.SQRT2 - 1), 0)
  })
})

describe('the robots', () => {
  it('reach every place of the nests on both sides of them, and over them, without a stretched or folded arm', () => {
    for (const { x, z } of SLOTS) {
      for (const height of [NEST_FOOT, 0.26]) {
        // KUKA1: its base in the corner's middle, its X along the table's; the nests on the next plates, S1 and W1, their lips to the table's edge
        for (const [ahead, aside] of [[0.24 + x, -z], [-z, 0.24 - x]] as const) {
          const angles = robotAngles(ahead, aside, height)
          const vial = new Vector3(0, 0, GRIP).applyMatrix4(robotFrames(angles).at(-1)!)
          expect(vial.distanceTo(new Vector3(ahead, aside, height))).toBeLessThan(1e-6)
          for (const [i, [low, high]] of [[-170, 170], [-170, 50], [-110, 155], [-175, 175], [-120, 120]].entries()) {
            expect(angles[i]).toBeGreaterThan(low!)
            expect(angles[i]).toBeLessThan(high!)
          }
        }
      }
    }
  })

  it('have nests of 25 vials, shown as they are taken or put in', () => {
    const { object, show } = createNest('empty', 'vial')
    const count = () => object.children.filter(({ visible }) => visible).length
    show(0, 0)
    const empty = count()
    show(3, SLOTS.length)
    expect(count() - empty).toBe(22)
  })

  it('reach what they are sent to, with the gripper straight down', () => {
    for (const [x, y, z] of [[0.3, 0, 0.1], [0.25, 0.2, 0.15], [0.2, -0.25, 0.2]] as const) {
      const flange = robotFrames(robotAngles(x, y, z)).at(-1)!
      const at = new Vector3().setFromMatrixPosition(flange)
      const out = new Vector3().setFromMatrixColumn(flange, 2)
      expect(at.x).toBeCloseTo(x, 3)
      expect(at.y).toBeCloseTo(y, 3)
      expect(out.z).toBeCloseTo(-1, 3)
      expect(at.z).toBeGreaterThan(z)
    }
  })
})

describe('the line in an isolator', () => {
  const looks = () => Object.fromEntries(materials().map(([name, { color, metalness, roughness }]) => [name, `${color.getHexString()} ${metalness} ${roughness}`]))

  it('wears stainless steel, and afterwards what it wore before', () => {
    const lab = looks()
    wearSteel(true)
    const steel = looks()
    wearSteel(true) // again: what it wore before is not forgotten
    expect(looks()).toEqual(steel)
    expect(Object.keys(lab).filter(name => lab[name] !== steel[name])).toEqual(expect.arrayContaining(['case', 'slate', 'white', 'robot/white']))
    for (const name of ['glass', 'liquid', 'rubber', 'cap', 'robot/orange']) {
      expect(steel[name]).toBe(lab[name])
    }
    wearSteel(false)
    expect(looks()).toEqual(lab)
  })
})
