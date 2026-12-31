import type { Kind, Pack, Place } from './engine/config'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** The line's things in 3D, in metres with y up: the tiles' top is y = 0, x is the table's x, z minus the table's y. The parts
 * from the CAD are read from ``line-parts/`` beside the page when they are there (they are not in this repository); without
 * them plain shapes of the same size stand in. */

/** The top of the plates round the tiles, on which the modules and robots stand. */
export const PLATE = -0.06
/** A module's tool in front of its case, and the cup off its shuttle's middle, where the pedestal's screws meet the shuttle's threads. */
const TOOL = 0.0654
export const CUP = 0.033
/** The height of the head's middle when it is up. */
const HOME = 0.24
/** How high a shuttle floats, how thick it is, and the floor of its holder over its top. */
const FLOATS = 0.003
const SLAB = 0.00985
const HOLDS = 0.06994
/** The height of a vial's foot on a shuttle that floats. */
export const CUP_HEIGHT = FLOATS + SLAB + HOLDS

type Solid = THREE.Mesh | THREE.Group
interface Part { geometry: THREE.BufferGeometry, material?: THREE.Material, name: string }
const parts = new Map<string, Part[]>()
let plateTexture: THREE.Texture | undefined
/** The film on the tiles, with the places' names. */
let filmTexture: THREE.Texture | undefined

const PART_NAMES = ['table', 'case-bottom', 'case-top', 'head-filling', 'head-stoppering', 'head-capping', 'pedestal', 'holder']
let loading: Promise<boolean> | undefined

/** Reads the CAD's parts once; whether they are there. */
export function loadParts (base: string): Promise<boolean> {
  loading ??= readParts(base).catch(() => {
    parts.clear()
    plateTexture = undefined
    filmTexture = undefined
    return false
  })
  return loading
}

/** Round where a part's faces meet at less than 0.6 rad, sharp elsewhere. Reckoned in mm: ``toCreasedNormals`` takes corners within 0.01 of
 * each other for one, which in m is 1 cm: thousands of corners of the robot, seconds of work, and shading smeared over what lies near. */
export function creased (geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const own = geometry.index ? geometry.toNonIndexed() : geometry.clone() // two meshes may share one
  own.deleteAttribute('normal')
  own.scale(1000, 1000, 1000)
  return toCreasedNormals(own, 0.6).scale(0.001, 0.001, 0.001)
}

async function readParts (base: string): Promise<boolean> {
  // A server that answers a missing file with the page itself does not have them.
  const first = await fetch(`${base}table.glb`, { method: 'HEAD' })
  if (!first.ok || (first.headers.get('content-type') ?? '').includes('text/html')) {
    return false
  }
  const loader = new GLTFLoader()
  const read = async (name: string, normals: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry, own: boolean) => {
    const { scene } = await loader.loadAsync(`${base}${name}.glb`)
    const found: Part[] = []
    scene.traverse(object => {
      if (object instanceof THREE.Mesh) {
        found.push({ geometry: normals(object.geometry), material: own ? object.material : undefined, name: object.name })
      }
    })
    parts.set(name, found)
  }
  const flat = (geometry: THREE.BufferGeometry) => {
    const faces = geometry.index ? geometry.toNonIndexed() : geometry
    faces.computeVertexNormals()
    return faces
  }
  const picture = async (name: string) => {
    const texture = await new THREE.TextureLoader().loadAsync(`${base}${name}.png`)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 16
    return texture
  }
  const plate = picture('plate')
  const film = picture('film').catch(() => undefined)
  await Promise.all([
    ...PART_NAMES.map(name => read(name, flat, true)), read('kr3', creased, false), read('ebox', creased, true),
    // These came later than the other parts: a server may not have them yet.
    ...['nest', 'nest-vial-12mm', 'nest-cartridge', 'nest-syringe', 'nest-holder', 'gripper', 'reject-box', 'reject-fixture'].map(name => read(name, creased, true).catch(() => undefined)),
    read('kr4', creased, false).catch(() => undefined),
    read('camera-module', flat, true).catch(() => undefined),
  ])
  for (const { material: own } of parts.get('ebox') ?? []) {
    own!.depthWrite = !own!.transparent // what is behind the clear door stays to be seen
  }
  // The newest ones, and only what is seen of them: the clip for a head's tube, a place's cable holder.
  await Promise.all(['tube-clip', 'tube-clip-side', 'cable-holder', 'holder-vial-12mm', 'holder-cartridge', 'holder-syringe'].map(name => read(name, flat, true).catch(() => undefined)))
  // The mobile robot: its normals are smooth where it is round.
  await Promise.all([read('ur5e', geometry => geometry, true), read('er-ability', creased, true)]).catch(() => {
    parts.delete('ur5e')
    parts.delete('er-ability')
  })
  plateTexture = await plate
  filmTexture = await film
  return true
}

/** The meshes of a part from the CAD, when it is there. */
export const cadOf = (name: string): readonly Part[] | undefined => parts.get(name)

