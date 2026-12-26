import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { materials, PLATE } from './scene'

/** The line as it would stand in a pharmaceutical production: in an isolator, its parts in stainless steel. Only what is seen
 * changes: other finishes on the same parts, and a sheet, a chamber and a cabinet round them. Nothing here knows of a run. */

// The finishes ---------------------------------------------------------------------------------------------------------

type Finish = Pick<THREE.MeshStandardMaterialParameters, 'color' | 'metalness' | 'roughness'>
const FINISHES = {
  /** Ground: the large faces. */
  satin: { color: '#b3b9bd', metalness: 1, roughness: 0.34 },
  polished: { color: '#d0d5d8', metalness: 1, roughness: 0.17 },
  /** Between two others, for their seams to be seen. */
  dull: { color: '#7f888d', metalness: 0.95, roughness: 0.42 },
  /** The robots' smooth, washable paint. */
  paint: { color: '#f1f3f4', metalness: 0, roughness: 0.24 },
} satisfies Record<string, Finish>

/** What gets another finish, by the names the scene gives its materials; all else (glass, vials, cables, the nests' plastic) stays. */
const WEARS: Record<string, keyof typeof FINISHES> = {
  'case': 'satin', 'dark': 'dull', 'slate': 'dull', 'white': 'polished', 'shell': 'satin', 'head': 'polished', 'board': 'satin', 'red': 'dull',
  'robot/white': 'paint', 'robot/dark': 'dull', 'robot/grey': 'polished',
  'case-bottom/case-bottom': 'satin', 'case-top/case-top': 'satin', 'ebox/shell': 'satin', 'nest-pedestal/nest-pedestal': 'satin', 'gripper/body-dark': 'satin',
  'head-stoppering/head-stoppering': 'polished',
  'head-filling/arm': 'satin', 'head-filling/shoe': 'dull', 'head-filling/filling-body': 'polished',
  'head-capping/arm': 'satin', 'head-capping/shoe': 'dull', 'head-capping/capping-body': 'polished', 'head-capping/capping-collet': 'polished',
  'camera-module/plate': 'satin', 'camera-module/housing': 'satin', 'camera-module/lid': 'satin', 'camera-module/bung': 'dull', 'camera-module/foot': 'dull',
}
const before = new Map<THREE.MeshStandardMaterial, { color: THREE.Color, metalness: number, roughness: number }>()

/** Gives the scene's parts their stainless steel, or what they had. */
export function wearSteel (steel: boolean) {
  for (const [material, { color, metalness, roughness }] of before) {
    material.color.copy(color)
    Object.assign(material, { metalness, roughness })
  }
  before.clear()
  if (!steel) {
    return
  }
  for (const [name, material] of materials()) {
    const finish = WEARS[name]
    if (finish) {
      const { color, metalness, roughness } = material
      before.set(material, { color: color.clone(), metalness, roughness })
      material.setValues(FINISHES[finish])
    }
  }
}

// The isolator ---------------------------------------------------------------------------------------------------------

/** The table's middle, and the chamber's inside round it. */
const MIDDLE = [0.36, -0.48] as const
const WIDE = 1.6
const DEEP = 1.84
const HIGH = 0.82
const FLOOR = -0.96

/** What is behind the isolator: a clean room's light walls, whatever the page's theme. */
export const CLEAN_ROOM = '#dfe6e9'

export interface Isolator {
  object: THREE.Group
  /** What the steel mirrors: a clean room with its lights. */
  surroundings: THREE.Texture
  /** Takes the ceiling away when it would stand between the camera and the line. */
  see: (from: THREE.Vector3) => void
  dispose: () => void
}

