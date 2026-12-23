import type { Pose } from '../../Configurator/model'
import type { LineConfig, LineModule, Place } from './engine/config'
import { moduleKind } from '../frames'
import { COLUMNS, dockOf, labLine, MOST_SHUTTLES, PLACE_NAMES, PLACES, ROWS } from './engine/config'
import { TILE } from './engine/table'

/** The line as its AASs have it, for the simulation. */

/** The place a module's base (a corner of its plate, ModuleBase) puts it at, or undefined. */
export function placeAt ({ x, y, yaw }: Pose): Place | undefined {
  const turn = yaw * Math.PI / 180
  const half = TILE / 2
  const middle = [x + half * (Math.cos(turn) - Math.sin(turn)), y + half * (Math.sin(turn) + Math.cos(turn))] as const
  return PLACE_NAMES.find(place => {
    const { side, at } = PLACES[place]
    const [plateX, plateY] = { W: [-half, at], N: [at, ROWS * TILE + half], E: [COLUMNS * TILE + half, at] }[side] as [number, number]
    return Math.hypot(middle[0] - plateX, middle[1] - plateY) < TILE / 4
  })
}

export interface AasLine { geometry?: { columns: number, rows: number }, modules: { name: string, pose: Pose }[], shuttles: number }

/** What the AASs give the simulation, or why they give nothing; ``left``: modules that stand at none of its places. */
export function lineFromAas ({ geometry, modules, shuttles }: AasLine): { config: LineConfig, left: string[] } | { problem: string } {
  if (!geometry) {
    return { problem: 'The AAS server has no planar table with its flyways' }
  }
  if (geometry.columns !== COLUMNS || geometry.rows !== ROWS) {
    return { problem: `The table in the AASs has ${geometry.columns} by ${geometry.rows} tiles; the simulation has the lab's, ${COLUMNS} by ${ROWS}` }
  }
  const placed: LineModule[] = []
  const left: string[] = []
  for (const { name, pose } of modules) {
    const kind = moduleKind(name)
    if (!kind) {
      continue // a robot: the simulation has the lab's
    }
    const place = placeAt(pose)
    if (place && placed.every(module => module.place !== place)) {
      placed.push({ kind, place })
    } else {
      left.push(name)
    }
  }
  if (placed.length === 0) {
    return { problem: 'None of the modules in the AASs stands at one of the simulation\'s places' }
  }
  return {
    config: { ...labLine(), name: 'As the AASs have it', modules: placed, shuttles: Math.min(MOST_SHUTTLES, shuttles || labLine().shuttles) },
    left,
  }
}

/** What the gateway needs to try a line on the agents (``POST /simulate/check``, aaspire_mas.baby.check). */
export function checkRequest (config: LineConfig, names: string[], times: { mean: number, spread: number }[]) {
  const { modules, recipe, shuttles, vials, load, unload } = config
  return {
    modules: modules.map(({ kind, place }, i) => ({ id: names[i]!, kind, dock: dockOf(kind, place), seconds: times[i]!.mean, spread: times[i]!.spread })),
    recipe,
    shuttles,
    vials,
    load,
    unload,
    runs: 3,
  }
}