function material (color: string, metalness = 0.1, roughness = 0.6, more: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...more })
}
const MATERIAL = {
  tile: material('#33373a', 0.15, 0.55),
  plate: material('#c9cccc', 0.25, 0.5),
  leg: material('#aeb5b9', 0.5, 0.4),
  case: material('#F07D2E', 0.05, 0.45),
  dark: material('#2c3134', 0.2, 0.5),
  steel: material('#b9c0c5', 0.7, 0.32),
  white: material('#eef0f1', 0.05, 0.5),
  shell: material('#d3d9dc', 0, 0.6),
  door: material('#cfe0e8', 0, 0.3, { transparent: true, opacity: 0.28, depthWrite: false }),
  glass: material('#cfe4f0', 0.1, 0.08, { transparent: true, opacity: 0.42 }),
  liquid: material('#3f97e0', 0, 0.25),
  rubber: material('#5d5050', 0, 0.8),
  cap: material('#3C78C8', 0.2, 0.4),
  crimp: material('#cfd3d6', 0.7, 0.3),
  tube: material('#dfeaf0', 0, 0.3, { transparent: true, opacity: 0.8 }),
  network: material('#2f6fb5', 0, 0.5),
  cord: material('#1d2022', 0, 0.6),
  slate: material('#5a666d', 0.2, 0.5),
  head: material('#6b767d', 0.15, 0.5),
}
const ROBOT_MATERIAL: Record<string, THREE.MeshStandardMaterial> = {
  white: material('#bcc0c3', 0.05, 0.42),
  dark: material('#3d4246', 0.15, 0.55),
  grey: material('#565c60', 0.45, 0.4),
  orange: material('#FF5A00', 0, 0.5),
}
/** The scene's materials by name, for another look: the scene's own, the robots' (``robot/white``) and the CAD's (``ebox/shell``). */
export function materials (): [name: string, material: THREE.MeshStandardMaterial][] {
  return [
    ...Object.entries(MATERIAL),
    ...Object.entries(ROBOT_MATERIAL).map(([name, of]) => [`robot/${name}`, of] as [string, THREE.MeshStandardMaterial]),
    ...[...parts].flatMap(([name, found]) => found.flatMap(({ material: own }) => own instanceof THREE.MeshStandardMaterial ? [[`${name}/${own.name}`, own] as [string, THREE.MeshStandardMaterial]] : [])),
  ]
}
const EDGE = new THREE.LineBasicMaterial({ color: '#0d0f10', transparent: true, opacity: 0.55 })
const edges = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>()

/** ``edge``: lines where faces meet at more than that angle. */
function mesh (geometry: THREE.BufferGeometry, of: THREE.Material, x = 0, y = 0, z = 0, edge = 0): THREE.Mesh {
  const object = new THREE.Mesh(geometry, of)
  object.position.set(x, y, z)
  object.castShadow = !of.transparent
  object.receiveShadow = true
  if (edge > 0) {
    const lines = edges.get(geometry) ?? new THREE.EdgesGeometry(geometry, edge)
    edges.set(geometry, lines)
    object.add(new THREE.LineSegments(lines, EDGE))
  }
  return object
}
function box (width: number, height: number, depth: number, of: THREE.Material, x: number, y: number, z: number, round = 0): THREE.Mesh {
  return round > 0
    ? mesh(new RoundedBoxGeometry(width, height, depth, 4, round), of, x, y, z)
    : mesh(new THREE.BoxGeometry(width, height, depth), of, x, y, z, 30)
}
function cylinder (radius: number, height: number, of: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(radius, radius, height, 32), of, x, y, z)
}
function group (...objects: THREE.Object3D[]): THREE.Group {
  const all = new THREE.Group()
  if (objects.length > 0) {
    all.add(...objects)
  }
  return all
}
/** A part from the CAD, or what stands in for it. */
function part (name: string, plain: () => Solid, of?: THREE.Material): Solid {
  const found = parts.get(name)
  return found
    ? group(...found.map(({ geometry, material: own, name }) => {
        const object = mesh(geometry, of ?? own ?? MATERIAL.slate, 0, 0, 0, 38)
        object.name = name
        return object
      }))
    : plain()
}

// The table ------------------------------------------------------------------------------------------------------------

export function createTable (): THREE.Group {
  const legs = () => group(...[-0.2, 0.92].flatMap(x => [0.2, -1.16].map(z => box(0.045, 0.85, 0.045, MATERIAL.leg, x, PLATE - 0.45, z))), box(1.18, 0.03, 1.42, MATERIAL.leg, 0.36, PLATE - 0.03, -0.48))
  const table = group(part('table', legs))
  const top = plateTexture ? material('#ffffff', 0.25, 0.5, { map: plateTexture }) : MATERIAL.plate
  const plate = new THREE.BoxGeometry(0.2394, 0.009, 0.2394)
  for (let column = -1; column < 4; column++) {
    for (let row = -1; row < 5; row++) {
      const x = 0.12 + column * 0.24
      const z = -0.12 - row * 0.24
      if (column >= 0 && column < 3 && row >= 0 && row < 4) {
        table.add(box(0.2392, 0.07, 0.2392, MATERIAL.tile, x, -0.035, z))
      } else {
        const object = mesh(plate, MATERIAL.plate, x, PLATE - 0.0045, z, 30)
        object.material = [MATERIAL.plate, MATERIAL.plate, top, MATERIAL.plate, MATERIAL.plate, MATERIAL.plate]
        table.add(object)
      }
    }
  }
  if (filmTexture) {
    const film = mesh(new THREE.PlaneGeometry(0.72, 0.96), material('#b4b7b8', 0, 0.7, { map: filmTexture }), 0.36, 0.0003, -0.48)
    film.rotation.x = -Math.PI / 2
    film.castShadow = false
    table.add(film)
  }
  return table
}

