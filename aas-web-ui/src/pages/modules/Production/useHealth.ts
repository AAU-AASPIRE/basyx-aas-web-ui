import type { Health, ModuleService, Position } from './health'
import { moduleServices } from './health'
import { useLine } from './useLine'

/** A module service's last answer; ``at`` when it was last asked, ``okAt`` when it last answered. */
export interface Reading { service: ModuleService, health?: Health, position?: Position, error?: string, at?: number, okAt?: number }

const PERIOD = 3000
const TIMEOUT = 2500
const MAX_RETRY = 30_000
// By service (its URL: a host may serve several modules): how many times in a row it did not answer, and when to ask it again.
const failures: Record<string, number> = {}
const retryAt: Record<string, number> = {}

// One poller for every section that shows the modules' health; it runs while any of them is open.
const readings = ref<Record<string, Reading>>({})

// Each module's place as its service last said it, kept in the browser: a module that is offline stays
// drawn where it was plugged in (until its service answers again with its place).
const KNOWN = 'production.positions'
const known: Record<string, Position> = (() => {
  try {
    return JSON.parse(localStorage.getItem(KNOWN) ?? '{}') as Record<string, Position>
  } catch {
    return {}
  }
})()
function remember (url: string, position: Position | undefined) {
  if (position && JSON.stringify(known[url]) !== JSON.stringify(position)) {
    known[url] = position
    localStorage.setItem(KNOWN, JSON.stringify(known))
  }
}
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
      const before = readings.value[service.url]
      // A module that does not answer is asked again later and later (3 s, 6 s, ... up to 30 s), so
      // that an offline Pi does not fill the browser's console; it is still asked, and is back at once.
      if (Date.now() < (retryAt[service.url] ?? 0)) {
        return
      }
      try {
        const health = await ask<Health>(`${service.url}/health`)
        const position = await ask<Position>(`${service.url}/position`).catch(() => undefined)
        failures[service.url] = 0
        retryAt[service.url] = 0
        remember(service.url, position)
        readings.value = { ...readings.value, [service.url]: { service, health, position, at: Date.now(), okAt: Date.now() } }
      } catch (error_) {
        const message = error_ instanceof Error ? error_.message : String(error_)
        failures[service.url] = (failures[service.url] ?? 0) + 1
        retryAt[service.url] = Date.now() + Math.min(MAX_RETRY, PERIOD * 2 ** (failures[service.url]! - 1)) - PERIOD / 2
        readings.value = { ...readings.value, [service.url]: { position: known[service.url], ...before, service, error: message, at: Date.now() } }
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

  const list = computed(() => services.value.map(service => readings.value[service.url] ?? { service, position: known[service.url] }))

  return { services, readings, list, poll }
}
