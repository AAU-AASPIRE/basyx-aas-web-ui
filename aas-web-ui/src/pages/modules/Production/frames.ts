import type { Element, Model, Pose } from '../Configurator/model'
import { children, field, label, meanings, submodel } from '../Configurator/model'

/** Where things are, as aaspire-tools' modreg/frames.py has it: each coordinate in an AAS's
 * Variables (Measurements/Coordinates/<name>) is a pose relative to the coordinate its RelativeTo
 * names, in this AAS or another: X, Y, Z in mm and Roll, Pitch, Yaw in degrees about the parent's
 * fixed X, then Y, then Z axis (R = Rz(Yaw) Ry(Pitch) Rx(Roll), ROS's RPY). The references make a
 * tree rooted at the planar table's base; a point's place on the table is the product of the poses
 * along its chain, so moving a module moves its points with it. */

/** A rigid transform as a 4x4 matrix, row by row. */
export type Matrix = number[][]

export const VALUES = ['X', 'Y', 'Z', 'Roll', 'Pitch', 'Yaw'] as const

export function matrix (x = 0, y = 0, z = 0, roll = 0, pitch = 0, yaw = 0): Matrix {
  const [a, b, c] = [roll, pitch, yaw].map(value => value * Math.PI / 180) as [number, number, number]
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]
  return [
    [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, x],
    [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, y],
    [-sb, cb * sa, cb * ca, z],
    [0, 0, 0, 1],
  ]
}

export const IDENTITY = matrix()

export function multiply (p: Matrix, q: Matrix): Matrix {
  return p.map((_, i) => q[0]!.map((_, j) => p[i]!.reduce((sum, value, k) => sum + value * q[k]![j]!, 0)))
}

export function inverse (p: Matrix): Matrix {
  const r = [0, 1, 2].map(i => [0, 1, 2].map(j => p[j]![i]!))
  const t = r.map(row => -row.reduce((sum, value, k) => sum + value * p[k]![3]!, 0))
  return [...r.map((row, i) => [...row, t[i]!]), [0, 0, 0, 1]]
}

/** The angle (degrees) that points as ``to`` does and is nearest ``from``: readings jump between 180 and -180, a drawing
 * that moves from one to the next must not turn the long way round. */
export function nearestTurn (from: number, to: number): number {
  return to + 360 * Math.round((from - to) / 360)
}
/** The rotation about Z in degrees (what a module's or a shuttle's Yaw is). */
export function heading (p: Matrix): number {
  return Math.round(Math.atan2(p[1]![0]!, p[0]![0]!) * 180 / Math.PI * 1e6) / 1e6
}

/** A coordinate of an AAS: its name, meanings (TableBase, ModuleBase, ProcessingPoint, ...), its pose
 * relative to its parent and the parent's reference (the id of the submodel it is in, or an AAS's
 * idShort, and its name); no parent: a root. */
export interface Coordinate { name: string, meanings: string[], local: Matrix, parent?: { key: string, name: string } }

export function coordinatesOf (model: Model): Coordinate[] {
  const found = field(field(submodel(model, 'Variables'), 'Measurements'), 'Coordinates')
  return children(found).filter(node => node.modelType === 'SubmodelElementCollection').map(node => {
    const values = VALUES.map(name => Number(field(node, name)?.value ?? 0)).map(value => Number.isFinite(value) ? value : 0)
    const keys: Element[] = field(node, 'RelativeTo')?.value?.keys ?? []
    return {
      name: node.idShort,
      meanings: meanings(node).map(id => id.split('/').at(-1) ?? id),
      local: matrix(...values),
      parent: keys.length > 0 ? { key: keys[0]!.value, name: keys.at(-1)!.value } : undefined,
    }
  })
}

/** A coordinate placed in the table's frame. */
export interface Frame {
  /** ``<shell id>#<name>`` */
  id: string
  aas: string
  owner: string
  name: string
  meaning: string
  world: Matrix
  x: number
  y: number
  z: number
  heading: number
  /** where its pose came from: the AAS, or the switch port the module is plugged into */
  source: 'aas' | 'port' | 'root'
}

/** A module's pose on the table as its registration found it (the module service's /position: the
 * switch port's place, relative to the table's base). */
export interface Placement { pose: Pose, relativeTo?: string[] }

export const ROOT_NAME = 'TableBase'
/** The meanings a coordinate can have (aas-model's coordinates.py), the first found naming it. */
export const MEANINGS = ['TableBase', 'ModuleBase', 'ProcessingPoint', 'PlacePoint', 'PickPoint', 'TransferPoint', 'Mount', 'EndEffector', 'Mover', 'Flyway']
/** A module's one point, where it works on the product and a shuttle stands under it (TransferPoint: AASs from before 15 Dec 2026). */
export const POINT_MEANINGS = ['ProcessingPoint', 'PlacePoint', 'PickPoint', 'TransferPoint']
const meaningOf = (item: Coordinate): string => MEANINGS.find(name => item.meanings.includes(name)) ?? item.meanings[0] ?? ''

/** Every coordinate of ``models`` in the frame of the table's base, composed along the RelativeTo
 * chains. The root is the ``table``'s TableBase, or, without a table AAS, a stand-in for it named by
 * ``rootAas`` (the table's id or idShort). A module's base is put where ``placements`` (by shell id)
 * say instead of where its AAS has it: the port it is plugged into is where it is. Coordinates whose
 * chain ends elsewhere (no parent found, another root, a circle) are left out. */
