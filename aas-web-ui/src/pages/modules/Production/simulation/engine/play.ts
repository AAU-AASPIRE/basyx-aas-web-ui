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

type Point = [number, number]
const along = (a: Point, b: Point, part: number): Point => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]

/** Where a shuttle is ``since`` seconds into a way from ``a`` round ``corner`` to ``b``, the corner cut by an arc: at the speed
 * the arc allows, on the arc and before and after it. */
function round (a: Point, corner: Point, b: Point, radius: number, since: number, { speed, accel }: Motion): Point {
  const first = Math.hypot(corner[0] - a[0], corner[1] - a[1])
  const second = Math.hypot(b[0] - corner[0], b[1] - corner[1])
  const arc = radius * Math.PI / 2
  const straight = first - radius
  const whole = straight + arc + second - radius
  const s = gone(since, whole, Math.min(speed, Math.sqrt(accel * radius)), accel)
  if (s <= straight) {
    return along(a, corner, s / first)
  }
  if (s >= straight + arc) {
    return along(b, corner, (whole - s) / second)
  }
  // From the arc's beginning on: sin along the first leg, 1 - cos along the second.
  const turned = (s - straight) / radius
  const [x, y] = along(a, corner, straight / first)
  const on = radius * Math.sin(turned)
  const aside = radius * (1 - Math.cos(turned))
  return [x + (corner[0] - a[0]) / first * on + (b[0] - corner[0]) / second * aside, y + (corner[1] - a[1]) / first * on + (b[1] - corner[1]) / second * aside]
}

/** A shuttle's x and y in mm and its turn in radians at ``t``: it drives or it turns, never both. */
export function poseAt ({ start, moves }: ShuttleTrack, t: number, motion: Motion): [x: number, y: number, turn: number] {
  const move = moves[firstAfter(moves, ({ t0 }) => t0 > t) - 1]
  if (!move) {
    return [...start, 0]
  }
  const { a, b, h, g } = move
  const since = t - move.t0 - motion.overhead // it stands still for that long first
  const from = TURNS[h]!
  const { corner, radius = 0 } = move
  if (corner) {
    return [...round(a, corner, b, radius, since, motion), from]
  }
  const distance = Math.hypot(b[0] - a[0], b[1] - a[1])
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

/** What a module does at ``t``. */
export function stepAt (log: RunLog, module: string, t: number) {
  return log.moduleSteps.find(({ id }) => id === module)?.steps.find(({ t0, t1 }) => t0 <= t && t < t1)
}