export function createIsolator (renderer: THREE.WebGLRenderer): Isolator {
  const kept: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(thing: T): T => {
    kept.push(thing)
    return thing
  }
  const surroundings = keep(cleanRoom(renderer))
  const brushed = keep(brush())
  const steel = keep(new THREE.MeshStandardMaterial({ ...FINISHES.satin, roughness: 0.62, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.12 }))
  const sheet = keep(new THREE.MeshStandardMaterial({ ...FINISHES.satin, color: '#9fa6aa', roughness: 0.6, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.1 }))
  /** The chamber's floor: darker than the sheet over the tiles, for the table to stand out. */
  const deck = keep(new THREE.MeshStandardMaterial({ color: '#5b656b', metalness: 0.85, roughness: 0.75, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.1 }))
  const polished = keep(new THREE.MeshStandardMaterial(FINISHES.polished))
  const seam = keep(new THREE.MeshStandardMaterial({ color: '#4a5257', metalness: 0.3, roughness: 0.7 }))
  const seal = keep(new THREE.MeshStandardMaterial({ color: '#2a2f32', roughness: 0.75 }))
  const glass = keep(new THREE.MeshStandardMaterial({ color: '#d5e6ec', metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }))
  const plastic = keep(new THREE.MeshStandardMaterial({ color: '#f4f5f4', roughness: 0.42 }))
  const light = keep(new THREE.MeshBasicMaterial({ color: '#fbfdff' }))
  const screen = keep(new THREE.MeshStandardMaterial({ color: '#10181c', roughness: 0.15 }))

  function add (to: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const object = new THREE.Mesh(keep(geometry), material)
    object.position.set(x, y, z)
    object.castShadow = false // the chamber is lit from its ceiling: its frame throws nothing on the line
    object.receiveShadow = !material.transparent
    to.add(object)
    return object
  }

  const object = new THREE.Group()
  const inside = new THREE.Group()
  inside.position.set(MIDDLE[0], PLATE, MIDDLE[1])
  object.add(inside)

  // One sheet over the tiles, folded down to the deck the modules stand on.
  add(object, slab(0.72, 0.96, -PLATE + 0.002, 0.004, 0.003), sheet, 0.36, PLATE - 0.002, -0.48)
  add(inside, slab(WIDE + 0.1, DEEP + 0.1, 0.03, 0.05, 0.004), deck, 0, -0.03, 0)
  // Below: the cabinet with the controllers.
  const top = PLATE - 0.03
  const cabinet = top - FLOOR - 0.09
  add(inside, new RoundedBoxGeometry(WIDE, cabinet, DEEP, 3, 0.02), steel, 0, -0.03 - cabinet / 2, 0)
  for (const [turn, long, out] of [[0, WIDE, DEEP], [1, DEEP, WIDE], [2, WIDE, DEEP], [3, DEEP, WIDE]] as const) {
    const side = new THREE.Group()
    side.rotation.y = turn * Math.PI / 2
    inside.add(side)
    const doors = 3
    const door = (long - 0.1) / doors
    for (let i = 0; i < doors; i++) {
      const x = (i - (doors - 1) / 2) * door
      add(side, slab(door - 0.012, cabinet - 0.1, 0.012, 0.012, 0.002, true), steel, x, -0.03 - cabinet / 2, out / 2 - 0.002)
      add(side, new THREE.CapsuleGeometry(0.006, 0.12, 4, 12), polished, x + door / 2 - 0.05, -0.2, out / 2 + 0.026)
    }
  }
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      add(inside, new THREE.CylinderGeometry(0.022, 0.032, 0.09, 24), polished, x * (WIDE / 2 - 0.12), FLOOR - PLATE + 0.045, z * (DEEP / 2 - 0.12))
    }
  }

  // The walls: panes with their seals in a steel frame, without gloves. What goes in and out goes through ports.
  function wall (turn: number, long: number, out: number, panes: [from: number, to: number][], port?: { x: number, canister: boolean }) {
    const side = new THREE.Group()
    side.rotation.y = turn
    inside.add(side)
    const high = HIGH - 0.1
    const middle = HIGH / 2
    const shape = rounded(long, HIGH, 0.012)
    for (const [from, to] of panes) {
      const x = (from + to) / 2
      const pane = to - from
      shape.holes.push(rounded(pane, high, 0.04, x))
      const seals = rounded(pane + 0.004, high + 0.004, 0.042)
      seals.holes.push(rounded(pane - 0.014, high - 0.014, 0.034))
      add(side, new THREE.ExtrudeGeometry(seals, { depth: 0.012, bevelEnabled: false, curveSegments: 8 }), seal, x, middle, out / 2 - 0.006)
      add(side, new THREE.ShapeGeometry(rounded(pane, high, 0.04), 8), glass, x, middle, out / 2).renderOrder = 5
    }
    add(side, new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 8 }), steel, 0, middle, out / 2 - 0.015)
    if (port) {
      const at = transferPort(port.canister)
      at.position.set(port.x, 0.27, out / 2 + 0.018)
      side.add(at)
    }
  }
  /** A rapid transfer port (RTP), its axis along z, out of the chamber: closed, or with a canister docked on it. */
  function transferPort (canister: boolean): THREE.Group {
    const port = new THREE.Group()
    const turned = (radius: number, depth: number, material: THREE.Material, z: number, far = radius) => {
      add(port, new THREE.CylinderGeometry(far, radius, depth, 64), material, 0, 0, z).rotation.x = Math.PI / 2
    }
    const handle = (x: number, y: number, z: number, along: 'x' | 'y' | 'z', length: number) => {
      const bar = add(port, new THREE.CapsuleGeometry(0.0075, length, 6, 16), polished, x, y, z)
      bar.rotation.set(along === 'z' ? Math.PI / 2 : 0, 0, along === 'x' ? Math.PI / 2 : 0)
    }
    turned(0.172, 0.018, polished, 0) // the flange in the wall, its bolts, its seal, and its door on the inside
    for (let i = 0; i < 12; i++) {
      const angle = (i + 0.5) * Math.PI / 6
      add(port, new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6), seam, Math.cos(angle) * 0.16, Math.sin(angle) * 0.16, 0.012).rotation.x = Math.PI / 2
    }
    turned(0.146, 0.03, seal, 0.004)
    turned(0.138, 0.02, polished, -0.045)
    // The lever that locks the port and shows whether it is.
    const lever = add(port, new THREE.CapsuleGeometry(0.0075, 0.075, 6, 14), polished, 0.158, 0.105, 0.03)
    lever.rotation.z = -Math.PI / 4
    add(port, new THREE.SphereGeometry(0.014, 20, 14), seal, 0.19, 0.137, 0.03)
    if (!canister) { // its door from outside
      turned(0.138, 0.03, steel, 0.014)
      turned(0.05, 0.012, polished, 0.034)
      handle(0, 0, 0.058, 'x', 0.11)
      for (const x of [-0.055, 0.055]) {
        add(port, new THREE.CylinderGeometry(0.006, 0.006, 0.032, 14), polished, x, 0, 0.044).rotation.x = Math.PI / 2
      }
      return port
    }
    turned(0.15, 0.028, polished, 0.03)
    turned(0.128, 0.31, steel, 0.195)
    for (const z of [0.075, 0.325]) {
      turned(0.1315, 0.012, polished, z)
    }
    const end = add(port, new THREE.SphereGeometry(0.128, 48, 20, 0, 2 * Math.PI, 0, Math.PI / 2), steel, 0, 0, 0.35)
    end.rotation.x = Math.PI / 2
    end.scale.y = 0.3
    turned(0.03, 0.02, polished, 0.392)
    for (const x of [-0.158, 0.158]) { // to carry and turn it by
      handle(x, 0, 0.2, 'z', 0.15)
      for (const z of [0.135, 0.265]) {
        const foot = add(port, new THREE.CylinderGeometry(0.006, 0.006, 0.034, 14), polished, x * 0.9, 0, z)
        foot.rotation.z = Math.PI / 2
      }
    }
    add(port, new THREE.CylinderGeometry(0.1292, 0.1292, 0.09, 24, 1, true, Math.PI - 0.38, 0.76), plastic, 0, 0, 0.2).rotation.x = Math.PI / 2 // its label
    // The bracket that carries it.
    for (const x of [-0.07, 0.07]) {
      add(port, new THREE.BoxGeometry(0.014, 0.02, 0.29), polished, x, -0.13, 0.15)
      const stay = add(port, new THREE.BoxGeometry(0.012, 0.014, 0.25), polished, x, -0.195, 0.1)
      stay.rotation.x = -0.55
    }
    return port
  }
  const [half, deep] = [WIDE / 2 - 0.035, DEEP / 2 - 0.05]
  wall(0, WIDE + 0.03, DEEP, [[-half, -0.0225], [0.0225, half]])
  wall(Math.PI, WIDE + 0.03, DEEP, [[-half, -0.46], [-0.02, half]], { x: -0.24, canister: false }) // at the rejected vials' bin
  wall(Math.PI / 2, DEEP, WIDE, [[-0.37, 0.225], [0.27, deep]], { x: -0.6, canister: true }) // at the nest of finished vials
  wall(-Math.PI / 2, DEEP, WIDE, [[-deep, -0.27], [-0.225, 0.37]], { x: 0.6, canister: true }) // at the nest of empty ones

  // Above: the clean air's filters, whose whole face gives air and light.
  const ceiling = new THREE.Group()
  ceiling.position.y = HIGH
  inside.add(ceiling)
  add(ceiling, new RoundedBoxGeometry(WIDE + 0.09, 0.2, DEEP + 0.09, 4, 0.025), steel, 0, 0.11, 0)
  add(ceiling, new THREE.BoxGeometry(WIDE - 0.1, 0.004, DEEP - 0.1), light, 0, 0.007, 0)
  for (let i = -1; i <= 1; i++) {
    add(ceiling, new THREE.BoxGeometry(WIDE - 0.1, 0.006, 0.012), polished, 0, 0.005, i * (DEEP - 0.1) / 4)
  }
  for (const z of [-0.45, 0.45]) {
    add(ceiling, new THREE.CylinderGeometry(0.11, 0.11, 0.16, 40), polished, 0, 0.29, z)
    add(ceiling, new THREE.TorusGeometry(0.112, 0.008, 10, 48), steel, 0, 0.365, z).rotation.x = Math.PI / 2
  }

  // In the cabinet's right door: the operator's screen, dark, as it shows nothing of the run.
  const panel = new THREE.Group()
  panel.position.set(WIDE / 2 - 0.34, -0.22, DEEP / 2 + 0.02)
  inside.add(panel)
  add(panel, new RoundedBoxGeometry(0.3, 0.21, 0.024, 4, 0.01), polished)
  add(panel, new THREE.PlaneGeometry(0.27, 0.18), screen, 0, 0, 0.0125)

  const see = (from: THREE.Vector3) => {
    // The line's far side is seen below the ceiling, or the ceiling is not there.
    const x = from.x - MIDDLE[0]
    const z = from.z - MIDDLE[1]
    const away = Math.hypot(x, z)
    const edge = Math.min(WIDE / 2 / Math.max(1e-6, Math.abs(x) / away), DEEP / 2 / Math.max(1e-6, Math.abs(z) / away))
    ceiling.visible = away < edge ? from.y < PLATE + HIGH : (from.y - PLATE) * (edge + 0.5) / (away + 0.5) < HIGH - 0.05
  }
  return {
    object,
    surroundings,
    see,
    dispose: () => {
      for (const thing of kept) {
        thing.dispose()
      }
    },
  }
}

