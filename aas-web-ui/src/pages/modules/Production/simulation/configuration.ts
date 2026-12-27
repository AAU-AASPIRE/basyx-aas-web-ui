import type { LineModule } from './engine/config'
import type { LineModule as Real } from '@/composables/OrderManager'
import { moduleKind } from '../frames'
import { KINDS } from './engine/config'

/** Which real module stands at each place of a simulated layout, for a line configuration (plan D85): the one it is taken from, else one of
 * its kind that no other place has, the one that stands there already first. ``missing``: what the lab has no module for. */
export function modulesAt (layout: LineModule[], real: Real[]): { modules: Record<string, string>, missing: string[] } {
  const free = real.filter(module => module.movable)
  const modules: Record<string, string> = {}
  const missing: string[] = []
  const take = (module: Real | undefined, place: string) => {
    if (module) {
      modules[module.id] = `Place_${place}`
      free.splice(free.indexOf(module), 1)
    }
    return !!module
  }
  const rest = layout.filter(({ aas, place }) => !take(free.find(module => module.id === aas), place))
  const open = rest.filter(({ kind, place }) => !take(free.find(module => moduleKind(module.idShort) === kind && module.place === `Place_${place}`), place))
  for (const { kind, place } of open) {
    if (!take(free.find(module => moduleKind(module.idShort) === kind), place)) {
      missing.push(`${KINDS[kind].name} at ${place}`)
    }
  }
  return { modules, missing }
}