export function placeFrames (models: Model[], options: { table?: Model, rootAas: string[], placements?: Record<string, Placement> }): Frame[] {
  const placements = options.placements ?? {}
  const rootIds = new Set([...options.rootAas, ...(options.table ? [options.table.shell.id, options.table.shell.idShort] : [])])

  /** The model a key names: by a submodel's id, the shell's id or idShort, or the asset's id; a key
   * ``<aas>/submodels/...`` by its AAS. */
  function owner (key: string): Model | undefined {
    const shellOf = key.includes('/submodels/') ? key.slice(0, key.indexOf('/submodels/')) : key
    return models.find(model => model.submodels.some(sm => sm.id === key))
      ?? models.find(model => [model.shell.id, model.shell.idShort, model.shell.assetInformation?.globalAssetId].includes(shellOf))
  }
  const isRootKey = (key: string) => {
    const shellOf = key.includes('/submodels/') ? key.slice(0, key.indexOf('/submodels/')) : key
    return rootIds.has(shellOf) || (options.table?.submodels.some(sm => sm.id === key) ?? false)
  }

  const coordinates = new Map(models.map(model => [model.shell.id, new Map(coordinatesOf(model).map(item => [item.name, item]))]))
  const rootId = options.table?.shell.id ?? options.rootAas[0] ?? 'table'
  const result = new Map<string, Frame | null>()

  function local (aas: string, item: Coordinate): { matrix: Matrix, parent?: { aas: string, name: string }, source: Frame['source'] } | undefined {
    const placed = placements[aas]
    if (placed && item.meanings.includes('ModuleBase')) {
      const [key, name] = placed.relativeTo ?? [rootId, ROOT_NAME]
      const target = key && isRootKey(key) ? rootId : owner(key ?? '')?.shell.id
      return target ? { matrix: matrix(placed.pose.x, placed.pose.y, 0, 0, 0, placed.pose.yaw), parent: { aas: target, name: name ?? ROOT_NAME }, source: 'port' } : undefined
    }
    if (!item.parent) {
      return { matrix: item.local, source: 'root' }
    }
    const target = owner(item.parent.key)?.shell.id ?? (isRootKey(item.parent.key) ? rootId : undefined)
    return target ? { matrix: item.local, parent: { aas: target, name: item.parent.name }, source: 'aas' } : undefined
  }

  function place (aas: string, name: string, path: Set<string>): Frame | null {
    const id = `${aas}#${name}`
    if (result.has(id)) {
      return result.get(id)!
    }
    if (path.has(id)) {
      return null
    }
    const model = models.find(item => item.shell.id === aas)
    const item = coordinates.get(aas)?.get(name)
    let frame: Frame | null = null
    if (!item && aas === rootId && name === ROOT_NAME) {
      // the table without its AAS: its base is the frame everything is in
      frame = makeFrame(aas, 'PlanarTable', name, 'TableBase', IDENTITY, 'root')
    } else if (item) {
      const found = local(aas, item)
      if (found && !found.parent) {
        // a root: the table's own base, or another tree's (left out)
        frame = aas === rootId && (item.meanings.includes('TableBase') || name === ROOT_NAME) ? makeFrame(aas, label(model?.shell), name, 'TableBase', IDENTITY, 'root') : null
      } else if (found?.parent) {
        const parent = place(found.parent.aas, found.parent.name, new Set([...path, id]))
        frame = parent ? makeFrame(aas, label(model?.shell), name, meaningOf(item), multiply(parent.world, found.matrix), found.source) : null
      }
    }
    result.set(id, frame)
    return frame
  }

  for (const [aas, items] of coordinates) {
    for (const name of items.keys()) {
      place(aas, name, new Set())
    }
  }
  place(rootId, ROOT_NAME, new Set())
  return [...result.values()].filter((frame): frame is Frame => frame !== null)
}

export function makeFrame (aas: string, owner: string, name: string, meaning: string, world: Matrix, source: Frame['source']): Frame {
  const round = (value: number) => Math.round(value * 1000) / 1000
  return { id: `${aas}#${name}`, aas, owner, name, meaning, world, x: round(world[0]![3]!), y: round(world[1]![3]!), z: round(world[2]![3]!), heading: heading(world), source }
}

/** The modules' bases on the table, as the board places modules (x, y in mm and the yaw). */
export function moduleBases (frames: Frame[]): Map<string, Pose & { source: Frame['source'] }> {
  return new Map(frames.filter(frame => frame.meaning === 'ModuleBase').map(frame => [frame.aas, { x: frame.x, y: frame.y, yaw: frame.heading, source: frame.source }]))
}

/** A module's or a robot's name without what says that it is one: ``FillingModule`` is Filling. */
export const shortName = (name: string) => name.replace(/(Module)?(AAS)?$/, '')

/** What a module is, from its name: what the board draws for it and its tool. */
export function moduleKind (name: string): 'filling' | 'stoppering' | 'capping' | 'inspection' | undefined {
  const lower = name.toLowerCase()
  return (['filling', 'stoppering', 'capping', 'inspection'] as const).find(kind => lower.includes(kind.slice(0, 5)))
}

/** A frame's name as the line knows it: a module's one point (POINT_MEANINGS) is its dock, ``<module>_p``
 * (stoppering_p), its base ``<module>_base``; others their own. */
export function frameLabel (frame: Pick<Frame, 'owner' | 'name' | 'meaning'>): string {
  const module = shortName(frame.owner).toLowerCase()
  if (POINT_MEANINGS.includes(frame.meaning)) {
    return `${module}_p`
  }
  return frame.meaning === 'ModuleBase' ? `${module}_base` : frame.name
}
