import type { Batch, TableMessage } from '../live'
import type { Step } from './hands'
import type { Real } from './useField'
import { goes, gripped, handAt, LASTS } from './hands'
import { ROBOT_KINDS } from './shadow'

/** Where the real things were when, by the clocks of those who measured it, so that the picture can go smoothly between two values and
 * nothing depends on how long a message took. The picture is as far behind as the values need to be there in time (``createPace``). */

/** Behind at first, and the least and the most, s. */
const BEHIND = 0.5
const LEAST = 0.12
const MOST = 1
/** On top of the longest wait for a value seen in the last ``LOOKS`` seconds, but for the ``ONCE`` seconds of the very longest: one stall,
 * the page's own or the network's, is no reason to lag behind for that long. */
const SPARE = 0.03
const LOOKS = 20
const ONCE = 1
/** So much quicker or slower than the time itself does the picture go while that changes. */
const CATCHES_UP = 0.1
const FALLS_BACK = 0.3
/** The picture is taken to move so long after the last change was told. */
const LINGERS = 1
/** After a longer silence something stood still until so long before its next value: who has nothing new to say says nothing, and what moves is
 * measured every 0.2 s at least. */
const HOLDS = 0.3
const KEEPS = 2
const JUMPS = 5
/** Less than this, mm or degrees, is the measurement's noise. */
const NOISE = 0.05

/** How far the picture is behind: one for all that moves, so that what belongs together is seen together. ``waited``: a value came so long
 * after the time of the one before it, both on this page's clock; until then that one had to do. */
export function createPace () {
  let behind = BEHIND
  let at: number | undefined
  let waits: { at: number, long: number }[] = [] // the longest of each while of ``ONCE``
  function waited (long: number, now: number) {
    const last = waits.at(-1)
    if (last && now - last.at < ONCE) {
      last.long = Math.max(last.long, long)
    } else {
      waits = [...waits.filter(wait => now - wait.at < LOOKS), { at: now, long }]
    }
  }
  function now (time: number): number {
    const passed = at === undefined ? 0 : Math.min(1, time - at)
    if (at === undefined || passed > 0) {
      at = time
    }
    const recent = waits.filter(wait => time - wait.at < LOOKS).map(({ long }) => long).toSorted((a, b) => b - a)
    const longest = recent[1] ?? recent[0]
    if (passed > 0 && longest !== undefined) { // while nothing moves nothing is learnt
      const wanted = Math.min(MOST, Math.max(LEAST, longest + SPARE))
      behind = wanted > behind ? Math.min(wanted, behind + FALLS_BACK * passed) : Math.max(wanted, behind - CATCHES_UP * passed)
    }
    return behind
  }
  return { waited, now }
}
export type Pace = ReturnType<typeof createPace>

interface Sample { at: number, values: number[], fine: boolean }

/** The values of one source, which has one clock. ``turns``: which of a sample's numbers are angles that go round (degrees). */
export function createFeed (pace: Pace, turns: number[] = []) {
  const tracks = new Map<string, Sample[]>()
  /** This page's clock less the source's, with the shortest way a message took. */
  let lag: number | undefined
  /** When something last moved, by this page's clock, and what it was at then. */
  let moved = -Infinity
  const seen = new Map<string, number[]>()
  /** When each thing's last change came. */
  const came = new Map<string, number>()

  /** ``samples`` of one thing in the order of their times (s), here at ``now`` (s of this page's clock). ``fine``: measured often, each with
   * its own time; between them no other is taken. */
  function push (id: string, samples: { at: number, values: number[] }[], now: number, fine = true) {
    const first = samples[0]
    const last = samples.at(-1)
    if (!first || !last) {
      return
    }
    const before = seen.get(id)
    const isAt = ({ values }: { values: number[] }) => before !== undefined && values.every((value, i) => Math.abs(value - before[i]!) <= NOISE)
    if (samples.some(sample => !isAt(sample))) {
      seen.set(id, last.values)
      moved = now
      const newest = tracks.get(id)?.at(-1)
      if (newest && lag !== undefined && now - (came.get(id) ?? -Infinity) < LINGERS) { // it was moving already
        // A halt is no wait: until the first of these it stood, if that says so, else until ``HOLDS`` before it.
        pace.waited(now - lag - Math.max(newest.at, isAt(first) ? first.at : first.at - HOLDS), now)
      }
      came.set(id, now)
    }
    const took = now - last.at
    lag = lag === undefined || took < lag ? took : lag + 0.01 * (took - lag)
    const known = tracks.get(id) ?? []
    const newest = known.at(-1)
    if (newest && last.at < newest.at - JUMPS) {
      known.length = 0 // its clock was set back
    } else if (newest && !fine && last.at <= newest.at + (newest.fine ? 0.15 : 0)) {
      return
    }
    const shown = now - lag - MOST - KEEPS
    const kept = known.filter(({ at }, i) => at < first.at && (known[i + 1]?.at ?? Infinity) > shown)
    tracks.set(id, [...kept, ...samples.map(({ at, values }) => ({ at, values, fine }))])
  }

  /** The values shown at ``now``. */
  function at (id: string, now: number): number[] | undefined {
    const samples = tracks.get(id)
    if (!samples || lag === undefined) {
      return undefined
    }
    const time = now - lag - pace.now(now)
    const next = samples.findIndex(sample => sample.at > time)
    if (next <= 0) {
      return (next === 0 ? samples[0] : samples.at(-1))!.values
    }
    const [a, b] = [samples[next - 1]!, samples[next]!]
    const from = Math.max(a.at, b.at - HOLDS)
    const part = Math.max(0, (time - from) / (b.at - from))
    return a.values.map((value, i) => {
      const left = b.values[i]! - value
      return value + part * (turns.includes(i) ? ((left % 360) + 540) % 360 - 180 : left)
    })
  }
  return { push, at, moved: () => moved }
}