/** Where each place's module stands, in metres of the table, and its turn. */
const STANDS: Record<Place, [x: number, y: number, turn: number]> = {
  W2: [0, 0.36, Math.PI / 2],
  W3: [0, 0.6, Math.PI / 2],
  N1: [0.12, 0.96, 0],
  N2: [0.36, 0.96, 0],
  E2: [0.72, 0.36, -Math.PI / 2],
  E3: [0.72, 0.6, -Math.PI / 2],
}
export function stand (object: THREE.Object3D, place: Place) {
  const [x, y, turn] = STANDS[place]
  object.rotation.y = turn
  object.position.set(x - 0.002 * Math.sin(turn), PLATE, -y - 0.002 * Math.cos(turn))
}
/** The middle of the plate a place's module stands on. */
export function plateOf (place: Place): THREE.Vector3 {
  const [x, y, turn] = STANDS[place]
  return new THREE.Vector3(x - 0.122 * Math.sin(turn), PLATE, -y - 0.122 * Math.cos(turn))
}
/** Where a shuttle's middle is for its vial to be under the place's tool, in metres of the table. */
export function underTool (place: Place): [x: number, y: number] {
  const [x, y, turn] = STANDS[place]
  const out = TOOL - 0.002 + CUP
  return [x + out * Math.sin(turn), y - out * Math.cos(turn)]
}

// The modules ----------------------------------------------------------------------------------------------------------

/** How far a module's head comes down to the vial: the nozzle 11 mm into its neck, the stopper home in it, the capping head onto its cap. */
export const STROKE: Record<Kind, number> = { filling: 0.05, stoppering: 0.071, capping: 0.07, inspection: 0 }

export interface ModuleObject { kind: Kind, object: THREE.Group, down: (distance: number) => void, stopper?: THREE.Object3D }

type Point = [x: number, y: number, z: number]
interface Head { head: THREE.Group, stopper?: THREE.Object3D }

function createTube (along: THREE.Curve<THREE.Vector3>, radius: number): THREE.TubeGeometry {
  return new THREE.TubeGeometry(along, 72, radius, 10)
}
function through (points: Point[]): THREE.Curve<THREE.Vector3> {
  return new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)))
}

function createHead (kind: Kind): Head {
  if (kind === 'inspection') { // no head that moves: one camera that sees the vial from the side
    const y = 0.105 - HOME
    const head = group(box(0.012, 0.034, 0.03, MATERIAL.head, 0, y, -0.004), box(0.05, 0.056, 0.026, MATERIAL.head, 0, y, 0.012, 0.004))
    for (const [radius, depth, of, z] of [[0.021, 0.003, MATERIAL.white, 0.0265], [0.011, 0.012, MATERIAL.dark, 0.031], [0.0075, 0.0125, MATERIAL.cap, 0.031]] as const) {
      const ring = cylinder(radius, depth, of, 0, y, z)
      ring.rotation.x = Math.PI / 2
      head.add(ring)
    }
    return { head }
  }
  const plain = () => group(box(0.05, 0.05, 0.07, MATERIAL.head, 0, 0.02, 0.01, 0.004), box(0.034, 0.03, 0.036, MATERIAL.head, 0, 0, 0.0634, 0.004))
  const head = group(part(`head-${kind}`, plain, kind === 'stoppering' ? MATERIAL.head : undefined))
  const real = parts.has(`head-${kind}`)
  if (kind === 'filling') {
    if (!real) {
      head.add(cylinder(0.00105, 0.025, MATERIAL.steel, 0, -0.0275, 0.0634))
    }
    return { head }
  }
  if (kind === 'capping') {
    return { head }
  }
  const stopper = group(cylinder(0.0045, 0.005, MATERIAL.rubber, 0, -0.0025, 0), cylinder(0.0068, 0.003, MATERIAL.rubber, 0, 0.0015, 0))
  stopper.position.set(0, -0.0205, 0.0634)
  head.add(stopper, cylinder(0.0085, 0.006, MATERIAL.steel, 0, -0.0155, 0.0634))
  return { head, stopper }
}

interface Hose { object: THREE.Group, follow: (distance: number) => void }

/** A tube that is laid anew when the head has moved. */
function createHose (of: THREE.Material, lay: (distance: number) => THREE.Curve<THREE.Vector3>, ...clip: THREE.Object3D[]): Hose {
  const tube = mesh(createTube(lay(0), 0.003), of)
  let at = 0
  const follow = (distance: number) => {
    if (Math.abs(distance - at) > 0.0001) {
      at = distance
      tube.geometry.dispose()
      tube.geometry = createTube(lay(distance), 0.003)
    }
  }
  return { object: group(tube, ...clip), follow }
}
/** The filling head's tube, over the case's front edge through the clip there. */
function createFillingHose (): Hose {
  const from = HOME - PLATE + (parts.has('head-filling') ? 0.05 : 0.015)
  return createHose(MATERIAL.tube, distance => through([
    [0, from - distance, 0.0634], [0, from - distance + 0.02, 0.0634], [0, 0.437 - distance * 0.15, 0.032],
    [0, 0.45, -0.006], [0, 0.4515, -0.03], [0.006, 0.463, -0.075], [0.016, 0.49, -0.115],
  ]), part('tube-clip', () => group()))
}
/** The stoppering head's tube, with its motor's wires: out of the case's side, down, and from below up through the clip there, whose disc
 * turns with it. In bends of about 30 mm radius, as such a tube makes. */