/** The lights and the dark of a clean room, for steel to look like steel: it shows nothing but what is round it. */
function cleanRoom (renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene()
  const add = (geometry: THREE.BufferGeometry, color: string, strength: number, x = 0, y = 0, z = 0) => {
    const object = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }))
    object.position.set(x, y, z)
    room.add(object)
  }
  add(new THREE.BoxGeometry(12, 6, 12), '#c3ccd1', 0.95)
  add(new THREE.BoxGeometry(11.9, 0.1, 11.9), '#8f999f', 0.7, 0, -2.9, 0)
  for (const x of [-3.6, 0, 3.6]) { // the ceiling's lamps
    add(new THREE.BoxGeometry(1.1, 0.05, 9), '#f4f9ff', 5, x, 2.9, 0)
  }
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.05, 3.4, 1.5), '#ffffff', 3.2, side * 5.8, 0.4, -2.6) // windows
    add(new THREE.BoxGeometry(0.05, 3.6, 2), '#2b3338', 0.4, side * 5.8, 0, 1.6) // and doors
    add(new THREE.BoxGeometry(2, 3.4, 0.05), '#ffffff', 2.4, side * 2.6, 0.5, side * 5.8)
    add(new THREE.BoxGeometry(2.4, 3.6, 0.05), '#2b3338', 0.4, side * -2, 0, side * 5.8)
  }
  const generator = new THREE.PMREMGenerator(renderer)
  const { texture } = generator.fromScene(room, 0.02)
  generator.dispose()
  room.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      object.material.dispose()
    }
  })
  return texture
}

