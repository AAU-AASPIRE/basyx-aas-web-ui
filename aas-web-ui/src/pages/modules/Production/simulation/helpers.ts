import type { Place } from './engine/config'
import type { Refill, StockNow } from './engine/run'
import * as THREE from 'three'
import { PLACES } from './engine/config'

/** Those who refill the modules, a person or the mobile robot: where they are at a moment of a run, and how they look. The run says only when
 * they are at a module; the way there and back is drawn, not simulated. */

const FLOOR = -0.96
/** Their way round the line: outside the modules and the isolator, from the south-west corner over the north side to the south-east one. */
const [WEST, EAST, NORTH, SOUTH] = [-0.72, 1.44, -1.68, 0.4]
/** Where they come in, by the way's west side, and how far along the way that is, m. */
const DOOR = { x: -1.75, z: -0.1 }
const ENTRY = SOUTH - DOOR.z
const PACE = 1.1
/** One stays at the line if the next module wants something within this time, s. */
const STAYS = 8

export interface Stay { place: Place, t0: number, t1: number }
export interface Stance { x: number, z: number, turn: number, walking: boolean, /** 0 to 1: the arms at the module. */ reach: number, /** Still with the pieces. */ carries: boolean }

/** A point of the way, ``along`` m from its beginning. */
export function pointAt (along: number): { x: number, z: number } {
  const west = SOUTH - NORTH
  const north = EAST - WEST
  if (along < west) {
    return { x: WEST, z: SOUTH - along }
  }
  return along < west + north ? { x: WEST + along - west, z: NORTH } : { x: EAST, z: NORTH + along - west - north }
}
/** How far along the way one stands before a place. */
export function alongOf (place: Place): number {
  const { side, at } = PLACES[place]
  const west = SOUTH - NORTH
  const north = EAST - WEST
  return side === 'W' ? SOUTH + at / 1000 : (side === 'N' ? west + at / 1000 - WEST : west + north - at / 1000 - NORTH)
}
/** The turn (round y) in which one looks at the place's module, from outside. */
const FACES = { W: Math.PI / 2, N: 0, E: -Math.PI / 2 }

const OUT = WEST - DOOR.x // from the door to the way
/** Where one is ``far`` m from the door on the way to ``along``, and which way that goes. */
function onTheWay (far: number, to: number): { x: number, z: number, turn: number } {
  if (far < OUT) {
    return { x: DOOR.x + far, z: DOOR.z, turn: Math.PI / 2 }
  }
  return walk(ENTRY, to, far - OUT)
}
function walk (from: number, to: number, far: number): { x: number, z: number, turn: number } {
  const way = Math.sign(to - from) || 1
  const at = pointAt(from + way * Math.min(far, Math.abs(to - from)))
  const next = pointAt(from + way * Math.min(far, Math.abs(to - from)) + way * 0.01)
  return { ...at, turn: Math.atan2(next.x - at.x, next.z - at.z) }
}

/** Where who has these stays (in their order) is at ``time``; undefined while away. The way takes as long as it takes, unless the last stay ended too late for it. */
export function stanceOf (stays: Stay[], time: number): Stance | undefined {
  for (const [i, { place, t0, t1 }] of stays.entries()) {
    const to = alongOf(place)
    const before = stays[i - 1]
    const near = before && t0 - before.t1 < STAYS + Math.abs(to - alongOf(before.place)) / PACE
    const [from, long] = near ? [alongOf(before.place), Math.abs(to - alongOf(before.place))] : [ENTRY, OUT + Math.abs(to - ENTRY)]
    const leaves = Math.max(t0 - long / PACE, near ? before.t1 : -Infinity)
    if (time < leaves) {
      if (near) { // waits at the last one
        return standing(before.place, 0, true)
      }
      const away = before && time - before.t1
      const back = before && alongOf(before.place)
      if (away === undefined || back === undefined || away < 0) {
        return undefined
      }
      return leaving(back, away)
    }
    if (time < t0) {
      const far = long * (time - leaves) / Math.max(0.01, t0 - leaves)
      return { ...(near ? walk(from, to, far) : onTheWay(far, to)), walking: true, reach: 0, carries: true }
    }
    if (time <= t1) {
      const at = (time - t0) / Math.max(0.01, t1 - t0)
      return standing(place, Math.min(1, 6 * at, 6 * (1 - at)), at < 0.5)
    }
  }
  const last = stays.at(-1)
  return last && leaving(alongOf(last.place), time - last.t1)
}
function standing (place: Place, reach: number, carries: boolean): Stance {
  return { ...pointAt(alongOf(place)), turn: FACES[PLACES[place].side], walking: false, reach, carries }
}
function leaving (from: number, since: number): Stance | undefined {
  const long = OUT + Math.abs(from - ENTRY)
  const left = long - since * PACE
  if (left <= 0) {
    return undefined
  }
  const { turn, ...at } = onTheWay(left, from)
  return { ...at, turn: turn + Math.PI, walking: true, reach: 0, carries: false }
}

