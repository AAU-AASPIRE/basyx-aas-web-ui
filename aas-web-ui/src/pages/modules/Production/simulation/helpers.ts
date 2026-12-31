import type { Place } from './engine/config'
import type { Refill, StockNow } from './engine/run'
import type * as THREE from 'three'
import { PLACES } from './engine/config'

/** Those who refill the modules, a person or the mobile robot: where they are at a moment of a run. The run says only when they are at a
 * module; the way there and back is drawn, not simulated. How they look is in operator.ts and mobileRobot.ts. */

export const FLOOR = -0.96
/** Their way round the line: outside the modules and the isolator, from the south-west corner over the north side to the south-east one. */
const [WEST, EAST, NORTH, SOUTH] = [-0.72, 1.44, -1.68, 0.4]
const LONG = SOUTH - NORTH
const WIDE = EAST - WEST
/** Where they come in, by the way's west side, and how far along the way that is, m. */
const DOOR = { x: -1.75, z: -0.1 }
const ENTRY = SOUTH - DOOR.z
const OUT = WEST - DOOR.x // from the door to the way
const PACE = 1.1
/** One stays at the line if the next module wants something within this time, s, over the way there. */
const STAYS = 8
/** How long before a stay one takes up the box, and after it puts it down, s; how long a start and a stop take. */
const LEAD = 1.6
const RAMP = 1

/** How one goes and stands: a person before the module, looking at it; the mobile robot alongside it, on whose table's side its arm is. */
export interface Walker {
  /** Stands so far ahead of the module, m. */
  ahead: number
  /** Whether it looks along the way while it stands, and drives back to a module it has passed. */
  alongside: boolean
  /** How far it goes out from the line before it turns round, m, and how long that takes, s. */
  aside: number
  turning: number
  /** How much farther out it stands when the isolator is round the line, m. */
  clear: number
}
export const PERSON: Walker = { ahead: 0, alongside: false, aside: 0, turning: 0, clear: 0.27 }
export const VEHICLE: Walker = { ahead: 0.3075, alongside: true, aside: 0.26, turning: 2.4, clear: 0.42 }

export interface Stay { place: Place, t0: number, t1: number }
export interface Stance {
  x: number
  z: number
  turn: number
  walking: boolean
  /** How far it has walked, m, for its steps, and how fast it is, 0 to 1. */
  walked: number
  pace: number
  /** 0 to 1: the arms at the module. */
  reach: number
  /** The box: 0 to 1 it is taken up, to 2 the stay at the module, to 3 it is put down; 0 or 3 else. */
  act: number
  /** Still with the pieces. */
  carries: boolean
}
interface Spot { x: number, z: number }

/** A point of the way, ``along`` m from its beginning; ``out``: of the same way so much farther from the line. */
export function pointAt (along: number, out = 0): Spot {
  const north = NORTH - out
  if (along < LONG) {
    return { x: WEST - out, z: SOUTH - along * (SOUTH - north) / LONG }
  }
  return along < LONG + WIDE ? { x: WEST - out + (along - LONG) * (WIDE + 2 * out) / WIDE, z: north } : { x: EAST + out, z: north + (along - LONG - WIDE) * (SOUTH - north) / LONG }
}
/** How far along the way one stands before a place. */
export function alongOf (place: Place): number {
  const { side, at } = PLACES[place]
  return side === 'W' ? SOUTH + at / 1000 : (side === 'N' ? LONG + at / 1000 - WEST : LONG + WIDE - at / 1000 - NORTH)
}
/** The turn (round y) in which one looks at the place's module, from outside, and in which one goes along there. */
const FACES = { W: Math.PI / 2, N: 0, E: -Math.PI / 2 }
const GOES = { W: Math.PI, N: Math.PI / 2, E: 0 }

