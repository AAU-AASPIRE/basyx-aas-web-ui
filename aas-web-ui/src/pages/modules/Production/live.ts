import type { BoardPlace, BoardShuttle } from './components/TableBoard.vue'
import type { Real } from './simulation/useField'
import type { Geometry } from './useLine'

/** The line whose data is shown: the agents' keys are under ``aaspire/<line>/`` (aaspire-mas, --line). */
export const LINE = 'lab'

/** Where the live data comes from: the table over MQTT on WebSockets (Mosquitto, 9001; the planar
 * controller publishes it, MQTT_URL), the agents over Zenoh's remote API (zenoh-ws, 10000) and the line's
 * state and commands from the gateway (aaspire-mas, 8096), and the simulation's runs from their services (the agents':
 * aaspire-mas, 8097; the scheduler's: aaspire-tools' modsim, 8099), all on the host of the AAS repository unless set
 * in the browser (localStorage ``production.mqtt``, ``production.zenoh``, ``production.gateway``,
 * ``production.simulator``, ``production.scheduler``). */
export function liveEndpoints (repository: string, stored: (key: string) => string | null = key => localStorage.getItem(key)) {
  let host = 'localhost'
  try {
    host = new URL(repository).hostname || host
  } catch {
    // not a URL: the default host
  }
  return {
    mqtt: stored('production.mqtt') || `ws://${host}:9001`,
    zenoh: stored('production.zenoh') || `ws://${host}:10000`,
    gateway: stored('production.gateway') || `http://${host}:8096`,
    simulation: stored('production.simulator') || `http://${host}:8097`,
    scheduler: stored('production.scheduler') || `http://${host}:8099`,
    topic: `aaspire/${LINE}/table`,
    robots: `aaspire/${LINE}/robot`,
    modules: `aaspire/${LINE}/module`,
  }
}

/** What the planar controller publishes on ``aaspire/<line>/table`` (planar/mqtt_publisher.py). */
export interface TableMessage {
  at: number
  table: { name: string, state: string }
  shuttles: { id: number, name: string, state: string, x?: number, y?: number, rz?: number, xbot?: string, unit?: string, product?: string, agent?: string }[] // ``product``: what the unit is, e.g. Cartridge3mL; ``agent``: whose it is
}

export function parseTable (text: string): TableMessage | undefined {
  try {
    const found = JSON.parse(text)
    return found && typeof found === 'object' && Array.isArray(found.shuttles) && found.table ? found as TableMessage : undefined
  } catch {
    return undefined
  }
}

/** What moves, as fast as it is measured: on ``.../table/motion`` the shuttles (planar/motion.py; x, y and turn of each in mm and degrees), on
 * ``aaspire/<line>/robot/<Module>/motion`` a robot's joints (modpy/motion.py; ``axes``, degrees), on
 * ``aaspire/<line>/module/<its AAS>/motion`` a module's axis (aaspire-mas's stream.py; ``axis``, mm). ``at``: the source's clock at the first
 * sample, s; ``ms``: each sample's time after it; ``of``: their numbers one after the other. Sent only while something moves. */
export interface Batch { at: number, ms: number[], of: Record<string, number[]> }

export function parseBatch (text: string): Batch | undefined {
  const numbers = (value: unknown) => Array.isArray(value) && value.every(one => typeof one === 'number')
  try {
    const found = JSON.parse(text)
    return found && typeof found.at === 'number' && numbers(found.ms) && found.of && Object.values(found.of).every(one => numbers(one)) ? found as Batch : undefined
  } catch {
    return undefined
  }
}

/** What is told of a module (``Real``): on ``aaspire/<line>/module/<its AAS>`` what is known of it now, with ``at``, the teller's clock; on
 * ``.../steps`` its last steps. Merged into what was told before; without ``text`` it is on the line no more. */
export function toldModules (before: Map<string, ToldModule>, topic: string, text: string): Map<string, ToldModule> {
  const [name = '', part] = topic.split('/')
  const next = new Map(before)
  if (!text) {
    if (!part) {
      next.delete(name)
    }
    return next
  }
  try {
    const found = JSON.parse(text)
    if (found && typeof found === 'object' && (part === 'steps' ? Array.isArray(found.steps) : typeof found.aas === 'string' && typeof found.at === 'number')) {
      next.set(name, { ...before.get(name), ...found })
    }
  } catch {
    // no JSON: not from the line
  }
  return next
}
export interface ToldModule extends Real { at: number }

/** The table's layout as its PMC has it, which the planar controller publishes on
 * ``aaspire/<line>/table/layout``: columns (along x) and rows (along y) of flyways ``flyway`` mm wide,
 * and the positions [column, row] of the frame without a flyway. The line's agents, when they drive the table,
 * add where its shuttles dock, queue and wait (``places``) and what a person is to know of that (``remarks``). */
export interface TableLayout { columns: number, rows: number, flyway: number, holes: [number, number][], places?: BoardPlace[], remarks?: string[] }

const point = (found: unknown): found is number[] => Array.isArray(found) && Number.isFinite(found[0]) && Number.isFinite(found[1])