function createStopperingHose (): Hose {
  const clip = part('tube-clip-side', () => group())
  const disc = clip.getObjectByName('disc')
  disc?.position.set(0.103, 0.411, -0.045)
  const out = new THREE.Vector3(0.125, 0.365, -0.111)
  const low = new THREE.Vector3(0.145, 0.303, -0.076)
  const way = new THREE.Vector3(-0.535, -0.03, 0.844)
  const held = new THREE.Vector3(0.11025, 0.411, -0.045)
  const from = (point: THREE.Vector3, direction: THREE.Vector3, length: number) => point.clone().addScaledVector(direction, length)
  return createHose(MATERIAL.cord, distance => {
    const y = HOME - PLATE + 0.0595 - distance
    const turn = 1.3 - distance * 2
    const along = new THREE.Vector3(0, Math.sin(turn), Math.cos(turn))
    if (disc) {
      disc.rotation.x = -turn
    }
    const tube = new THREE.CurvePath<THREE.Vector3>()
    tube.add(new THREE.CubicBezierCurve3(out, from(out, new THREE.Vector3(1, 0, 0), 0.041), from(low, way, -0.044), low))
    tube.add(new THREE.CubicBezierCurve3(low, from(low, way, 0.062), from(held, along, -0.032), held))
    tube.add(new THREE.CubicBezierCurve3(held, from(held, along, 0.085), new THREE.Vector3(-0.022, y + 0.14, 0.0634), new THREE.Vector3(-0.022, y, 0.0634)))
    return tube
  }, clip)
}

export interface CablesObject { object: THREE.Group, plug: (corded: boolean) => void }

/** What snaps into the table's frame behind a place: the holder with the place's name and, ``plug``ged, the two cables from a module's
 * sockets down through it. It stands as the place's module does. Nothing without the CAD's holder. */
export function createCables (place: Place): CablesObject {
  const object = group(...(parts.get('cable-holder') ?? []).filter(({ name }) => name === 'base' || name === `name-${place}`).map(({ geometry, material: own }) => mesh(geometry, own!)))
  if (object.children.length === 0) {
    return { object, plug: () => undefined }
  }
  const cord = (socket: number, held: number, radius: number, z: number, of: THREE.Material) => mesh(createTube(through([
    [socket, 0.056, -0.212], [socket, 0.056, -0.235], [(socket + held) / 2, 0.047, -0.29], [held, 0.012, z - 0.004],
    [held, -0.0195, z], [held, -0.0595, z], [held, -0.12, z], [held, -0.42, z + 0.004],
  ]), radius), of)
  const cords = group(cord(-0.028, -0.0226, 0.003, -0.3284, MATERIAL.network), cord(0.024, 0.0238, 0.00375, -0.3291, MATERIAL.cord))
  object.add(cords)
  const plug = (corded: boolean) => {
    cords.visible = corded
  }
  plug(false)
  return { object, plug }
}

/** The electrical box at a module's back, behind its clear door, and below it the network socket and the power inlet. */
function createElectrics (): Solid {
  const found = parts.get('ebox')
  if (found) {
    return group(...found.map(({ geometry, material: own }) => mesh(geometry, own!)))
  }
  return group(
    box(0.196, 0.297, 0.012, MATERIAL.shell, 0, 0.248, -0.212, 0.004),
    box(0.184, 0.285, 0.032, MATERIAL.door, 0, 0.248, -0.234, 0.004),
    box(0.034, 0.1, 0.02, MATERIAL.dark, 0.057, 0.32, -0.224),
    box(0.056, 0.085, 0.02, MATERIAL.cap, -0.045, 0.32, -0.224),
    box(0.088, 0.09, 0.02, MATERIAL.slate, 0.029, 0.188, -0.224),
    box(0.018, 0.085, 0.02, MATERIAL.white, -0.066, 0.188, -0.224),
    box(0.022, 0.022, 0.004, MATERIAL.steel, -0.028, 0.056, -0.206),
    box(0.05, 0.023, 0.006, MATERIAL.dark, 0.024, 0.056, -0.206),
  )
}

export function createModule (kind: Kind): ModuleObject {
  if (kind === 'inspection' && parts.has('camera-module')) { // one box with its Pi and the camera, on a profile: no case, no electrical box, and nothing moves
    return { kind, object: group(part('camera-module', () => group())), down: () => undefined }
  }
  const { head, stopper } = createHead(kind)
  // Without the CAD's clip nothing says where the stoppering head's tube goes.
  const hose = kind === 'filling' ? createFillingHose() : (kind === 'stoppering' && parts.has('tube-clip-side') ? createStopperingHose() : undefined)
  const down = (distance: number) => {
    head.position.y = HOME - PLATE - distance
    hose?.follow(distance)
  }
  down(0)
  const object = group(
    part('case-bottom', () => box(0.206, 0.1, 0.206, MATERIAL.case, 0, 0.05, -0.105, 0.004)),
    part('case-top', () => box(0.206, 0.318, 0.206, MATERIAL.dark, 0, 0.261, -0.105, 0.004)),
    createElectrics(),
    head,
    ...(hose ? [hose.object] : []),
  )
  return { kind, object, down, stopper }
}

// The vials and shuttles -----------------------------------------------------------------------------------------------

export interface VialObject { object: THREE.Group, set: (filled: number, stoppered: boolean, capped: boolean) => void }
/** A product in any packaging, whichever the line makes. */
export interface ProductObject extends VialObject { be: (pack: Pack) => void }

