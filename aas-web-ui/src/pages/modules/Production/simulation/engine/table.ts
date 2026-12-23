/** The planar table: how shuttles move and how one is routed among the others.
 *
 * Millimetres and seconds; x to the east, y to the north; heading 0 north, 1 west, 2 south, 3 east (rz 0, 90, 180,
 * -90). The rules are planar-controller's: straight along X or along Y from standstill to standstill, turned only
 * standing on a tile's middle with nobody else on the tile, a move holding its whole way for as long as it lasts, and
 * nobody setting off for a dock while the one before is still leaving it. A shuttle is routed in time and space round
 * what the others have reserved (safe-interval path planning), one shuttle after the other. */

/** Half a shuttle, the grid of places, a tile and half a tile. */
export const HALF = 60
export const GRID = 60
export const TILE = 240
export const SLOT = 120
export const HEADINGS = [0, 90, 180, -90]

export interface Motion { speed: number, accel: number, turnSpeed: number, turnAccel: number, settle: number, overhead: number }
/** ``overhead``: what a move takes beyond its motion, fitted to the real table's run of 22 Dec 2026. */
export const MOTION: Motion = { speed: 500, accel: 2000, turnSpeed: 3, turnAccel: 10, settle: 0.1, overhead: 0.4 }

/** A move from node ``a`` to ``b`` (the same: a turn from heading ``h`` to ``g``). */
export interface Move { t0: number, t1: number, a: number, b: number, h: number, g: number }
/** A box a shuttle covers from t0 to t1 (Infinity: it stands there). */
export interface Hold { x0: number, x1: number, y0: number, y1: number, t0: number, t1: number }

const MARGIN = 0.1
const EPSILON = 0.01

export function headingOf (rz: number): number {
  return HEADINGS.findIndex(heading => Math.abs(((rz - heading + 540) % 360) - 180) < 1)
}

/** The time from standstill to standstill over ``distance``. */
export function travel (distance: number, speed: number, accel: number): number {
  if (distance <= 0) {
    return 0
  }
  return distance >= speed * speed / accel ? distance / speed + speed / accel : 2 * Math.sqrt(distance / accel)
}

/** How far along ``distance`` a move is after ``t``. */
export function gone (t: number, distance: number, speed: number, accel: number): number {
  const whole = travel(distance, speed, accel)
  if (t <= 0 || distance <= 0) {
    return 0
  }
  if (t >= whole) {
    return distance
  }
  if (t > whole / 2) {
    return distance - gone(whole - t, distance, speed, accel)
  }
  const ramp = Math.min(speed / accel, whole / 2)
  return t < ramp ? accel * t * t / 2 : accel * ramp * ramp / 2 + speed * (t - ramp)
}

type Interval = [number, number]

/** The free times between these taken ones. */
function gaps (taken: Interval[]): Interval[] {
  const free: Interval[] = []
  let t = -Infinity
  for (const [start, end] of taken.toSorted((a, b) => a[0] - b[0])) {
    if (start > t) {
      free.push([t, start])
    }
    t = Math.max(t, end)
  }
  if (t < Infinity) {
    free.push([t, Infinity])
  }
  return free
}

/** The least key first. */
class Heap<T> {
  private readonly keys: number[] = []
  private readonly values: T[] = []

  get size () {
    return this.keys.length
  }

  push (key: number, value: T) {
    const { keys, values } = this
    let i = keys.length
    keys.push(key)
    values.push(value)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (keys[parent]! <= key) {
        break
      }
      keys[i] = keys[parent]!
      values[i] = values[parent]!
      i = parent
    }
    keys[i] = key
    values[i] = value
  }

  pop (): [number, T] {
    const { keys, values } = this
    const top: [number, T] = [keys[0]!, values[0]!]
    const key = keys.pop()!
    const value = values.pop()!
    const n = keys.length
    if (n > 0) {
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= n) {
          break
        }
        if (child + 1 < n && keys[child + 1]! < keys[child]!) {
          child++
        }
        if (keys[child]! >= key) {
          break
        }
        keys[i] = keys[child]!
        values[i] = values[child]!
        i = child
      }
      keys[i] = key
      values[i] = value
    }
    return top
  }
}

interface Visit { n: number, h: number, i: number, t: number, off: number, up: Visit | null }

const hits = (hold: Hold, x0: number, x1: number, y0: number, y1: number) => hold.x0 < x1 - EPSILON && hold.x1 > x0 + EPSILON && hold.y0 < y1 - EPSILON && hold.y1 > y0 + EPSILON

export class Table {
  readonly width: number
  readonly height: number
  readonly motion: Motion
  /** Places along x and y, and in all. */
  readonly nx: number
  readonly ny: number
  readonly n: number
  private readonly fields = new Map<number, Float64Array>()
  private readonly straight: number[]
  private readonly quarter: number
  private readonly half: number