/** A rectangle with round corners, its middle at x, y. */
function rounded (width: number, height: number, radius: number, x = 0, y = 0): THREE.Shape {
  const [left, right, low, high] = [x - width / 2, x + width / 2, y - height / 2, y + height / 2]
  const shape = new THREE.Shape()
  shape.moveTo(left + radius, low)
  shape.lineTo(right - radius, low).absarc(right - radius, low + radius, radius, -Math.PI / 2, 0, false)
  shape.lineTo(right, high - radius).absarc(right - radius, high - radius, radius, 0, Math.PI / 2, false)
  shape.lineTo(left + radius, high).absarc(left + radius, high - radius, radius, Math.PI / 2, Math.PI, false)
  shape.lineTo(left, low + radius).absarc(left + radius, low + radius, radius, Math.PI, 1.5 * Math.PI, false)
  return shape
}
/** A plate with round corners and broken edges, lying with its foot at y = 0; or standing, its back at z = 0. */
function slab (width: number, depth: number, thick: number, radius: number, bevel: number, standing = false): THREE.BufferGeometry {
  const shape = rounded(width - 2 * bevel, depth - 2 * bevel, Math.max(0.001, radius - bevel))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thick - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 }).translate(0, 0, bevel)
  return standing ? geometry : geometry.rotateX(-Math.PI / 2)
}
/** Fine lines in one direction, as a brush leaves them: a metre of steel. */
function brush (): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  // The same lines every time: a view is not another one because it was opened again.
  let seed = 7
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647
    return seed / 2_147_483_647
  }
  for (let row = 0; row < size; row++) {
    let value = 150 + random() * 60
    for (let column = 0; column < size; column++) {
      value += (180 - value) * 0.02 + (random() - 0.5) * 7
      data.fill(value, (row * size + column) * 4, (row * size + column) * 4 + 3)
      data[(row * size + column) * 4 + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1, 3)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}