/** A batch's samples of one thing, ``size`` numbers each. */
function samplesOf ({ at, ms, of }: Batch, id: string, size: number) {
  const values = of[id] ?? []
  return values.length === ms.length * size ? ms.map((after, i) => ({ at: at + after / 1000, values: values.slice(i * size, (i + 1) * size) })) : []
}

/** Everything that moves on the real line. */
export function createTracks (clock = () => performance.now() / 1000, pace = createPace()) {
  const table = createFeed(pace, [2])
  const feeds = new Map<string, ReturnType<typeof createFeed>>() // a robot, a module's axis: each has its own controller's clock
  const feed = (id: string) => {
    const found = feeds.get(id) ?? createFeed(pace)
    feeds.set(id, found)
    return found
  }
  /** The highest speed of a shuttle seen, mm/s: held for a tenth of a second at least. */
  const fastest = ref(0)

  function told ({ at, shuttles }: TableMessage) {
    for (const { id, x, y, rz } of shuttles) {
      if ([x, y, rz].every(value => Number.isFinite(value))) {
        table.push(String(id), [{ at, values: [x!, y!, rz!] }], clock(), false)
      }
    }
  }
  function moved (batch: Batch) {
    for (const id of Object.keys(batch.of)) {
      const samples = samplesOf(batch, id, 3)
      table.push(id, samples, clock())
      const [a, b] = [samples[0], samples.at(-1)]
      if (a && b && b.at - a.at >= 0.08) {
        fastest.value = Math.max(fastest.value, Math.hypot(b.values[0]! - a.values[0]!, b.values[1]! - a.values[1]!) / (b.at - a.at))
      }
    }
  }
  const robotMoved = (module: string, batch: Batch) => feed(`robot ${module}`).push('axes', samplesOf(batch, 'axes', 6), clock())
  const axisMoved = (aas: string, batch: Batch) => feed(aas).push('axis', samplesOf(batch, 'axis', 1), clock())
  /** A module's axis, with the time its controller gives; from a service that does not pass it on, when it came. And a robot's step, for its
   * hand; ``service``: what the clock says now by which it is told when the step began. */
  function followed (real: Real, service?: number) {
    const { aas, connected, axis, sensors } = real
    const mm = axis?.mm ?? sensors['LinearAxis/ActualPosition']
    if (connected && typeof mm === 'number') {
      feed(aas).push('axis', [{ at: axis?.at ?? clock(), values: [mm] }], clock(), false)
    }
    if (real.kind in ROBOT_KINDS) {
      stepped(real, service)
    }
  }
  /** The last step of each robot; ``told``: when it began as the service has it. */
  const steps = new Map<string, Step & { told?: number }>()
  function stepped ({ aas, connected, doing, began, took, steps: past, sensors }: Real, service?: number) {
    const now = clock()
    const last = steps.get(aas)
    const open = last !== undefined && last.ended === undefined
    const closed = sensors['Gripper/Closed']
    const grip = <T extends Step>(step: T): T => connected && typeof closed === 'boolean' ? { ...step, ...gripped(step, closed, now) } : step
    if (connected && doing) {
      const told = began ?? undefined
      if (open && last.told === told) {
        steps.set(aas, grip(last))
      } else {
        const ago = told === undefined || service === undefined ? 0 : Math.max(0, service - told)
        steps.set(aas, grip({ began: now - ago, length: took?.mean ?? LASTS, told }))
      }
    } else if (open) {
      steps.set(aas, { ...grip(last), ended: now, failed: !connected || past?.at(-1)?.[2] === false })
    }
  }
  return {
    fastest: readonly(fastest),
    told,
    moved,
    robotMoved,
    axisMoved,
    followed,
    /** How far the picture is behind the line, s. */
    behind: (now = clock()) => pace.now(now),
    shuttle: (id: number, now = clock()) => table.at(String(id), now),
    /** Whether the picture of it changes: something moved lately. */
    moving: (now = clock()) => [table, ...feeds.values()].some(feed => now - feed.moved() < LINGERS) || [...steps.values()].some(step => goes(step, now - LINGERS - pace.now(now))),
    /** mm below its home. */
    axis: (aas: string, now = clock()) => feeds.get(aas)?.at('axis', now)?.[0],
    /** The six joints' angles, degrees, as the robot has them. */
    joints: (module: string, now = clock()) => feeds.get(`robot ${module}`)?.at('axes', now),
    /** Whether the picture of a robot moves, by its joints. */
    robotMoves: (module: string, now = clock()) => now - (feeds.get(`robot ${module}`)?.moved() ?? -Infinity) < LINGERS,
    /** Where a robot's hand is in its step, for one whose joints nobody tells; nothing before its first step seen. */
    hand: (aas: string, now = clock()) => {
      const step = steps.get(aas)
      return step && handAt(step, now - pace.now(now))
    },
  }
}
export type Tracks = ReturnType<typeof createTracks>