function smooth (t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
/** From one turn to another, the short way round. */
const turned = (from: number, to: number, part: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * part

/** A way: its length, the point so far along it, and which way one goes there. Each point is the mean of what lies up to ``ROUND`` m before
 * and after it, which makes its corners bends. */
interface Way { long: number, at: (far: number) => Spot, heading: (far: number) => number }
const ROUND = 0.35
function rounded (long: number, at: (far: number) => Spot): Way {
  const about = (far: number, least: number) => Math.max(least, Math.min(ROUND, far, long - far))
  const PARTS = 10
  return {
    long,
    at: far => {
      const round = about(far, 0)
      const mean = { x: 0, z: 0 }
      for (let i = 0; i <= PARTS; i++) {
        const { x, z } = at(far + (i / PARTS * 2 - 1) * round)
        const share = (i === 0 || i === PARTS ? 0.5 : 1) / PARTS
        mean.x += x * share
        mean.z += z * share
      }
      return mean
    },
    heading: far => {
      const round = about(far, 0.1)
      const [a, b] = [at(Math.max(0, far - round)), at(Math.min(long, far + round))]
      return Math.atan2(b.x - a.x, b.z - a.z)
    },
  }
}
function between (from: number, to: number, out = 0): Way {
  return rounded(Math.abs(to - from), far => pointAt(from + Math.sign(to - from) * far, out))
}
/** From the door to a point of the way. */
function fromDoor (to: number, out = 0): Way {
  const entry = pointAt(ENTRY, out)
  const long = OUT + Math.abs(to - ENTRY)
  return rounded(long, far => far < OUT
    ? { x: DOOR.x + (entry.x - DOOR.x) * far / OUT, z: DOOR.z + (entry.z - DOOR.z) * far / OUT }
    : pointAt(ENTRY + Math.sign(to - ENTRY) * (far - OUT), out))
}

/** How far of ``long`` one is after ``part`` of the time ``takes``, with a soft start and stop, and how fast against the pace. */
function progress (long: number, takes: number, part: number): { far: number, pace: number } {
  const ramp = Math.min(RAMP, takes / 5)
  const top = long / Math.max(0.01, takes - ramp)
  const t = Math.min(1, Math.max(0, part)) * takes
  const [on, off] = [Math.min(t, ramp), Math.max(0, t - (takes - ramp))]
  return { far: Math.min(long, top * (on * on / 2 / Math.max(0.01, ramp) + Math.max(0, t - ramp) - off * off / 2 / Math.max(0.01, ramp))), pace: Math.min(1, top / PACE) * Math.min(1, on / Math.max(0.01, ramp), 1 - off / Math.max(0.01, ramp)) }
}

/** Where who has these stays (in their order) is at ``time``; undefined while away. The way takes as long as it takes, unless the last stay ended too late for it. */
export function stanceOf (stays: Stay[], time: number, walker = PERSON, isolated = false): Stance | undefined {
  const clear = isolated ? walker.clear : 0
  const spotOf = (place: Place) => alongOf(place) + walker.ahead
  const looks = (place: Place) => (walker.alongside ? GOES : FACES)[PLACES[place].side]
  const takes = (long: number) => long / PACE + RAMP
  const standing = (place: Place, more: Partial<Stance>): Stance => ({ ...pointAt(spotOf(place), clear), turn: looks(place), walking: false, walked: 0, pace: 0, reach: 0, act: 0, carries: true, ...more })
  /** Away from a stay: aside and round, then to the door. */
  const leaving = (place: Place, since: number): Stance | undefined => {
    const out = clear + walker.aside * smooth(since / 1.2)
    const way = fromDoor(spotOf(place), out)
    const all = takes(way.long)
    const gone = Math.max(0, since - walker.turning)
    if (gone >= all) {
      return undefined
    }
    const { far, pace } = progress(way.long, all, gone / all)
    const back = way.heading(way.long - far) + Math.PI
    const round = walker.alongside
      ? back - Math.PI * (1 - smooth((since - 0.5) / (walker.turning - 0.5))) // its front outwards
      : turned(looks(place), back, smooth(since / 1.3))
    return { ...way.at(way.long - far), turn: round, walking: true, walked: far, pace, reach: 0, act: 2 + Math.min(1, since / LEAD), carries: false }
  }

  for (const [i, { place, t0, t1 }] of stays.entries()) {
    const to = spotOf(place)
    const before = stays[i - 1]
    // Out and in again takes longer than the time between: waits there, and goes straight over.
    const near = before && t0 - before.t1 < Math.max(STAYS + takes(Math.abs(to - spotOf(before.place))), takes(fromDoor(spotOf(before.place), clear).long) + walker.turning + takes(fromDoor(to, clear).long))
    const way = near ? between(spotOf(before.place), to, clear) : fromDoor(to, clear)
    const leaves = Math.max(t0 - takes(way.long), near ? before.t1 : -Infinity)
    const lead = near ? Math.max(0.01, Math.min(LEAD, (t0 - before.t1) / 2)) : LEAD
    const act = time < t0 && t0 - time < lead ? 1 - (t0 - time) / lead : (near && time - before.t1 < lead ? 2 + (time - before.t1) / lead : 0)
    if (time < leaves) {
      return near ? standing(before.place, { act }) : before && leaving(before.place, time - before.t1)
    }
    if (time < t0) {
      const { far, pace } = progress(way.long, t0 - leaves, (time - leaves) / Math.max(0.01, t0 - leaves))
      const [first, there] = [near ? looks(before.place) : way.heading(0), looks(place)]
      let turn = way.heading(far)
      if (walker.alongside && near && to < spotOf(before.place)) {
        turn += Math.PI // goes back to it
      }
      turn = turned(first, turned(turn, there, smooth((time - t0 + 0.8) / 0.8)), near ? smooth((time - leaves) / 0.8) : 1)
      return { ...way.at(far), turn, walking: true, walked: far, pace, reach: 0, act, carries: true }
    }
    if (time <= t1) {
      const at = (time - t0) / Math.max(0.01, t1 - t0)
      return standing(place, { reach: Math.min(1, 6 * at, 6 * (1 - at)), act: 1 + at, carries: at < 0.5 })
    }
  }
  const last = stays.at(-1)
  return last && leaving(last.place, time - last.t1)
}

/** The stays of a run by who has them; ``stocks``: of a live run, whoever is on the way now. */
export function staysOf (refills: Refill[] = [], placeOf: (id: string) => Place | undefined, stocks: StockNow[] = []): Map<string, Stay[]> {
  const by = new Map<string, Stay[]>()
  const add = (who: string, id: string, t0: number, t1: number) => {
    const place = placeOf(id)
    if (place) {
      by.set(who, [...by.get(who) ?? [], { place, t0, t1 }])
    }
  }
  for (const { at, by: who, t0, t1 } of refills) {
    add(who, at, t0, t1)
  }
  for (const { id, coming } of stocks) {
    if (coming && !refills.some(({ at, t1 }) => at === id && t1 > coming.at)) {
      add(coming.by, id, coming.at, coming.at + 5)
    }
  }
  for (const [who, stays] of by) {
    by.set(who, stays.toSorted((a, b) => a.t0 - b.t0))
  }
  return by
}

/** One of them in the scene; ``high``: where its label is, m over the tiles. */
export interface HelperObject { object: THREE.Group, high: number, be: (stance: Stance) => void }
