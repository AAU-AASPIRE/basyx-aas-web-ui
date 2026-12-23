import type { LineConfig } from './engine/config'
import { useInfrastructureStore } from '@/store/InfrastructureStore'
import { liveEndpoints } from '../live'
import { KINDS, moduleNames } from './engine/config'
import { checkRequest } from './fromAas'

/** Lines tried on the agents' own code, through the line's gateway (aaspire-mas, ``POST /simulate/check``): it runs them in
 * simulated time on the planar controller's simulated table and answers with a JSON line per run, as each ends. */

export interface CheckedRun { ok: boolean, seed: number, span?: number, why?: string }
export interface Check { runs: CheckedRun[], busy: boolean, error: string }

const checks = reactive<Record<string, Check>>({})

function requestOf (config: LineConfig) {
  return checkRequest(config, moduleNames(config.modules), config.modules.map(module => module.time ?? KINDS[module.kind].time))
}

/** The runs in as much of the answer as has come. */
export function parseRuns (text: string): CheckedRun[] {
  return text.split('\n').slice(0, -1).filter(Boolean).map(row => JSON.parse(row) as CheckedRun)
}

export function useAgentsCheck () {
  const infrastructure = useInfrastructureStore()
  const busy = computed(() => Object.values(checks).some(check => check.busy))
  const of = (config: LineConfig): Check | undefined => checks[JSON.stringify(requestOf(config))]

  async function run (config: LineConfig) {
    const body = JSON.stringify(requestOf(config))
    const { gateway } = liveEndpoints(infrastructure.getAASRepoURL)
    checks[body] = { runs: [], busy: true, error: '' }
    const check = checks[body]!
    try {
      const answer = await fetch(`${gateway}/simulate/check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {
        throw new Error(`the line's gateway (${gateway}) does not answer, or is one without this check`)
      })
      if (!answer.ok) {
        const { error } = await answer.json().catch(() => ({ error: '' }))
        throw new Error(error || (answer.status === 404 ? 'the line\'s gateway does not have this check yet' : `${answer.status} ${answer.statusText}`))
      }
      const reader = answer.body!.pipeThrough(new TextDecoderStream()).getReader()
      let text = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        text += value
        check.runs = parseRuns(text)
      }
      if (check.runs.length === 0) {
        throw new Error('the gateway gave no result')
      }
    } catch (error) {
      check.error = error instanceof Error ? error.message : String(error)
    } finally {
      check.busy = false
    }
  }

  return { busy, of, run }
}