/** The stays of a run by who has them; ``stocks``: of a live run, whoever is on the way now. */
export function staysOf (refills: Refill[] = [], placeOf: (id: string) => Place | undefined, stocks: StockNow[] = []): Map<string, Stay[]> {
  const by = new Map<string, Stay[]>()
  const add = (who: string, id: string, t0: number, t1: number) => {
    const place = placeOf(id)
    if (place) {
      by.set(who, [...by.get(who) ?? [], { place, t0, t1 }])
    }
  }
  for (const { at, by: who, t0, t1 } of refills) {
    add(who, at, t0, t1)
  }
  for (const { id, coming } of stocks) {
    if (coming && !refills.some(({ at, t1 }) => at === id && t1 > coming.at)) {
      add(coming.by, id, coming.at, coming.at + 5)
    }
  }
  for (const [who, stays] of by) {
    by.set(who, stays.toSorted((a, b) => a.t0 - b.t0))
  }
  return by
}

// How they look --------------------------------------------------------------------------------------------------------

export interface HelperObject { object: THREE.Group, be: (stance: Stance, time: number) => void }

const paint = (color: string, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
const PAINT = {
  gown: paint('#7d9db3', 0.95), seam: paint('#55748b', 0.95), glove: paint('#2f62a8', 0.55), skin: paint('#d9a98a', 0.6), goggles: paint('#33424c', 0.2, 0.2),
  boots: paint('#e4e9ec', 0.7), box: paint('#F07D2E', 0.5), lid: paint('#fbf3ec', 0.6), light: paint('#a9b1b6', 0.6), dark: paint('#2c3134', 0.6), arm: paint('#c3cbd1', 0.35, 0.3), joint: paint('#2b6f9f', 0.5),
}
function solid (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const object = new THREE.Mesh(geometry, material)
  object.position.set(x, y, z)
  object.castShadow = true
  object.receiveShadow = true
  return object
}
const limb = (radius: number, long: number, material: THREE.Material) => solid(new THREE.CapsuleGeometry(radius, long - 2 * radius, 6, 16), material, 0, -long / 2, 0)
function joint (x: number, y: number, z: number, ...objects: THREE.Object3D[]): THREE.Group {
  const object = new THREE.Group()
  object.position.set(x, y, z)
  object.add(...objects)
  return object
}
/** The box of stoppers or caps they bring. */
const createBox = () => joint(0, 0, 0, solid(new THREE.BoxGeometry(0.26, 0.1, 0.18), PAINT.box), solid(new THREE.BoxGeometry(0.27, 0.015, 0.19), PAINT.lid, 0, 0.055, 0))

/** A person of 1.75 m in a clean room's coverall, hood, mask and gloves; looks along +z. */
export function createOperator (): HelperObject {
  const legs = [-0.095, 0.095].map(x => {
    const shin = joint(0, -0.42, 0, limb(0.062, 0.44, PAINT.gown), solid(new THREE.BoxGeometry(0.1, 0.075, 0.25), PAINT.boots, 0, -0.415, 0.045))
    return { shin, hip: joint(x, 0.87, 0, limb(0.085, 0.47, PAINT.gown), shin) }
  })
  const arms = [-0.215, 0.215].map(x => {
    const fore = joint(0, -0.28, 0, limb(0.043, 0.27, PAINT.gown), solid(new THREE.SphereGeometry(0.047, 16, 12), PAINT.glove, 0, -0.275, 0))
    return { fore, shoulder: joint(x, 1.4, 0, limb(0.055, 0.32, PAINT.gown), fore) }
  })
  const chest = solid(new THREE.CapsuleGeometry(0.165, 0.33, 8, 24), PAINT.gown, 0, 1.17, 0)
  chest.scale.set(1.12, 1, 0.72)
  const belt = solid(new THREE.CylinderGeometry(0.17, 0.172, 0.03, 24), PAINT.seam, 0, 1, 0)
  belt.scale.set(1.1, 1, 0.76)
  const hood = solid(new THREE.SphereGeometry(0.122, 24, 18), PAINT.gown, 0, 1.63, -0.006)
  hood.scale.set(0.92, 1.12, 1)
  const face = solid(new THREE.SphereGeometry(0.1, 24, 16), PAINT.skin, 0, 1.632, 0.03)
  face.scale.set(0.8, 0.95, 1)
  const goggles = solid(new THREE.CapsuleGeometry(0.026, 0.1, 6, 12), PAINT.goggles, 0, 1.66, 0.112)
  goggles.rotation.z = Math.PI / 2
  const mask = solid(new THREE.SphereGeometry(0.066, 20, 14), PAINT.seam, 0, 1.598, 0.088)
  mask.scale.set(1, 0.85, 0.72)
  const box = createBox()
  const body = joint(0, 0, 0, chest, belt, solid(new THREE.CylinderGeometry(0.075, 0.1, 0.1, 20), PAINT.gown, 0, 1.49, 0), hood, face, goggles, mask, ...arms.map(({ shoulder }) => shoulder), ...legs.map(({ hip }) => hip), box)
  const object = joint(0, 0, 0, body)
  const be = ({ x, z, turn, walking, reach, carries }: Stance, time: number) => {
    object.position.set(x, FLOOR, z)
    object.rotation.y = turn
    const swing = walking ? Math.sin(time * 7) : 0
    body.position.y = walking ? 0.012 * Math.abs(Math.cos(time * 7)) - 0.012 : 0
    for (const [i, { hip, shin }] of legs.entries()) {
      const step = i === 0 ? swing : -swing
      hip.rotation.x = -0.42 * step
      shin.rotation.x = Math.max(0, 0.5 * -step) + (walking ? 0.12 : 0)
    }
    const work = reach > 0 ? 0.06 * Math.sin(time * 5) * reach : 0
    for (const [i, { shoulder, fore }] of arms.entries()) {
      const swung = i === 0 ? swing : -swing
      const holds = carries && reach === 0
      shoulder.rotation.x = holds ? -0.5 : (0.4 * swung * (1 - reach) - (1.15 + (i === 0 ? work : -work)) * reach)
      fore.rotation.x = holds ? -1.05 : -0.25 - 0.3 * reach
      shoulder.rotation.z = (i === 0 ? 1 : -1) * 0.12 * (carries ? 1 : reach - 0.4)
    }
    box.visible = carries
    box.position.set(0, 1.12 + 0.1 * reach, 0.38 + 0.14 * reach)
  }
  return { object, be }
}

/** A driverless vehicle of 0.89 x 0.58 m with a cabinet and an arm, as the lab's mobile robot; it goes along +z. */
export function createMobileRobot (): HelperObject {
  const rod = (radius: number, long: number) => solid(new THREE.CapsuleGeometry(radius, long, 8, 20), PAINT.arm, 0, long / 2, 0)
  const knuckle = (radius: number, long: number) => {
    const object = solid(new THREE.CylinderGeometry(radius, radius, long, 24), PAINT.joint)
    object.rotation.z = Math.PI / 2
    return object
  }
  const hand = joint(0, 0.36, 0, knuckle(0.042, 0.13), solid(new THREE.BoxGeometry(0.09, 0.11, 0.06), PAINT.dark, 0, 0.09, 0))
  const elbow = joint(0, 0.4, 0, knuckle(0.055, 0.16), rod(0.04, 0.36), hand)
  const shoulder = joint(0, 0.14, 0, knuckle(0.068, 0.18), rod(0.052, 0.4), elbow)
  const arm = joint(0, 0.82, 0.1, solid(new THREE.CylinderGeometry(0.075, 0.08, 0.14, 24), PAINT.arm, 0, 0.07, 0), shoulder)
  const box = createBox()
  box.position.set(0, 0.88, -0.24)
  const object = joint(0, 0, 0,
    solid(new THREE.BoxGeometry(0.58, 0.25, 0.89), PAINT.light, 0, 0.2, 0), solid(new THREE.BoxGeometry(0.585, 0.03, 0.895), PAINT.joint, 0, 0.19, 0), solid(new THREE.BoxGeometry(0.5, 0.08, 0.8), PAINT.dark, 0, 0.05, 0),
    solid(new THREE.BoxGeometry(0.5, 0.5, 0.74), PAINT.light, 0, 0.57, 0), arm, box)
  const be = ({ x, z, turn, reach, carries }: Stance, time: number) => {
    object.position.set(x, FLOOR, z)
    object.rotation.y = turn
    shoulder.rotation.x = -0.55 + 1.25 * reach
    elbow.rotation.x = 2.3 - 1.4 * reach + 0.05 * Math.sin(time * 3) * reach
    hand.rotation.x = 1.1 - 0.4 * reach
    box.visible = carries
  }
  return { object, be }
}
