import type { Health, ModuleService, Position } from './health'
import { moduleServices } from './health'
import { useLine } from './useLine'

/** A module service's last answer; ``at`` when it was last asked, ``okAt`` when it last answered. */
export interface Reading { service: ModuleService, health?: Health, position?: Position, error?: string, at?: number, okAt?: number }

const PERIOD = 3000
const TIMEOUT = 2500

// One poller for every section that shows the modules' health; it runs while any of them is open.
const readings = ref<Record<string, Reading>>({})
let users = 0
let timer: ReturnType<typeof setInterval> | undefined

async function ask<T> (url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) })
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`)
  }
  return await response.json() as T
}

/** Each module's health and registered place, read from its module service every 3 s. */
export function useHealth () {
  const { models, endpoints } = useLine()
  const services = computed(() => moduleServices(models.value, endpoints.value))

  async function poll () {
    await Promise.all(services.value.map(async service => {
      const before = readings.value[service.host]
      try {
        const [health, position] = await Promise.all([
          ask<Health>(`${service.url}/health`),
          ask<Position>(`${service.url}/position`).catch(() => undefined),
        ])
        readings.value = { ...readings.value, [service.host]: { service, health, position, at: Date.now(), okAt: Date.now() } }
      } catch (error_) {
        const message = error_ instanceof Error ? error_.message : String(error_)
        readings.value = { ...readings.value, [service.host]: { ...before, service, error: message, at: Date.now() } }
      }
    }))
  }

  onMounted(() => {
    users++
    if (users === 1) {
      void poll()
      timer = setInterval(() => void poll(), PERIOD)
    }
  })
  onBeforeUnmount(() => {
    users--
    if (users === 0 && timer) {
      clearInterval(timer)
      timer = undefined
    }
  })
  watch(services, () => void poll())

  const list = computed(() => services.value.map(service => readings.value[service.host] ?? { service }))

  return { services, readings, list, poll }
}
