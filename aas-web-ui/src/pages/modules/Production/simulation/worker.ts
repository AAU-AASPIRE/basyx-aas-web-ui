import type { Job } from './engine/experiment'
import { run } from './engine/run'

/** Runs lines away from the page, so that it stays quick. */
self.addEventListener('message', ({ data }: MessageEvent<string>) => {
  const { jobs, log }: { jobs: Job[], log: boolean } = JSON.parse(data)
  self.postMessage(jobs.map(({ config, seed }) => run(config, seed, log)))
})