  constructor (columns = 3, rows = 4, motion: Partial<Motion> = {}) {
    this.width = columns * TILE
    this.height = rows * TILE
    this.motion = { ...MOTION, ...motion }
    this.nx = this.width / GRID - 1
    this.ny = this.height / GRID - 1
    this.n = this.nx * this.ny
    const { speed, accel, turnSpeed, turnAccel, settle, overhead } = this.motion
    this.quarter = overhead + travel(Math.PI / 2, turnSpeed, turnAccel) + settle
    this.half = overhead + travel(Math.PI, turnSpeed, turnAccel) + settle
    this.straight = Array.from({ length: Math.max(this.nx, this.ny) }, (_, k) => k ? overhead + travel(k * GRID, speed, accel) : 0)
  }

  node (x: number, y: number): number {
    const i = x / GRID - 1
    const j = y / GRID - 1
    if (i % 1 || j % 1 || i < 0 || j < 0 || i >= this.nx || j >= this.ny) {
      throw new Error(`(${x}, ${y}) mm is not a place for a shuttle`)
    }
    return j * this.nx + i
  }

  x (n: number) {
    return (n % this.nx + 1) * GRID
  }

  y (n: number) {
    return (Math.floor(n / this.nx) + 1) * GRID
  }

  /** Whether a shuttle can turn there: on a tile's middle. */
  turns (n: number) {
    return this.x(n) % TILE === SLOT && this.y(n) % TILE === SLOT
  }

  turnTime (a: number, b: number) {
    const quarters = (a - b + 4) % 4
    if (quarters === 0) {
      return 0
    }
    return quarters === 2 ? this.half : this.quarter
  }

  /** The quickest way's time from one place to another, alone on the table (heading null: any). */
  time (from: number, h: number | null, to: number, heading: number | null): number {
    const field = this.field(to, heading)
    return h === null ? Math.min(...field.subarray(from * 4, from * 4 + 4)) : field[from * 4 + h]!
  }

  /** The way that gets a shuttle there first, round what the others hold; null when there is none (yet). */
  route (from: number, h0: number, t0: number, goal: number, heading: number | null, others: Hold[], limit = 6000): Move[] | null {
    const held = others.filter(hold => hold.t1 > t0)
    const rest = this.field(goal, heading)
    const free = new Map<number, Interval[]>()
    const best = new Map<number, number>()
    const queue = new Heap<Visit>()
    const { nx, ny } = this

    /** When nobody is on a node. */
    const intervals = (n: number): Interval[] => {
      let found = free.get(n)
      if (!found) {
        const x = this.x(n)
        const y = this.y(n)
        found = gaps(held.filter(hold => hits(hold, x - HALF, x + HALF, y - HALF, y + HALF)).map(hold => [hold.t0 - MARGIN, hold.t1 + MARGIN]))
        free.set(n, found)
      }
      return found
    }

    const start = intervals(from).findIndex(([a, b]) => a <= t0 + MARGIN + 1e-6 && b >= t0 - MARGIN)
    if (start === -1) {
      return null
    }
    queue.push(t0 + rest[from * 4 + h0]!, { n: from, h: h0, i: start, t: t0, off: t0, up: null })
    best.set((from * 4 + h0) * 64 + start, t0)
    let looked = 0
    while (queue.size > 0) {
      const visit = queue.pop()[1]
      const { n, h, i, t } = visit
      const end = intervals(n)[i]![1]
      if (t > best.get((n * 4 + h) * 64 + i)! + 1e-9) {
        continue
      }
      if (n === goal && (heading === null || h === heading) && end === Infinity) {
        const way: Move[] = []
        for (let at = visit; at.up; at = at.up) {
          way.push({ t0: at.off, t1: at.t, a: at.up.n, b: at.n, h: at.up.h, g: at.h })
        }
        return way.toReversed()
      }
      if (++looked > limit) {
        return null
      }

      /** To node ``m`` turned ``g`` in ``seconds``; ``forbidden``: departures at which it would meet somebody on the way. */
      const go = (m: number, g: number, seconds: number, forbidden: Interval[]) => {
        const left = rest[m * 4 + g]!
        if (left === Infinity) {
          return
        }
        for (const [k, [a, b]] of intervals(m).entries()) {
          const last = Math.min(end, b - seconds)
          let depart = Math.max(t, a - seconds)
          if (depart > last + 1e-9) {
            continue
          }
          for (let again = true; again;) {
            again = false
            for (const [u, w] of forbidden) {
              if (depart > u + 1e-9 && depart < w - 1e-9) {
                depart = w
                again = true
              }
            }
          }
          if (depart > last + 1e-9) {
            continue
          }
          const key = (m * 4 + g) * 64 + k
          const arrive = depart + seconds
          if (arrive < (best.get(key) ?? Infinity) - 1e-9) {
            best.set(key, arrive)
            queue.push(arrive + left, { n: m, h: g, i: k, t: arrive, off: depart, up: visit })
          }
        }
      }

      const x = this.x(n)
      const y = this.y(n)
      const column = n % nx
      const row = (n - column) / nx
      for (const [dx, dy, most] of [[1, 0, nx - 1 - column], [-1, 0, column], [0, 1, ny - 1 - row], [0, -1, row]] as const) {
        if (most === 0) {
          continue
        }
        const length = most * GRID
        // What is in the lane, by how far along it is.
        const lane = held.filter(hold => hits(hold, Math.min(x, x + dx * length) - HALF, Math.max(x, x + dx * length) + HALF, Math.min(y, y + dy * length) - HALF, Math.max(y, y + dy * length) + HALF)).map(hold => {
          const along = dx === 0
            ? (dy > 0 ? [hold.y0 - y, hold.y1 - y] : [y - hold.y1, y - hold.y0])
            : (dx > 0 ? [hold.x0 - x, hold.x1 - x] : [x - hold.x1, x - hold.x0])
          return { from: along[0]! - HALF, to: along[1]! + HALF, t0: hold.t0, t1: hold.t1 }
        })
        for (let k = 1; k <= most; k++) {
          const seconds = this.straight[k]!
          const met = lane.filter(hold => hold.from < k * GRID - EPSILON && hold.to > EPSILON)
          if (met.some(hold => hold.t1 === Infinity && hold.t0 - seconds - MARGIN <= t)) {
            break // somebody stands there for good: nor any further
          }
          go((row + dy * k) * nx + column + dx * k, h, seconds, met.map(hold => [hold.t0 - seconds - MARGIN, hold.t1 + MARGIN]))
        }
      }
      if (this.turns(n)) {
        const near = held.filter(hold => hits(hold, x - SLOT, x + SLOT, y - SLOT, y + SLOT))
        for (let g = 0; g < 4; g++) {
          if (g !== h) {
            const seconds = this.turnTime(h, g)
            go(n, g, seconds, near.map(hold => [hold.t0 - seconds - MARGIN, hold.t1 + MARGIN]))
          }
        }
      }
    }
    return null
  }