/** Where the shuttles dock (turned as the module asks, any way if it does not), queue, wait and are taken off. */
function placesOf (found: any): BoardPlace[] {
  const places: BoardPlace[] = []
  const add = (kind: BoardPlace['kind'], at: unknown, more: Partial<BoardPlace> = {}) => {
    if (point(at)) {
      places.push({ kind, x: at[0]!, y: at[1]!, ...more })
    }
  }
  for (const [dock, spots] of Object.entries<any>(found.queues ?? {})) {
    for (const [i, at] of (Array.isArray(spots) ? spots : []).entries()) {
      add('queue', at, { dock, number: i + 1 })
    }
  }
  for (const at of Array.isArray(found.waiting) ? found.waiting : []) {
    add('waiting', at)
  }
  add('service', found.service)
  for (const [dock, at] of Object.entries<any>(found.docks ?? {})) {
    add('dock', at, { dock, ...(Number.isFinite(at?.[2]) ? { rz: at[2] } : {}) })
  }
  return places
}

export function parseLayout (text: string): TableLayout | undefined {
  try {
    const found = JSON.parse(text)
    const whole = (value: unknown) => Number.isInteger(value) && (value as number) > 0
    if (!found || !whole(found.columns) || !whole(found.rows) || typeof found.flyway !== 'number' || found.flyway <= 0 || !Array.isArray(found.holes ?? [])) {
      return undefined
    }
    const places = placesOf(found)
    const remarks = (Array.isArray(found.remarks) ? found.remarks : []).filter((line: unknown) => typeof line === 'string')
    return {
      columns: found.columns, rows: found.rows, flyway: found.flyway, holes: (found.holes ?? []).filter((hole: unknown) => Array.isArray(hole) && hole.length === 2),
      ...(places.length > 0 ? { places } : {}), ...(remarks.length > 0 ? { remarks } : {}),
    }
  } catch {
    return undefined
  }
}

/** The board's geometry from the table's layout: a flyway at every position of the frame but the holes. */
export function layoutGeometry (layout: TableLayout): Geometry {
  const { columns, rows, flyway: pitch } = layout
  const holes = new Set(layout.holes.map(([c, r]) => `${c},${r}`))
  const cells = Array.from({ length: columns * rows }, (_, i) => [i % columns, Math.floor(i / columns)] as const)
    .filter(([c, r]) => !holes.has(`${c},${r}`))
    .map(([c, r]) => ({ x: (c + 0.5) * pitch, y: (r + 0.5) * pitch }))
  return { cells, pitch, columns, rows, width: columns * pitch, height: rows * pitch, measured: true }
}

// The live window's series colours (planar-controller's demo_planned).
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']

/** A shuttle's colour, by its number, wherever it is shown. */
export const shuttleColor = (number: number): string => SERIES[(number - 1 + SERIES.length) % SERIES.length]!

/** The shuttles of a table message that have a pose, as the board draws them. */
/** How a shuttle's unit is called: by its agent (vial2ml-3), else by its id, of which a few characters do. */
export const unitName = ({ unit, agent }: { unit?: string, agent?: string }) => agent ?? unit?.replace(/^urn:uuid:(\w{8})\S*$/, '$1')

export function boardShuttles (message: TableMessage | undefined): BoardShuttle[] {
  return (message?.shuttles ?? []).flatMap(shuttle => [shuttle.x, shuttle.y, shuttle.rz].every(value => typeof value === 'number' && Number.isFinite(value))
    ? [{ id: shuttle.name, number: shuttle.id, x: shuttle.x!, y: shuttle.y!, rz: shuttle.rz!, ...(shuttle.unit ? { product: unitName(shuttle) } : {}) }]
    : [])
}

/** One line of the agents' log, from a Zenoh sample (``aaspire/<line>/trace/<agent>``, ``events/...``). */
export interface LogLine {
  key: string
  time?: number
  agent: string
  kind: string
  text: string
  unit?: string
  conversation?: string
  entry?: Record<string, any>
}

const short = (id: unknown): string => typeof id === 'string' ? id.split(/[/#]/).findLast(Boolean) ?? id : ''
const member = (found: any): string => short(found?.identification?.id ?? found?.id ?? found)

export function logLine (key: string, text: string): LogLine {
  const parts = key.split('/')
  let entry: Record<string, any> | undefined
  try {
    const parsed = JSON.parse(text)
    entry = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined
  } catch {
    // not JSON: shown as text
  }
  if (parts[2] === 'trace' && entry) {
    const frame = entry.message?.frame
    const said = frame ? `${frame.type ?? 'message'} ${member(frame.sender)} → ${frame.receiver ? member(frame.receiver) : 'all'}` : ''
    const decided = entry.decision ?? entry.what ?? entry.event ?? entry.reason ?? ''
    return {
      key,
      time: typeof entry.time === 'number' ? entry.time : undefined,
      agent: short(entry.agent ?? parts[3]),
      kind: String(entry.kind ?? 'trace'),
      text: [said, typeof decided === 'string' ? decided : JSON.stringify(decided)].filter(Boolean).join(' · ') || String(entry.kind ?? ''),
      unit: entry.unit,
      conversation: entry.conversation,
      entry,
    }
  }
  // events/<kind>/<source> and anything else on the line
  return { key, time: typeof entry?.time === 'number' ? entry.time : undefined, agent: short(parts.at(-1)), kind: parts[2] === 'events' ? `event ${parts[3] ?? ''}`.trim() : parts.slice(2, -1).join('/'), text: entry ? JSON.stringify(entry).slice(0, 240) : text.slice(0, 240), entry }
}