/** A body of revolution from its outline: (radius, height). */
function turnedBody (outline: [number, number][], of: THREE.Material): THREE.Mesh {
  return mesh(new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 32), of)
}
/** The lab's big vial, 19 x 65.3 mm as measured. */
export function createVial (): VialObject {
  const glass = turnedBody([[0, 0], [0.0085, 0], [0.0095, 0.0015], [0.0095, 0.0517], [0.0089, 0.0547], [0.0074, 0.0575], [0.0053, 0.0594], [0.0053, 0.0632], [0.00655, 0.0635], [0.00655, 0.0653], [0.0037, 0.0653]], MATERIAL.glass)
  const liquid = mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 1, 28).translate(0, 0.5, 0), MATERIAL.liquid, 0, 0.0012, 0)
  const stopper = group(cylinder(0.0035, 0.007, MATERIAL.rubber, 0, 0.0618, 0), cylinder(0.0064, 0.0015, MATERIAL.rubber, 0, 0.06605, 0))
  const cap = group(cylinder(0.00685, 0.0046, MATERIAL.crimp, 0, 0.0647, 0), cylinder(0.0065, 0.0009, MATERIAL.cap, 0, 0.06745, 0))
  const set = (filled: number, stoppered: boolean, capped: boolean) => {
    liquid.visible = filled > 0.01
    liquid.scale.y = Math.max(0.0005, 0.03 * filled)
    stopper.visible = stoppered
    cap.visible = capped
  }
  set(0, false, false)
  return { object: group(liquid, glass, stopper, cap), set }
}

/** The lab's cartridge, 11 x 64.55 mm as measured, neck down as it is made: open at the top, its plunger the stopper. */
export function createCartridge (): VialObject {
  const seal = group(cylinder(0.0039, 0.0043, MATERIAL.crimp, 0, 0.00155, 0))
  const glass = turnedBody([[0.0016, 0], [0.0035, 0], [0.0035, 0.0031], [0.00275, 0.0031], [0.00275, 0.005], [0.0043, 0.0059], [0.0055, 0.0078], [0.0055, 0.06455], [0.0045, 0.06455]], MATERIAL.glass)
  const liquid = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 1, 28).translate(0, 0.5, 0), MATERIAL.liquid, 0, 0.0078, 0)
  const plunger = cylinder(0.0045, 0.0075, MATERIAL.rubber, 0, 0.05675, 0)
  const set = (filled: number, stoppered: boolean) => {
    liquid.visible = filled > 0.01
    liquid.scale.y = Math.max(0.0005, 0.045 * filled)
    plunger.visible = stoppered
  }
  set(0, false)
  return { object: group(liquid, glass, plunger, seal), set }
}

/** The lab's small vial, 11.72 x 32 mm as measured. */
function createSmallVial (): VialObject {
  const glass = turnedBody([[0, 0], [0.0053, 0], [0.00586, 0.0006], [0.00586, 0.0256], [0.0052, 0.0262], [0.00407, 0.0264], [0.00407, 0.0286], [0.0049, 0.0286], [0.0049, 0.032], [0.0028, 0.032]], MATERIAL.glass)
  const liquid = mesh(new THREE.CylinderGeometry(0.0051, 0.0051, 1, 28).translate(0, 0.5, 0), MATERIAL.liquid, 0, 0.001, 0)
  const stopper = group(cylinder(0.0027, 0.005, MATERIAL.rubber, 0, 0.0295, 0), cylinder(0.0047, 0.0012, MATERIAL.rubber, 0, 0.0326, 0))
  const cap = group(cylinder(0.0051, 0.0042, MATERIAL.crimp, 0, 0.0312, 0), cylinder(0.0048, 0.0008, MATERIAL.cap, 0, 0.0337, 0))
  const set: VialObject['set'] = (filled, stoppered, capped) => {
    liquid.visible = filled > 0.01
    liquid.scale.y = Math.max(0.0005, 0.017 * filled)
    stopper.visible = stoppered
    cap.visible = capped
  }
  set(0, false, false)
  return { object: group(liquid, glass, stopper, cap), set }
}

/** The lab's 1 ml syringe, 81.3 mm long as measured, its needle shield down: open at the top, its plunger the stopper. */
function createSyringe (): VialObject {
  const liquid = mesh(new THREE.CylinderGeometry(0.0031, 0.0031, 1, 24).translate(0, 0.5, 0), MATERIAL.liquid, 0, 0.0185, 0)
  const plunger = cylinder(0.0032, 0.007, MATERIAL.rubber, 0, 0.0625, 0)
  const set: VialObject['set'] = (filled, stoppered) => {
    liquid.visible = filled > 0.01
    liquid.scale.y = Math.max(0.0005, 0.0405 * filled)
    plunger.visible = stoppered
  }
  set(0, false, false)
  return {
    object: group(
      turnedBody([[0, 0], [0.003, 0], [0.0038, 0.018], [0, 0.018]], MATERIAL.rubber),
      liquid,
      plunger,
      turnedBody([[0.0037, 0.017], [0.00405, 0.02], [0.00405, 0.0794], [0.0069, 0.0794], [0.0069, 0.0813], [0.0032, 0.0813]], MATERIAL.glass),
    ),
    set,
  }
}

/** The four packagings, m: the CAD's holder and nest for it; how much higher than the big vial's its foot is on a shuttle (``higher``) and in a nest
 * (``nested``); from its foot up to where the fingers hold it (``held``) and to its top (``high``). The heights are those the robots' places are
 * reckoned with. */