  /** What a way holds, and when: the boxes a shuttle covers on it, its waits, and where it ends up (for good). */
  holds (from: number, t0: number, way: Move[]): Hold[] {
    const held: Hold[] = []
    const box = (a: number, b: number, start: number, end: number) => held.push({
      x0: Math.min(this.x(a), this.x(b)) - HALF,
      x1: Math.max(this.x(a), this.x(b)) + HALF,
      y0: Math.min(this.y(a), this.y(b)) - HALF,
      y1: Math.max(this.y(a), this.y(b)) + HALF,
      t0: start,
      t1: end,
    })
    let n = from
    let t = t0
    for (const move of way) {
      if (move.a === move.b) {
        const x = this.x(n)
        const y = this.y(n)
        box(n, n, t, move.t0)
        held.push({ x0: x - SLOT, x1: x + SLOT, y0: y - SLOT, y1: y + SLOT, t0: move.t0, t1: move.t1 })
      } else {
        box(n, move.b, move.t0, move.t1)
        if (move.t0 > t) {
          box(n, n, t, move.t0)
        }
      }
      n = move.b
      t = move.t1
    }
    box(n, n, t, Infinity)
    return held
  }

  length (way: Move[]): number {
    return way.reduce((sum, move) => sum + Math.abs(this.x(move.b) - this.x(move.a)) + Math.abs(this.y(move.b) - this.y(move.a)), 0)
  }

  /** The time to a goal (heading null: any) from every node and heading, the table empty. */
  private field (goal: number, heading: number | null): Float64Array {
    const key = goal * 5 + (heading ?? 4)
    const known = this.fields.get(key)
    if (known) {
      return known
    }
    const field = new Float64Array(this.n * 4).fill(Infinity)
    const queue = new Heap<number>()
    for (let h = 0; h < 4; h++) {
      if (heading === null || h === heading) {
        field[goal * 4 + h] = 0
        queue.push(0, goal * 4 + h)
      }
    }
    while (queue.size > 0) {
      const [cost, state] = queue.pop()
      if (cost > field[state]!) {
        continue
      }
      const n = state >> 2
      const h = state & 3
      const i = n % this.nx
      const j = (n - i) / this.nx
      const reach = (next: number, more: number) => {
        if (cost + more < field[next]! - 1e-9) {
          field[next] = cost + more
          queue.push(cost + more, next)
        }
      }
      for (let k = 0; k < this.nx; k++) {
        if (k !== i) {
          reach((j * this.nx + k) * 4 + h, this.straight[Math.abs(k - i)]!)
        }
      }
      for (let k = 0; k < this.ny; k++) {
        if (k !== j) {
          reach((k * this.nx + i) * 4 + h, this.straight[Math.abs(k - j)]!)
        }
      }
      if (this.turns(n)) {
        for (let g = 0; g < 4; g++) {
          if (g !== h) {
            reach(n * 4 + g, this.turnTime(g, h))
          }
        }
      }
    }
    this.fields.set(key, field)
    return field
  }
}
