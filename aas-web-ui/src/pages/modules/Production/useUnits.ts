import type { UnitsView } from './units'
import type { Ref } from 'vue'
import { viewOf } from './units'

const PERIOD = 1000
const TIMEOUT = 4000

/** Where the batch's units are, from the line's gateway (``GET /line/units``), read every second while a page shows it. */
export function useUnits (gateway: Ref<string>) {
  const view = ref<UnitsView>()
  const error = ref('')
  let reading = false
  let timer: ReturnType<typeof setInterval> | undefined

  async function read () {
    if (reading) {
      return // slower than the period: not asked again meanwhile
    }
    reading = true
    try {
      const answer = await fetch(`${gateway.value}/line/units`, { signal: AbortSignal.timeout(TIMEOUT) })
      const found = await answer.json().catch(() => ({}))
      if (!answer.ok) {
        throw new Error(answer.status === 404 ? 'the gateway is older than this page: it has no /line/units' : found.error ?? `${answer.status} ${answer.statusText}`)
      }
      view.value = viewOf(found)
      error.value = ''
    } catch (error_) {
      view.value = undefined // how the line was, not how it is
      error.value = error_ instanceof Error ? error_.message : String(error_)
    } finally {
      reading = false
    }
  }

  onMounted(() => {
    void read()
    timer = setInterval(read, PERIOD)
  })
  onUnmounted(() => clearInterval(timer))

  return { view, error }
}