interface Form { create: () => VialObject, holder: string, nest: string, higher: number, nested: number, held: number, high: number }
const FORMS: Record<Pack, Form> = {
  'vial': { create: createVial, holder: 'holder', nest: 'nest', higher: 0, nested: 0, held: 0.06315, high: 0.0653 },
  'small-vial': { create: createSmallVial, holder: 'holder-vial-12mm', nest: 'nest-vial-12mm', higher: 0.0135, nested: 0.0025, held: 0.0263, high: 0.032 },
  'cartridge': { create: createCartridge, holder: 'holder-cartridge', nest: 'nest-cartridge', higher: 0.0027, nested: 0.0025, held: 0.04655, high: 0.06455 },
  'syringe': { create: createSyringe, holder: 'holder-syringe', nest: 'nest-syringe', higher: 0.00295, nested: 0.002, held: 0.0793, high: 0.0813 },
}
/** How much higher than for a big vial a robot's hand is when it takes this packaging from a shuttle or a nest. */
export const handHigher = (pack: Pack, from: 'shuttle' | 'nest') => FORMS[pack][from === 'nest' ? 'nested' : 'higher'] + FORMS[pack].held - FORMS.vial.held
/** How far a module's head comes down to this packaging. */
export const strokeOf = (kind: Kind, pack: Pack) => kind === 'inspection' ? 0 : STROKE[kind] + FORMS.vial.high - FORMS[pack].higher - FORMS[pack].high

/** One of several things in the same place, each made when it is first wanted. */
function createEither<K, T extends { object: THREE.Object3D }> (create: (kind: K) => T): { object: THREE.Group, be: (kind: K) => T } {
  const object = new THREE.Group()
  const made = new Map<K, T>()
  const be = (kind: K) => {
    let now = made.get(kind)
    if (!now) {
      now = create(kind)
      made.set(kind, now)
      object.add(now.object)
    }
    for (const one of made.values()) {
      one.object.visible = one === now
    }
    return now
  }
  return { object, be }
}
/** A product, of the packaging it is told to be; ``up``: how much higher than the big vial's its foot is there. */
function createProduct (up: (form: Form) => number): ProductObject {
  let how: Parameters<VialObject['set']> = [0, false, false]
  const either = createEither((pack: Pack) => {
    const product = FORMS[pack].create()
    product.object.position.y = up(FORMS[pack])
    return product
  })
  let now = either.be('vial')
  const set: VialObject['set'] = (...told) => {
    how = told
    now.set(...how)
  }
  const be = (pack: Pack) => {
    now = either.be(pack)
    now.set(...how)
  }
  return { object: either.object, set, be }
}

export interface ShuttleObject {
  object: THREE.Group
  vial: ProductObject
  /** The packaging it carries: its holder and what stands in it. */
  be: (pack: Pack) => void
  /** Put at x, y in metres of the table, turned; ``landed``: 0 floating, 1 on the tile. */
  put: (x: number, y: number, turn: number, landed: number) => void
}

export function createShuttle (): ShuttleObject {
  const body = group(box(0.118, 0.0055, 0.118, MATERIAL.slate, 0, 0.00275, 0, 0.0025), box(0.117, SLAB - 0.0053, 0.117, MATERIAL.white, 0, (SLAB + 0.0053) / 2, 0, 0.002))
  const pedestal = part('pedestal', () => cylinder(0.021, 0.06, MATERIAL.slate, 0, 0.03, 0), MATERIAL.slate)
  const holder = createEither((pack: Pack) => {
    const own = FORMS[pack].holder
    return { object: group(part(parts.has(own) ? own : 'holder', () => cylinder(0.0145, 0.014, MATERIAL.white, 0, 0.067, 0), MATERIAL.white)) }
  })
  const vial = createProduct(({ higher }) => higher)
  const load = group(group(pedestal), holder.object, vial.object)
  vial.object.position.y = HOLDS
  load.position.set(0, SLAB, -CUP)
  body.add(load)
  const object = group(body)
  const put = (x: number, y: number, turn: number, landed: number) => {
    object.position.set(x, 0, -y)
    object.rotation.y = turn
    body.position.y = FLOATS - (FLOATS - 0.0002) * landed
  }
  const be = (pack: Pack) => {
    holder.be(pack)
    vial.be(pack)
  }
  be('vial')
  return { object, vial, be, put }
}

/** Where the shuttle that stands at x, y (m of the table) has its holder, where the foot of a vial goes: by its turn on one side of it or the other. */
export function holderAt (shuttles: ShuttleObject[], [x, y]: [number, number]): [x: number, y: number, z: number] | undefined {
  const there = shuttles.find(({ object }) => object.visible && Math.hypot(object.position.x - x, object.position.z + y) < 0.01)
  return there?.vial.object.getWorldPosition(new THREE.Vector3()).toArray()
}

// The robots -----------------------------------------------------------------------------------------------------------

