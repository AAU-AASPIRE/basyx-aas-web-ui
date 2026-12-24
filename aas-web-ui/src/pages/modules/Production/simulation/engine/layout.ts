import type { Table } from './table'
import { GRID, HALF, SLOT } from './table'

/** Where a shuttle stands at a module: its node and heading, and the pose in mm and degrees. */
export interface Dock { node: number, h: number, at: [number, number, number] }
export interface Layout { queue: number[], waiting: number[], problems: string[] }

/** The waiting places for these docks (with an Infeed), and a queue at the Infeed only where they are too few for every
 * shuttle, as planar-controller's autolayout chooses them (since 24 Dec 2026): such that whoever stands where the layout
 * says is in nobody's way, and of those the least travel. */
export function layOut (table: Table, docks: Record<string, Dock>, shuttles: number): Layout {
  const names = Object.keys(docks)
  const nodes = Object.values(docks).map(dock => dock.node)
  const { n, nx, ny } = table
  const near = (a: number, b: number) => Math.abs(table.x(a) - table.x(b)) < SLOT && Math.abs(table.y(a) - table.y(b)) < SLOT
  const slots: number[] = []
  for (let y = HALF; y < table.height; y += SLOT) {
    for (let x = HALF; x < table.width; x += SLOT) {
      const slot = table.node(x, y)
      if (!nodes.some(dock => near(slot, dock))) {
        slots.push(slot)
      }
    }
  }

  const distance = new Int16Array(n)
  const line = new Int16Array(n)
  const shut = new Uint8Array(n)

  /** Steps from a node to every other round those who stand there (-1: no way). */
  function reach (from: number, standing: number[]): Int16Array {
    shut.fill(0)
    for (const node of standing) {
      if (node === from) {
        continue
      }
      const i = node % nx
      const j = (node - i) / nx
      for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) {
        for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) {
          shut[b * nx + a] = 1
        }
      }
    }
    distance.fill(-1)
    distance[from] = 0
    line[0] = from
    let end = 1
    for (let at = 0; at < end; at++) {
      const node = line[at]!
      const i = node % nx
      for (const next of [i ? node - 1 : -1, i < nx - 1 ? node + 1 : -1, node - nx, node + nx]) {
        if (next >= 0 && next < n && distance[next]! < 0 && !shut[next]) {
          distance[next] = distance[node]! + 1
          line[end++] = next
        }
      }
    }
    return distance
  }

  /** The travel between all docks with somebody at these places; dear where somebody is in the way (``blocked``). */
  function cost (places: number[], blocked?: (a: number, b: number, never: boolean) => void): number {
    let sum = 0
    for (const a of nodes) {
      for (const b of nodes) {
        if (a === b) {
          continue
        }
        let steps = reach(a, [...nodes.filter(node => node !== b), ...places])[b]!
        if (steps < 0) {
          const alone = reach(a, places)[b]!
          sum += alone < 0 ? 10_000 : 100
          blocked?.(a, b, alone < 0)
          steps = Math.max(alone, 0)
        }
        sum += steps * GRID / 500
      }
    }
    return sum
  }

  const infeed = docks.Infeed!.node
  const far = (a: number, b: number) => Math.hypot(table.x(a) - table.x(b), table.y(a) - table.y(b))
  const free = new Set(slots)

  /** Whether a shuttle gets from this place to every station, the others standing on theirs. */
  function leaves (place: number, places: number[]): boolean {
    const steps = reach(place, places)
    return nodes.every(node => steps[node]! >= 0)
  }

  /** The best queue of this length with its waiting places: twice as many in all as shuttles to wait, for a choice. */
  function withQueue (length: number): { cost: number, queue: number[], waiting: number[] } | undefined {
    const queues = new Map<string, number[]>()
    if (length < 1) {
      queues.set('', [])
    } else {
      for (const slot of slots.filter(slot => far(slot, infeed) <= 330)) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          for (let bend = 1; bend <= length; bend++) {
            for (const [ex, ey] of bend < length ? [[dy, dx], [-dy, -dx]] as const : [[dx, dy]] as const) {
              const way = [slot]
              let x = table.x(slot)
              let y = table.y(slot)
              for (let k = 1; k < length; k++) {
                x += (k < bend ? dx : ex) * SLOT
                y += (k < bend ? dy : ey) * SLOT
                if (x < HALF || y < HALF || x > table.width - HALF || y > table.height - HALF) {
                  break
                }
                way.push(table.node(x, y))
              }
              if (way.length === length && way.every((node, i) => free.has(node) && (i === 0 || far(node, infeed) > far(way[i - 1]!, infeed)))) {
                queues.set(way.join(','), way)
              }
            }
          }
        }
      }
    }

    const wanted = Math.max(1, 2 * (shuttles - 1) - length)
    let best: { cost: number, queue: number[], waiting: number[] } | undefined
    const ranked = [...queues.values()].map(queue => ({ queue, cost: cost(queue) })).toSorted((a, b) => a.cost - b.cost).slice(0, 6)
    for (const { queue, cost: first } of ranked) {
      const waiting: number[] = []
      let sum = first
      while (waiting.length < wanted) {
        let next: [number, number] | undefined
        for (const slot of slots) {
          if (!queue.includes(slot) && !waiting.includes(slot)) {
            const with_ = cost([...queue, ...waiting, slot])
            if ((!next || with_ < next[0]) && [...waiting, slot].every(place => leaves(place, [...queue, ...waiting, slot]))) {
              next = [with_, slot]
            }
          }
        }
        if (!next || next[0] >= sum + 5000) {
          break
        }
        sum = next[0]
        waiting.push(next[1])
      }
      sum += 100 * (wanted - waiting.length)
      if (!best || sum < best.cost) {
        best = { cost: sum, queue, waiting }
      }
    }
    return best
  }

  // The shortest queue with which every shuttle has a place: none at all, where there is room to wait elsewhere.
  let best: ReturnType<typeof withQueue>
  for (let length = 0; length < Math.max(1, shuttles); length++) {
    const found = withQueue(length)
    best = found ?? best
    if (found && 1 + found.queue.length + found.waiting.length >= shuttles) {
      break
    }
  }
  if (!best || 1 + best.queue.length + best.waiting.length < shuttles) {
    return { queue: [], waiting: [], problems: [`no room on the table for ${shuttles} shuttles beside the stations`] }
  }

  const blocked = new Map<string, { from: string, never: boolean, to: string[] }>()
  cost([...best.queue, ...best.waiting], (a, b, never) => {
    const from = names[nodes.indexOf(a)]!
    const key = `${from}${never}`
    blocked.set(key, { from, never, to: [...(blocked.get(key)?.to ?? []), names[nodes.indexOf(b)]!] })
  })
  const problems = [...blocked.values()].map(({ from, never, to }) => never
    ? `from ${from} there is no way to ${to.join(', ')} while others wait`
    : `from ${from} to ${to.length === names.length - 1 ? 'any station' : to.join(', ')} a shuttle may have to wait for another station's dock`)
  return { queue: best.queue, waiting: best.waiting, problems }
}
