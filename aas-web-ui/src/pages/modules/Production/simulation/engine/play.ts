import type { RunLog, ShuttleMove } from './run'
import type { Motion } from './table'
import { gone } from './table'

/** Where a shuttle is while a run is played. */

const TURNS = [0, Math.PI / 2, Math.PI, -Math.PI / 2]

/** The index of the first item that ``after`` holds for, in a list where it holds from some item on. */
export function firstAfter<T> (list: T[], after: (item: T) => boolean): number {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (after(list[middle]!)) {
      high = middle
    } else {
      low = middle + 1
    }
  }
  return low
}

export interface ShuttleTrack { start: [number, number], moves: ShuttleMove[] }

/** A shuttle's x and y in mm and its turn in radians at ``t``: along X or Y, or turning, never both. */
export function poseAt ({ start, moves }: ShuttleTrack, t: number, motion: Motion): [x: number, y: number, turn: number] {
  const move = moves[firstAfter(moves, ({ t0 }) => t0 > t) - 1]
  if (!move) {
    return [...start, 0]
  }
  const { a, b, h, g } = move
  const since = t - move.t0 - motion.overhead // it stands still for that long first
  const from = TURNS[h]!
  const distance = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
  if (distance === 0) {
    let turn = TURNS[g]! - from
    if (Math.abs(turn) > Math.PI + 0.01) {
      turn -= Math.sign(turn) * 2 * Math.PI
    }
    return [a[0], a[1], from + Math.sign(turn) * gone(since, Math.abs(turn), motion.turnSpeed, motion.turnAccel)]
  }
  const part = gone(since, distance, motion.speed, motion.accel) / distance
  return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, from]
}

/** What a station does at ``t``. */
export function stepAt (log: RunLog, station: string, t: number) {
  return log.stations.find(({ id }) => id === station)?.steps.find(({ t0, t1 }) => t0 <= t && t < t1)
}