/** The KUKA KR 3 R540 (KUKA1, KUKA4) and the KR 4 R600 (KUKA5): the shoulder's height and how far it stands out, the upper arm, the forearm; m. */
const ARMS = { kr3: { high: 0.345, out: 0.02, upper: 0.26, fore: 0.26 }, kr4: { high: 0.33, out: 0, upper: 0.29, fore: 0.31 } }
export type Arm = keyof typeof ARMS
/** Their joints (modified Denavit-Hartenberg: alpha, a, theta, d; degrees and metres). */
function jointsOf (arm: Arm): [alpha: number, a: number, theta: number, d: number][] {
  const { high, out, upper, fore } = ARMS[arm]
  return [[0, 0, 0, high], [-90, out, 0, 0], [0, upper, -90, 0], [-90, 0.02, 0, fore], [90, 0, 0, 0], [-90, 0, 180, 0.075]]
}
/** The plate between a robot's foot and the table's corner plate. */
export const ADAPTER = 0.005
/** The disc between its flange and the gripper, as measured. */
const DISC = 0.0064
/** From its flange to the foot of the vial in the gripper: a SCHUNK EGP 25 whose fingers hold the vial under its collar. */
export const GRIP = DISC + 0.0727 + 0.03 + FORMS.vial.held

/** The six angles (degrees) that hold a vial's foot at x, y, z of the robot's base (metres, z up), the gripper straight down. */
export function robotAngles (x: number, y: number, z: number, arm: Arm = 'kr3'): number[] {
  const { high, upper, fore: along, out: shoulderOut } = ARMS[arm]
  const fore = Math.hypot(along, 0.02)
  const out = Math.hypot(x, y) - shoulderOut
  const height = z + GRIP + 0.075 - high
  const distance = Math.min(Math.hypot(out, height), upper + fore)
  const shoulder = Math.atan2(height, out) + Math.acos((upper ** 2 + distance ** 2 - fore ** 2) / (2 * upper * distance))
  const elbow = Math.atan2(height - upper * Math.sin(shoulder), out - upper * Math.cos(shoulder)) - Math.atan2(0.02, along)
  return [Math.atan2(y, x), -shoulder, shoulder - elbow, 0, Math.PI / 2 + elbow, 0].map(angle => THREE.MathUtils.radToDeg(angle))
}
/** Where the joints' frames are in the base's for these angles; the last is the flange, its z out of it. */
export function robotFrames (angles: number[], arm: Arm = 'kr3'): THREE.Matrix4[] {
  const at = new THREE.Matrix4()
  const step = new THREE.Matrix4()
  return jointsOf(arm).map(([alpha, a, theta, d], i) => {
    at.multiply(step.makeRotationX(THREE.MathUtils.degToRad(alpha)))
    at.multiply(step.makeTranslation(a, 0, 0))
    at.multiply(step.makeRotationZ(THREE.MathUtils.degToRad(theta + angles[i]!)))
    at.multiply(step.makeTranslation(0, 0, d))
    return at.clone()
  })
}

export interface RobotObject {
  object: THREE.Group
  vial: ProductObject
  /** 0: the gripper closed; 1: open. */
  grip: (open: number) => void
  /** What it holds put at x, y, z of the scene. */
  reach: (x: number, y: number, z: number) => void
  /** Its joints at these angles, as the controller gives them (KRL's ``$AXIS_ACT``, degrees): its 1st, 4th and 6th turn the other way than here. */
  hold: (axes: number[]) => void
}

/** The robot's links in its joints' frames, when the CAD's are not there. */
function plainLinks (): { at: number, object: THREE.Object3D }[] {
  const { white, dark, orange } = ROBOT_MATERIAL as Record<'white' | 'dark' | 'orange', THREE.Material>
  const along = (axis: 'x' | 'z', radius: number, length: number, of: THREE.Material, x: number, y: number, z: number) => {
    const link = cylinder(radius, length, of, x, y, z)
    link.rotation[axis] = Math.PI / 2
    return link
  }
  return [
    { at: 0, object: box(0.17, 0.17, 0.05, dark, 0, 0, 0.025) },
    { at: 0, object: along('x', 0.07, 0.17, white, 0, 0, 0.13) },
    { at: 1, object: along('x', 0.06, 0.16, orange, 0, 0, -0.06) },
    { at: 2, object: along('x', 0.05, 0.13, dark, 0, 0, 0) },
    { at: 2, object: box(0.26, 0.075, 0.07, white, 0.13, 0, 0, 0.015) },
    { at: 3, object: along('x', 0.045, 0.12, dark, 0, 0, 0) },
    { at: 4, object: along('x', 0.036, 0.24, white, 0, 0, -0.14) },
    { at: 5, object: along('x', 0.032, 0.075, orange, 0, 0, 0) },
    { at: 6, object: along('x', 0.022, 0.06, dark, 0, 0, -0.03) },
  ]
}

/** The gripper under its disc, closed, and its two fingers; +x is the first one's side. */
function createGripper (): { body: THREE.Object3D, fingers: THREE.Object3D[] } {
  const cad = parts.get('gripper')
  const body = new THREE.Group()
  const fingers = [new THREE.Group(), new THREE.Group()]
  if (cad) {
    for (const { geometry, material: own, name } of cad) { // named by part and colour: body-dark, left-steel
      const to = name.startsWith('left') ? fingers[0]! : (name.startsWith('right') ? fingers[1]! : body)
      to.add(mesh(geometry, own!))
    }
  } else {
    body.add(box(0.05, 0.0727, 0.034, MATERIAL.dark, 0, -0.03635, 0, 0.004))
    for (const [i, side] of [1, -1].entries()) {
      fingers[i]!.add(box(0.008, 0.032, 0.014, MATERIAL.steel, side * 0.0095, -0.0885, 0))
    }
  }
  return { body: group(body, ...fingers), fingers }
}

