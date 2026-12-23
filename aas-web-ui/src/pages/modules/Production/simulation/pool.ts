import type { Job } from './engine/experiment'
import type { RunResult } from './engine/run'

/** The runs, given to workers. A tag names the question they answer, so that a newer question can put an older one aside. */

export class Dropped extends Error {}

interface Options { log?: boolean, first?: boolean, tag?: string }
interface Parcel { jobs: Job[], log: boolean, tag: string, done: (results: RunResult[]) => void, fail: (error: Error) => void }
interface Hand { worker: Worker, parcel?: Parcel }

export function createPool (size = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 2))) {
  const queue: Parcel[] = []
  const hands: Hand[] = Array.from({ length: size }, () => {
    const hand: Hand = { worker: new Worker(new URL('worker.ts', import.meta.url), { type: 'module' }) }
    const end = (say: (parcel: Parcel) => void) => {
      const { parcel } = hand
      hand.parcel = undefined
      if (parcel) {
        say(parcel)
      }
      next()
    }
    hand.worker.addEventListener('message', ({ data }) => end(parcel => parcel.done(data)))
    hand.worker.addEventListener('error', ({ message }) => end(parcel => parcel.fail(new Error(message || 'The simulation could not be started'))))
    return hand
  })

  function next () {
    for (const hand of hands) {
      if (!hand.parcel) {
        hand.parcel = queue.shift()
        if (hand.parcel) {
          // As text: the page's reactive objects cannot be sent.
          hand.worker.postMessage(JSON.stringify({ jobs: hand.parcel.jobs, log: hand.parcel.log }))
        }
      }
    }
  }

  /** Runs for these jobs, in their order. ``first``: before what waits. */
  async function runs (jobs: Job[], { log = false, first = false, tag = '' }: Options = {}): Promise<RunResult[]> {
    const each = log ? 1 : Math.max(1, Math.min(4, Math.ceil(jobs.length / size)))
    const parcels: Promise<RunResult[]>[] = []
    for (let i = 0; i < jobs.length; i += each) {
      parcels.push(new Promise((done, fail) => {
        const parcel = { jobs: jobs.slice(i, i + each), log, tag, done, fail }
        if (first) {
          queue.unshift(parcel)
        } else {
          queue.push(parcel)
        }
      }))
    }
    next()
    const results = await Promise.all(parcels)
    return results.flat()
  }

  /** What waits under this tag is not run any more. */
  function drop (tag: string) {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i]!.tag === tag) {
        queue.splice(i, 1)[0]!.fail(new Dropped())
      }
    }
  }

  function close () {
    for (const { worker } of hands) {
      worker.terminate()
    }
    for (const parcel of queue.splice(0)) {
      parcel.fail(new Dropped())
    }
  }

  return { runs, drop, close }
}
export type Pool = ReturnType<typeof createPool>
