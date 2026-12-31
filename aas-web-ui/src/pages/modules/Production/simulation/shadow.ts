import type { TableMessage } from '../live'
import type { LineModule, Pack, Place } from './engine/config'
import type { Real } from './useField'
import { boardShuttles } from '../live'
import { packOf } from './engine/config'
import { EXECUTE, readings, stateName } from './useField'

/** The real line as its own data has it, for the picture: a digital shadow. Nothing goes from here to the line. */

export type RobotName = 'load' | 'unload' | 'reject'
export interface Mark { text: string, mark: string }
/** Who is where and in what state; where they are at every moment is in the ``Tracks``. */
export interface Shadow {
  modules: Partial<Record<Place, Mark & { aas?: string }>>
  robots: Partial<Record<RobotName, Mark & { name: string, aas: string }>>
  /** ``pack``: what its unit is packed in, by the product that the table names, else by the unit's own name (product#number). */
  shuttles: { id: number, unit?: string, pack?: Pack }[]
}

export const ROBOT_KINDS: Record<string, RobotName> = { loading: 'load', unloading: 'unload', rejecting: 'reject' }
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
    shadow.modules[place] = { ...marked(real), aas }
  }
  for (const real of reals) {
    const robot = ROBOT_KINDS[real.kind]
    if (robot) {
      shadow.robots[robot] = { name: real.kind.charAt(0).toUpperCase() + real.kind.slice(1), aas: real.aas, ...marked(real) }
    }
  }
  shadow.shuttles = boardShuttles(table).map(({ number, product }) => {
    const told = table?.shuttles.find(({ id }) => id === number)
    const made = told?.unit && (told.product ?? told.unit.split('#', 1)[0])
    return { id: number, ...(product && { unit: product }), ...(made && { pack: packOf(made) }) }
  })
  return shadow
}