/** A robot whose base's x points along ``turned`` degrees of the table; a KR 3 where the KR 4's CAD is not there. */
export function createRobot (turned: number, wanted: Arm = 'kr3'): RobotObject {
  const arm = parts.has(wanted) ? wanted : 'kr3'
  const base = new THREE.Group()
  base.rotation.set(-Math.PI / 2, 0, THREE.MathUtils.degToRad(turned))
  const object = group(base, box(0.2, ADAPTER, 0.2, MATERIAL.steel, 0, -ADAPTER / 2, 0, 0.002))
  const joints: THREE.Object3D[] = [base]
  for (let i = 0; i < 6; i++) {
    const joint = new THREE.Group()
    joint.matrixAutoUpdate = false
    base.add(joint)
    joints.push(joint)
  }
  const cad = parts.get(arm)
  if (cad) {
    for (const { geometry, name } of cad) { // named by joint and colour: base-dark, j2-white
      const [at = '', color = ''] = name.split('-')
      joints[at === 'base' ? 0 : Number(at[1])]?.add(mesh(geometry, ROBOT_MATERIAL[color] ?? MATERIAL.slate))
    }
  } else {
    for (const link of plainLinks()) {
      joints[link.at]!.add(link.object)
    }
  }
  const tool = new THREE.Group()
  tool.rotation.x = -Math.PI / 2 // its y is up when the flange looks down
  joints.at(-1)!.add(tool)
  const { body, fingers } = createGripper()
  body.position.y = -DISC
  const vial = createProduct(({ held }) => FORMS.vial.held - held)
  vial.object.position.y = -GRIP
  tool.add(cylinder(0.02, DISC, MATERIAL.steel, 0, -DISC / 2, 0), body, vial.object)
  const grip = (open: number) => {
    for (const [i, finger] of fingers.entries()) { // 3 mm of stroke each; on the vial's neck after half of it
      finger.position.x = (i === 0 ? 1 : -1) * (0.00144 + open * 0.00156)
    }
  }
  grip(0)
  const turn = (angles: number[]) => {
    for (const [i, frame] of robotFrames(angles, arm).entries()) {
      joints[i + 1]!.matrix.copy(frame)
    }
    object.updateMatrixWorld(true)
  }
  const target = new THREE.Vector3()
  const reach = (x: number, y: number, z: number) => {
    base.updateWorldMatrix(true, false)
    base.worldToLocal(target.set(x, y, z))
    turn(robotAngles(target.x, target.y, target.z, arm))
  }
  const hold = (axes: number[]) => turn(axes.map((angle, i) => [0, 3, 5].includes(i) ? -angle : angle))
  return { object, vial, grip, reach, hold }
}

// The nests ------------------------------------------------------------------------------------------------------------

/** A nest's places, from its holder's middle, in metres: five by five. Its lip, for the robot that changes it, is at +z. */
export const SLOTS = Array.from({ length: 25 }, (_, i) => ({ x: (i % 5 - 2) * 0.04, z: 0.07 - Math.floor(i / 5) * 0.04 }))
/** The height of a vial's foot in a nest, from the mounting plate. */
export const NEST_FOOT = 0.077

export interface NestObject {
  object: THREE.Group
  /** Only what stands in the places ``from`` up to ``to`` is there. */
  show: (from: number, to: number) => void
}

/** A nest of a packaging, empty or ``finished``, in its printed holder on the mounting plate beside a robot; without a packaging the holder alone. */
export function createNest (holds: 'empty' | 'finished', pack?: Pack): NestObject {
  const plainHolder = () => box(0.22, 0.07, 0.22, MATERIAL.slate, 0, 0.035, 0)
  const plainNest = () => group(
    box(0.206, 0.007, 0.206, MATERIAL.white, 0, 0.0735, 0),
    box(0.068, 0.008, 0.017, MATERIAL.white, 0, 0.074, 0.1115),
    ...SLOTS.map(({ x, z }) => cylinder(0.0105, 0.004, MATERIAL.white, x, 0.079, z)),
  )
  const holder = part('nest-holder', plainHolder)
  if (!pack) {
    return { object: group(holder), show: () => undefined }
  }
  const { create, nest, nested } = FORMS[pack]
  const products = SLOTS.map(({ x, z }) => {
    const { object, set } = create()
    set(holds === 'finished' ? 1 : 0, holds === 'finished', holds === 'finished')
    object.position.set(x, NEST_FOOT + nested, z)
    return object
  })
  const show = (from: number, to: number) => {
    for (const [i, product] of products.entries()) {
      product.visible = i >= from && i < to
    }
  }
  return { object: group(holder, part(parts.has(nest) ? nest : 'nest', plainNest), ...products), show }
}

/** The grey EU box for rejected vials, 300 x 200 x 75 mm, its long side along x, in the brackets that hold it on its plate. */
export function createRejectBox (): THREE.Group {
  const [long, wide, high, wall] = [0.27, 0.17, 0.075, 0.003]
  return group(part('reject-fixture', () => group()), part('reject-box', () => group(
    box(long, wall, wide, MATERIAL.slate, 0, 0.01, 0),
    ...[1, -1].flatMap(side => [
      box(wall, high, wide, MATERIAL.slate, side * long / 2, high / 2, 0),
      box(long, high, wall, MATERIAL.slate, 0, high / 2, side * wide / 2),
      box(0.015, wall, 0.2, MATERIAL.slate, side * 0.1425, high - wall / 2, 0),
      box(0.3, wall, 0.015, MATERIAL.slate, 0, high - wall / 2, side * 0.0925),
    ]),
  )))
}
