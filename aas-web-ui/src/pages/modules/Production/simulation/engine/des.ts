/** A discrete event simulation: a clock, a queue of events, processes, and random numbers that a seed repeats.
 * A process is a generator: it yields a number (wait that many seconds) or a signal (wait until it is fired)
 * and goes on with the signal's value. */

/** Something that happens once, with a value, to whoever waits for it. */
export class Signal<T = any> {
  fired = false
  value: T | undefined
  private waiting: ((value: T) => void)[] = []

  fire (value?: T) {
    if (this.fired) {
      return
    }
    this.fired = true
    this.value = value
    const waiting = this.waiting
    this.waiting = []
    for (const next of waiting) {
      next(value as T)
    }
  }

  /** Called with the value when it is fired; at once if it was. */
  whenFired (next: (value: T) => void) {
    if (this.fired) {
      next(this.value as T)
    } else {
      this.waiting.push(next)
    }
  }
}

export type Process<T = void> = Generator<number | Signal, T, any>

export interface Scheduled { time: number, order: number, happen: (() => void) | null }

const before = (a: Scheduled, b: Scheduled) => a.time < b.time || (a.time === b.time && a.order < b.order)

export class Simulation {
  now = 0
  /** How many events have happened. */
  count = 0
  readonly rng: Random
  private heap: Scheduled[] = []
  private order = 0

  constructor (seed = 1) {
    this.rng = new Random(seed)
  }

  get idle () {
    return this.heap.length === 0
  }

  at (time: number, happen: () => void): Scheduled {
    const heap = this.heap
    const event: Scheduled = { time: Math.max(time, this.now), order: this.order++, happen }
    let i = heap.push(event) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (before(heap[parent]!, heap[i]!)) {
        break
      }
      [heap[parent], heap[i]] = [heap[i]!, heap[parent]!]
      i = parent
    }
    return event
  }

  after (seconds: number, happen: () => void) {
    return this.at(this.now + seconds, happen)
  }

  cancel (event?: Scheduled) {
    if (event) {
      event.happen = null
    }
  }

  /** Runs until nothing is left to happen, for ``until`` seconds, or until ``stop`` says so. */
  run (until = Infinity, stop: () => boolean = () => false) {
    while (this.heap.length > 0 && !stop()) {
      if (this.heap[0]!.time > until) {
        this.now = until
        return
      }
      const event = this.pop()
      if (event.happen) {
        this.now = event.time
        this.count++
        event.happen()
      }
    }
  }

  /** Starts a process; the signal is fired with its result. */
  spawn<T> (process: Process<T>): Signal<T> {
    const done = new Signal<T>()
    const step = (value?: unknown) => {
      const result = process.next(value)
      if (result.done) {
        done.fire(result.value)
      } else if (typeof result.value === 'number') {
        this.after(result.value, step)
      } else {
        result.value.whenFired(step)
      }
    }
    step()
    return done
  }

  /** The first of these to happen: which, and its value. */
  first (...events: (number | Signal)[]): Signal<[number, any]> {
    const first = new Signal<[number, any]>()
    for (const [i, event] of events.entries()) {
      if (typeof event === 'number') {
        this.after(event, () => first.fire([i, undefined]))
      } else {
        event.whenFired(value => first.fire([i, value]))
      }
    }
    return first
  }

  private pop (): Scheduled {
    const heap = this.heap
    const top = heap[0]!
    const last = heap.pop()!
    if (heap.length > 0) {
      heap[0] = last
      let i = 0
      for (;;) {
        const left = 2 * i + 1
        const right = left + 1
        let least = i
        if (left < heap.length && before(heap[left]!, heap[least]!)) {
          least = left
        }
        if (right < heap.length && before(heap[right]!, heap[least]!)) {
          least = right
        }
        if (least === i) {
          break
        }
        [heap[least], heap[i]] = [heap[i]!, heap[least]!]
        i = least
      }
    }
    return top
  }
}

/** Random numbers that a seed repeats (mulberry32). */
export class Random {
  private state: number

  constructor (seed: number) {
    this.state = (seed * 2_654_435_761) >>> 0
    for (let i = 0; i < 4; i++) {
      this.next()
    }
  }

  next (): number {
    this.state = (this.state + 0x6D_2B_79_F5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }

  normal (): number {
    return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next())
  }

  /** A delay with this median and 95th percentile (log-normal: never negative, sometimes long). */
  delay ([median, p95]: readonly [number, number]): number {
    if (median <= 0) {
      return 0
    }
    return p95 <= median ? median : median * Math.exp(this.normal() * Math.log(p95 / median) / 1.645)
  }
}

/** Streams of random numbers by name, so that two lines get the same filling times, whatever else differs. */
export class Streams {
  private readonly streams = new Map<string, Random>()

  constructor (private readonly seed: number) {}

  of (name: string): Random {
    let stream = this.streams.get(name)
    if (!stream) {
      let hash = 2_166_136_261
      for (const letter of name) {
        hash = Math.imul(hash ^ letter.codePointAt(0)!, 16_777_619) >>> 0
      }
      stream = new Random((hash ^ (this.seed * 7919)) >>> 0)
      this.streams.set(name, stream)
    }
    return stream
  }
}
