import type { TableMessage } from '../live'
import type { LineModule, Place } from './engine/config'
import type { Real } from './useField'
import { boardShuttles } from '../live'
import { EXECUTE, readings, stateName } from './useField'

/** The real line as its own data has it, for the picture: a digital shadow. Nothing goes from here to the line. */

export type RobotName = 'load' | 'unload' | 'scrap'
export interface Mark { text: string, mark: string }
/** ``down``: the tool below its home, m; ``turn`` in degrees, x and y in mm. */
export interface Shadow {
  modules: Partial<Record<Place, Mark & { down: number }>>
  robots: Partial<Record<RobotName, Mark & { name: string }>>
  shuttles: { id: number, x: number, y: number, turn: number, unit?: string }[]
}

const ROBOT_KINDS: Record<string, RobotName> = { loading: 'load', unloading: 'unload', rejecting: 'scrap', scrapping: 'scrap' }
const ABORTING = new Set([8, 9])

/** What a real module's label says. */
export function marked (real?: Real): Mark {
  if (!real) {
    return { text: 'not followed', mark: 'out' }
  }
  if (!real.connected) {
    return { text: 'out of reach', mark: 'out' }
  }
  if (real.doing) {
    return { text: [real.doing, readings(real)].filter(Boolean).join(', '), mark: 'busy' }
  }
  return { text: stateName(real), mark: ABORTING.has(real.state) ? 'fault' : (real.state === EXECUTE ? '' : 'soon') }
}

/** The picture of the line: ``modules`` as the AASs place them, their states from ``reals``, the shuttles from the planar controller. */
export function shadowOf (modules: LineModule[], reals: Real[], table?: TableMessage): Shadow {
  const shadow: Shadow = { modules: {}, robots: {}, shuttles: [] }
  for (const { place, aas } of modules) {
    const real = reals.find(real => real.aas === aas)
    const at = real?.connected ? real.sensors['LinearAxis/ActualPosition'] : 0
    shadow.modules[place] = { ...marked(real), down: typeof at === 'number' ? Math.max(0, at / 1000) : 0 }
  }
  for (const real of reals) {
    const robot = ROBOT_KINDS[real.kind]
    if (robot) {
      shadow.robots[robot] = { name: real.kind.charAt(0).toUpperCase() + real.kind.slice(1), ...marked(real) }
    }
  }
  shadow.shuttles = boardShuttles(table).map(({ number, x, y, rz, product }) => ({ id: number, x, y, turn: rz, ...(product && { unit: product }) }))
  return shadow
}

/** The next value of something followed: most of the way there in 0.15 s, at once when it is far off. */
export function nearer (from: number, to: number, passed: number, far: number): number {
  return Math.abs(to - from) > far ? to : to + (from - to) * Math.exp(-passed / 0.05)
}
/** The same for a turn in degrees, the short way round. */
export function turnNearer (from: number, to: number, passed: number): number {
  const left = ((to - from) % 360 + 540) % 360 - 180
  return nearer(to - left, to, passed, 181)
}
