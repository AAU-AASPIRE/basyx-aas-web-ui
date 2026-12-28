import type { Model, Pose } from '../Configurator/model'
import { label, walk } from '../Configurator/model'
import { shortName } from './frames'

/** A module's own service on its Pi (deploy's module_service): GET /health, /position, /aas on port 8000. A host
 * that serves several modules (modpy's robot modules on the research server) has each one's at
 * /modules/<Module>. */
export const SERVICE_PORT = 8000

export interface Container { name: string, image: string, state: string, status: string, restarts: number, started: string }
export interface Health {
  at: string
  status: 'ok' | 'degraded' | 'down'
  problems: string[]
  containers: Container[] | null
  program: { deployed: boolean, application?: string, blocks?: number, bytes?: number, modified?: string, sha256?: string } | null
  ports: { opcua: boolean, management: boolean }
  module: { name: string, state: string, occupied?: boolean, homed?: Record<string, boolean>, skills?: Record<string, string>, inputs?: Record<string, Record<string, number | boolean>> } | null
  /** What its program drives over the network: a robot's controller, a gripper. */
  devices?: Record<string, { driver: string, address: string, connected?: boolean, trouble?: string }>
  pi: { temperature_c?: number, load?: number[], uptime_s?: number, memory_used?: number, disk_used?: number } | null
}
/** ``robot``: a robot module's place, fixed where its robot stands (deploy's places.yaml), not a port's. */
export interface Position { port?: string, side?: string, flyway?: number, robot?: string, pose: Pose, relative_to?: string[], set_by?: string, at?: string }

/** A module with a service: its AAS, its Pi's address and the service's base URL. */
export interface ModuleService { id: string, name: string, host: string, url: string }

const LOOPBACK = /^(?:localhost|127\.|0\.0\.0\.0$)/

/** The modules whose AAS names an OPC UA endpoint on a host (their AssetInterfacesDescription, read
 * apart: ``endpoints`` by shell id): the module service runs on that host, at its root, or at
 * /modules/<Module> when the host serves several modules. Components (no endpoint of their own) are
 * left out. */
export function moduleServices (models: Model[], endpoints: Record<string, string | undefined> = {}): ModuleService[] {
  const byHost = new Map<string, Map<string, string>>()
  for (const model of models) {
    const host = hostOf(endpoints[model.shell.id]) ?? endpointHost(model)
    // A loopback host is a planned endpoint, not a Pi on the network.
    if (host && !LOOPBACK.test(host)) {
      byHost.set(host, (byHost.get(host) ?? new Map()).set(model.shell.id, shortName(label(model.shell))))
    }
  }
  return [...byHost].flatMap(([host, modules]) => [...modules].map(([id, name]) =>
    ({ id, name, host, url: `http://${host}:${SERVICE_PORT}${modules.size > 1 ? `/modules/${name}` : ''}` }))).toSorted((a, b) => a.name.localeCompare(b.name))
}

/** The host of the first opc.tcp endpoint in the model's submodels, if any. */
export function endpointHost (model: Model): string | undefined {
  for (const sm of model.submodels) {
    for (const node of walk(sm)) {
      const host = hostOf(typeof node.value === 'string' ? node.value : undefined)
      if (host) {
        return host
      }
    }
  }
}

/** The host of an opc.tcp URL. */
export function hostOf (url: string | undefined): string | undefined {
  return url ? /^opc\.tcp:\/\/([^:/]+)/.exec(url)?.[1] : undefined
}

/** What a reading comes to, for the colour and the word shown: unreachable when the service did not answer. */
export type Verdict = Health['status'] | 'unreachable' | 'unknown'
export function verdict (health: Health | undefined, error: string | undefined): Verdict {
  if (error) {
    return 'unreachable'
  }
  return health?.status ?? 'unknown'
}

export const verdictColor: Record<Verdict, string> = { ok: 'success', degraded: 'warning', down: 'error', unreachable: 'error', unknown: 'grey' }

/** A module's PackML state as a colour: running green, stopped grey, held or suspended amber, faults red. */
export function stateColor (state: string | undefined): string {
  if (!state) {
    return 'grey'
  }
  if (['Execute', 'Completed'].includes(state)) {
    return 'success'
  }
  if (['Held', 'Holding', 'Suspended', 'Suspending', 'Unholding', 'Unsuspending', 'Starting', 'Resetting', 'Completing', 'Idle'].includes(state)) {
    return state === 'Idle' ? 'info' : 'warning'
  }
  if (['Aborted', 'Aborting', 'Taken'].includes(state)) {
    return 'error'
  }
  return 'grey'
}

export function duration (seconds: number | undefined): string {
  if (seconds === undefined) {
    return '–'
  }
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor(seconds % 86_400 / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  return days > 0 ? `${days} d ${hours} h` : (hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`)
}
