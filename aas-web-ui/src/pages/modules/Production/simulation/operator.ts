import type { HelperObject, Stance } from './helpers'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOOR } from './helpers'
import { BOX, createSupplies, joint, paint, solid } from './supplies'

/** A person of 1.76 m in a clean room's light-blue trousers and top, with cap, mask, gloves and white shoes; looks along +z. The clothes are one
 * skin over the bones, so that they bend at the joints. */

const HIP = { x: 0.092, y: 0.91 }
const SHOULDER = { x: 0.172, y: 1.412 }
const [THIGH, SHIN, UPPER, FORE] = [0.41, 0.415, 0.29, 0.255]
const ANKLE = HIP.y - THIGH - SHIN
/** The middle of the gloves' palms, from the wrists. */
const PALM = 0.075

const { lerp, smoothstep, clamp } = THREE.MathUtils

// The body's shape -----------------------------------------------------------------------------------------------------

/** One ring round a limb or the body: at a height, half as wide and deep, its middle, how square it is (2: an ellipse), and the bones it follows. */
interface Ring { y: number, w: number, d: number, x?: number, z?: number, square?: number, bones: [bone: number, weight: number][] }

/** A skin through rings from below up; ``folds``: how much its cloth creases, m. */
function skin (rings: Ring[], folds: (ring: Ring, angle: number) => number = () => 0): THREE.BufferGeometry {
  const ROUND = 40
  const [position, index, weight, faces]: number[][] = [[], [], [], []]
  for (const ring of rings) {
    const bones = [...ring.bones, [0, 0], [0, 0]].slice(0, 4)
    while (bones.length < 4) {
      bones.push([0, 0])
    }
    for (let i = 0; i < ROUND; i++) {
      const angle = i / ROUND * 2 * Math.PI
      const power = 2 / (ring.square ?? 2)
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
      const fold = 1 + folds(ring, angle) / Math.max(ring.w, ring.d, 0.001)
      position!.push((ring.x ?? 0) + ring.w * Math.sign(cos) * Math.abs(cos) ** power * fold, ring.y, (ring.z ?? 0) + ring.d * Math.sign(sin) * Math.abs(sin) ** power * fold)
      index!.push(...bones.map(([bone]) => bone!))
      weight!.push(...bones.map(([, of]) => of!))
    }
  }
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < ROUND; i++) {
      const [a, b] = [r * ROUND + i, r * ROUND + (i + 1) % ROUND]
      faces!.push(a, a + ROUND, b, b, a + ROUND, b + ROUND)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position!, 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index!, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight!, 4))
  geometry.setIndex(faces!)
  geometry.computeVertexNormals()
  return geometry
}
/** Rings between the given ones, along a smooth curve. */
function finer (rings: Ring[], bonesAt: (y: number) => Ring['bones'], step = 0.012): Ring[] {
  const all: Ring[] = []
  for (let i = 0; i + 1 < rings.length; i++) {
    const [p, a, b, q] = [rings[Math.max(0, i - 1)]!, rings[i]!, rings[i + 1]!, rings[Math.min(rings.length - 1, i + 2)]!]
    const parts = Math.max(1, Math.round((b.y - a.y) / step))
    for (let k = 0; k < parts + (i + 2 === rings.length ? 1 : 0); k++) {
      const t = k / parts
      const curve = (of: (ring: Ring) => number) => {
        const slope = (from: Ring, to: Ring) => to.y - from.y < 0.0001 ? 0 : (of(to) - of(from)) / (to.y - from.y) * (b.y - a.y)
        const [m, n] = [slope(p, b), slope(a, q)]
        return (2 * t ** 3 - 3 * t ** 2 + 1) * of(a) + (t ** 3 - 2 * t ** 2 + t) * m + (3 * t ** 2 - 2 * t ** 3) * of(b) + (t ** 3 - t ** 2) * n
      }
      const y = lerp(a.y, b.y, t)
      all.push({ y, w: Math.max(0.001, curve(({ w }) => w)), d: Math.max(0.001, curve(({ d }) => d)), x: curve(({ x }) => x ?? 0), z: curve(({ z }) => z ?? 0), square: curve(({ square }) => square ?? 2), bones: bonesAt(y) })
    }
  }
  return all
}
const ring = (y: number, w: number, d: number, z = 0, square = 2, x = 0): Ring => ({ y, w, d, z, square, x, bones: [] })

/** The bones, by number: hips, chest, then thigh, shin, upper arm and forearm, left (+x) and right. */
const [HIPS, CHEST] = [0, 1]
const boneOf = (limb: 'thigh' | 'shin' | 'upper' | 'fore', side: number) => ({ thigh: 2, shin: 3, upper: 4, fore: 5 })[limb] + (side > 0 ? 0 : 4)
/** From one bone to the next round a joint at ``at``, over ``wide`` m. */
function blend (y: number, at: number, wide: number, above: number, below: number): Ring['bones'] {
  const part = smoothstep(y, at - wide, at + wide)
  return [[above, part], [below, 1 - part]]
}

/** The top: over the hips, to the collar. */
function createTop (): THREE.BufferGeometry {
  const rings = finer([
    ring(0.838, 0.184, 0.137, -0.004, 2.3), ring(0.843, 0.188, 0.141, -0.004, 2.3), ring(0.9, 0.181, 0.134, -0.005, 2.3), ring(0.97, 0.168, 0.121, 0, 2.3), ring(1.06, 0.156, 0.11, 0.004, 2.3), ring(1.16, 0.16, 0.112, 0.004, 2.3),
    ring(1.27, 0.176, 0.121, 0.004, 2.4), ring(1.35, 0.184, 0.119, 0, 2.4), ring(1.405, 0.186, 0.106, -0.006, 2.3), ring(1.445, 0.16, 0.088, -0.012), ring(1.475, 0.108, 0.071, -0.012), ring(1.495, 0.071, 0.064, -0.008), ring(1.515, 0.064, 0.062, -0.004), ring(1.522, 0.06, 0.058, -0.004), ring(1.515, 0.052, 0.05, -0.004),
  ].toSorted((a, b) => a.y - b.y || b.w - a.w).filter(({ w, y }) => !(y === 1.515 && w < 0.06)), y => blend(y, 1.06, 0.14, CHEST, HIPS))
  return skin(rings, ({ y }, angle) => { // its cloth hangs in folds over the waist and from the chest
    const low = smoothstep(1.3 - y, 0, 0.45)
    return 0.0035 * low * Math.sin(angle * 5 + 9 * y) + 0.0025 * low * Math.sin(angle * 11 - 14 * y) + 0.003 * Math.exp(-(((y - 1.05) / 0.06) ** 2)) * Math.sin(y * 130 + 2 * Math.sin(angle * 2))
  })
}
/** The trousers' seat, under the top. */
function createSeat (): THREE.BufferGeometry {
  return skin(finer([ring(0.795, 0.03, 0.05, -0.004), ring(0.81, 0.1, 0.09, -0.004), ring(0.85, 0.165, 0.115, -0.004, 2.3), ring(0.98, 0.155, 0.108, 0, 2.3)], () => [[HIPS, 1]]))
}
function createLeg (side: number): THREE.BufferGeometry {
  const at = (down: number, w: number, d: number, z = 0) => ring(HIP.y - down, w, d, z, 2.1, side * (HIP.x + 0.006 * (1 - down)))
  const rings = finer([
    at(0.79, 0.06, 0.071, -0.004), at(0.785, 0.063, 0.074, -0.004), at(0.7, 0.06, 0.069, -0.006), at(0.56, 0.063, 0.071, -0.008), at(0.42, 0.066, 0.074, 0.002), at(0.3, 0.074, 0.083, 0.002), at(0.15, 0.084, 0.099, 0), at(0.02, 0.079, 0.1, -0.004), at(-0.05, 0.076, 0.09, -0.004), at(-0.09, 0.05, 0.07, -0.004),
  ], y => y > HIP.y - 0.2 ? blend(y, HIP.y - 0.02, 0.1, HIPS, boneOf('thigh', side)) : blend(y, HIP.y - THIGH, 0.06, boneOf('thigh', side), boneOf('shin', side)))
  return skin(rings, ({ y }, angle) => {
    const knee = Math.exp(-(((y - HIP.y + THIGH + 0.02) / 0.05) ** 2))
    const foot = Math.exp(-(((y - 0.17) / 0.06) ** 2))
    return 0.002 * Math.sin(angle * 4 + 11 * y) + (0.0028 * knee + 0.0035 * foot) * Math.sin(y * 150 + 1.6 * Math.sin(angle))
  })
}
function createSleeve (side: number): THREE.BufferGeometry {
  const at = (down: number, r: number, d = r) => ring(SHOULDER.y - down, r, d, -0.004, 2, side * SHOULDER.x)
  const rings = finer([
    at(0.545, 0.03), at(0.54, 0.034), at(0.5, 0.036), at(0.42, 0.042), at(0.33, 0.047), at(UPPER, 0.05), at(0.2, 0.053), at(0.1, 0.057, 0.061), at(0.03, 0.057, 0.062), at(0, 0.053, 0.058), at(-0.016, 0.045, 0.049), at(-0.028, 0.031, 0.034), at(-0.034, 0.016, 0.017), at(-0.036, 0.002),
  ], y => blend(y, SHOULDER.y - UPPER, 0.045, boneOf('upper', side), boneOf('fore', side)))
  return skin(rings, ({ y }, angle) => {
    const elbow = Math.exp(-(((y - SHOULDER.y + UPPER) / 0.05) ** 2))
    const cuff = Math.exp(-(((y - SHOULDER.y + 0.47) / 0.05) ** 2))
    return 0.0012 * Math.sin(angle * 4 + 17 * y) + (0.0026 * elbow + 0.002 * cuff) * Math.sin(y * 170 + 1.5 * Math.sin(angle))
  })
}

// The head -------------------------------------------------------------------------------------------------------------

/** The face at an angle round (0: ahead) and up, m from the head's middle. */
function face (round: number, up: number): THREE.Vector3 {
  const point = new THREE.Vector3(0.076 * Math.cos(up) * Math.sin(round), 0.115 * Math.sin(up), 0.096 * Math.cos(up) * Math.cos(round))
  const low = Math.max(0, -point.y / 0.115)
  const ahead = clamp(point.z / 0.08, -1, 1)
  point.x *= 1 - 0.24 * low ** 2
  point.z += ahead > 0 ? 0.013 * low * ahead : -0.035 * low * ahead
  const bump = (x: number, y: number, wide: number, high: number) => Math.exp(-(((point.x - x) / wide) ** 2) - ((point.y - y) / high) ** 2)
  if (ahead > 0) {
    const { x, y } = point
    point.z += 0.021 * Math.exp(-((x / 0.0105) ** 2)) * smoothstep(-y, -0.022, 0.03) * smoothstep(y, -0.05, -0.028) // the nose
    point.z += 0.004 * (bump(0.03, 0.03, 0.022, 0.008) + bump(-0.03, 0.03, 0.022, 0.008)) - 0.007 * (bump(0.031, 0.01, 0.017, 0.011) + bump(-0.031, 0.01, 0.017, 0.011)) // brows and eyes
    point.z += 0.004 * (bump(0.042, -0.022, 0.018, 0.016) + bump(-0.042, -0.022, 0.018, 0.016)) // cheeks
  }
  return point
}
/** A patch over the head: ``at`` gives its points for u and v from 0 to 1. */
function patch (at: (u: number, v: number) => THREE.Vector3, across: number, high: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, across, high)
  const { position, uv } = geometry.attributes as Record<'position' | 'uv', THREE.BufferAttribute>
  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = at(uv.getX(i), uv.getY(i))
    position.setXYZ(i, x, y, z)
  }
  geometry.computeVertexNormals()
  return geometry
}

function createHead (): THREE.Group {
  const [flesh, cap, band, mask, white, iris, dark, loop] = [paint('#d9a583', 0.62), paint('#62abbb', 0.92), paint('#4f99aa', 0.9), paint('#f6f8f9', 0.85), paint('#f4f1ec', 0.3), paint('#4a6b7c', 0.25), paint('#15100e', 0.2), paint('#eef1f2', 0.8)]
  const brown = paint('#6b4d38', 0.9)
  for (const thin of [mask, cap, band]) {
    thin.side = THREE.DoubleSide
  }
  const head = joint(0, 0, 0, solid(patch((u, v) => face((u - 0.5) * 2 * Math.PI, (v - 0.5) * Math.PI), 96, 72), flesh))

  // Eyes: open between two lids, looking a little down at the work.
  for (const side of [-1, 1]) {
    const eye = joint(side * 0.031, 0.0095, 0.0712, solid(new THREE.SphereGeometry(0.0118, 24, 16), white))
    const look = joint(0, 0, 0, solid(new THREE.SphereGeometry(0.0062, 20, 12), iris, 0, 0, 0.0068), solid(new THREE.SphereGeometry(0.0031, 16, 10), dark, 0, 0, 0.0103))
    look.rotation.x = 0.12
    look.rotation.y = -side * 0.05
    const lid = (from: number, long: number, lean: number) => {
      const object = solid(new THREE.SphereGeometry(0.0128, 24, 10, 0, 2 * Math.PI, from, long), flesh)
      object.rotation.x = lean
      return object
    }
    const lash = solid(new THREE.TorusGeometry(0.0129, 0.0007, 6, 24, Math.PI), dark)
    lash.rotation.x = Math.PI / 2 - 0.3
    eye.add(look, lid(0, Math.PI / 2, -0.3), lid(Math.PI / 2, Math.PI / 2, 0.42), lash)
    eye.scale.set(1.28, 1, 1)
    head.add(eye)
    const brow = solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.016, 0.0315, 0.0918], [0.027, 0.0345, 0.0895], [0.038, 0.0342, 0.0835], [0.0465, 0.031, 0.0762]].map(([x, y, z]) => new THREE.Vector3(side * x!, y, z))), 16, 0.0019, 8), brown)
    head.add(brow)
    // Ears, half under the cap, with the mask's loops round them.
    const ear = solid(new THREE.SphereGeometry(0.017, 20, 14), flesh, side * 0.0745, -0.006, -0.006)
    ear.scale.set(0.42, 1.55, 1)
    ear.rotation.z = -side * 0.12
    head.add(ear)
    for (const y of [0.002, -0.052]) {
      const from = face(side * 1.02, y > -0.02 ? -0.04 : -0.62).multiplyScalar(1.045)
      head.add(solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, new THREE.Vector3(side * 0.077, y > -0.02 ? 0.008 : -0.032, 0.012), new THREE.Vector3(side * 0.0795, y > -0.02 ? 0.012 : -0.026, -0.018)]), 14, 0.0011, 6), loop))
    }
  }

  // The mask, from the nose's back under the chin, in pleats.
  head.add(solid(patch((u, v) => {
    const round = (u - 0.5) * 2 * 1.06
    const edge = Math.abs(u - 0.5) * 2
    const up = lerp(-1.02, 0.02 + 0.09 * Math.exp(-((round / 0.24) ** 2)) - 0.07 * edge ** 2, v)
    const pleat = 0.0016 * Math.sin(v * 2 * Math.PI * 4) * smoothstep(1 - edge, 0, 0.25)
    const out = 0.0035 + 0.007 * Math.sin(v * Math.PI) * (1 - edge ** 3) + pleat
    const point = face(round, up)
    // Stretched from the nose to the chin and the cheeks, not into their hollows.
    const nose = 0.012 * Math.exp(-((point.x / 0.02) ** 2)) * smoothstep(-point.y, 0.02, 0.05) * smoothstep(point.y, -0.105, -0.05)
    return point.addScaledVector(point.clone().normalize(), out).add(new THREE.Vector3(0, 0, nose))
  }, 48, 40), mask))

  // The cap: puffed over the hair, gathered in a band from the forehead round over the ears to the nape.
  const brim = (round: number) => lerp(-0.24, 0.5, smoothstep(Math.cos(round), -0.75, 0.9))
  const over = (round: number, up: number, out: number) => {
    const point = new THREE.Vector3(0.078 * Math.cos(up) * Math.sin(round), 0.115 * Math.sin(up), 0.096 * Math.cos(up) * Math.cos(round))
    return point.addScaledVector(point.clone().normalize(), out)
  }
  head.add(solid(patch((u, v) => {
    const round = (u - 0.5) * 2 * Math.PI
    const up = lerp(brim(round) + 0.05, Math.PI / 2, v)
    const puff = 0.018 * Math.sin(Math.min(1, v * 1.5 + 0.06) * Math.PI * 0.62) + (Math.cos(round) < 0 ? -0.012 * Math.cos(round) * Math.sin(v * Math.PI) : 0)
    return over(round, up, 0.004 + puff + 0.0016 * Math.sin(round * 26) * (1 - v) ** 2 + 0.002 * Math.sin(round * 7 + v * 8) * v * (1 - v) * 2)
  }, 128, 32), cap))
  head.add(solid(patch((u, v) => {
    const round = (u - 0.5) * 2 * Math.PI
    return over(round, brim(round) - 0.03 + 0.13 * v, 0.0045 + 0.0025 * Math.sin(v * Math.PI))
  }, 96, 6), band))
  return head
}

// Hands and feet ---------------------------------------------------------------------------------------------------------

/** A glove at the wrist, its fingers down and its palm towards the body's middle; ``side``: 1 left. */
function createHand (side: number, glove: THREE.Material): THREE.Group {
  const palm = solid(new THREE.SphereGeometry(0.042, 24, 16), glove, 0, -0.052, 0)
  palm.scale.set(0.38, 1.12, 0.98)
  const hand = joint(0, 0, 0, palm, solid(new THREE.CylinderGeometry(0.0285, 0.031, 0.055, 24), glove, 0, 0.004, 0))
  const finger = (x: number, y: number, z: number, radius: number, lengths: [number, number], bends: [number, number], spread: number) => {
    const tip = joint(0, -lengths[0], 0, solid(new THREE.CapsuleGeometry(radius * 0.92, lengths[1], 6, 14), glove, 0, -lengths[1] / 2, 0))
    tip.rotation.z = -side * bends[1]
    const root = joint(x, y, z, solid(new THREE.CapsuleGeometry(radius, lengths[0], 6, 14), glove, 0, -lengths[0] / 2, 0), tip)
    root.rotation.set(spread, 0, -side * bends[0], 'XZY')
    hand.add(root)
  }
  for (const [i, long] of [0.038, 0.043, 0.04, 0.031].entries()) {
    finger(0, -0.086 + (i === 3 ? 0.006 : 0), 0.0285 - i * 0.0185, 0.0088, [long, long * 0.85], [0.16, 0.24], -0.06 + 0.045 * i)
  }
  finger(-side * 0.006, -0.03, 0.034, 0.0098, [0.036, 0.028], [0.25, 0.2], -0.75)
  return hand
}
/** A white shoe under the ankle, its toes ahead. */
function createShoe (side: number): THREE.Group {
  const shape = (grow: number, low: number, high: (z: number) => number) => {
    const geometry = new THREE.SphereGeometry(1, 40, 24)
    const position = geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
      const along = z * 0.139 + 0.052 // heel to toe
      const wide = (0.043 + 0.006 * smoothstep(along, 0, 0.12) - 0.004 * smoothstep(-along, 0, 0.09)) * (Math.abs(x) > 0 ? Math.abs(x) ** -0.25 : 1)
      position.setXYZ(i, x * wide * grow + side * 0.004 * smoothstep(along, 0.02, 0.19), y > 0 ? low + (high(along) - low) * y ** 0.8 : low * (1 + 0), along + (grow - 1) * z * 0.12)
    }
    geometry.computeVertexNormals()
    return geometry
  }
  const upper = shape(1, -ANKLE + 0.016, z => -ANKLE + lerp(0.112, 0.056, smoothstep(z, 0.02, 0.15)))
  const sole = shape(1.05, -ANKLE, () => -ANKLE + 0.022)
  return joint(0, 0, 0, solid(upper, paint('#f7f8f8', 0.55)), solid(sole, paint('#d5dadd', 0.7)))
}

// The person -------------------------------------------------------------------------------------------------------------

/** Turns a limb of two bones, both down along -y while straight, so that its end comes to ``to``; the joint between them goes towards ``pole``. */
function bend (root: THREE.Object3D, middle: THREE.Object3D, [first, second]: [number, number], to: THREE.Vector3, pole: THREE.Vector3) {
  const along = to.clone().sub(root.position)
  const long = clamp(along.length(), Math.abs(first - second) + 0.001, first + second - 0.0005)
  along.normalize()
  const aside = pole.clone().addScaledVector(along, -pole.dot(along)).normalize()
  const angle = Math.acos((first ** 2 + long ** 2 - second ** 2) / (2 * first * long))
  const upper = along.clone().multiplyScalar(Math.cos(angle)).addScaledVector(aside, Math.sin(angle))
  const lower = along.clone().multiplyScalar(long).addScaledVector(upper, -first).normalize()
  const hinge = new THREE.Vector3().crossVectors(upper, lower).normalize()
  const turnTo = (down: THREE.Vector3) => {
    const y = down.clone().negate()
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hinge, y, new THREE.Vector3().crossVectors(hinge, y)))
  }
  root.quaternion.copy(turnTo(upper))
  middle.quaternion.copy(root.quaternion).invert().multiply(turnTo(lower))
}

/** The steps: one foot's place against the hips after ``walked`` m, m ahead and up, and how its toes point down. */
const STRIDE = 0.96
function step (walked: number, pace: number): { z: number, y: number, tilt: number } {
  const phase = ((walked / STRIDE) % 1 + 1) % 1
  const reach = 0.3 * STRIDE
  const part = phase < 0.6 ? phase / 0.6 : (phase - 0.6) / 0.4
  const z = phase < 0.6 ? lerp(reach, -reach, part) : lerp(-reach, reach, smoothstep(part, 0, 1))
  const heel = phase < 0.6 ? 0.075 * smoothstep(part, 0.6, 1) : 0.075 * (1 - part) + 0.05 * Math.sin(part * Math.PI)
  const tilt = phase < 0.6 ? 0.55 * smoothstep(part, 0.6, 1) - 0.28 * (1 - smoothstep(part, 0, 0.18)) : lerp(0.55, -0.28, smoothstep(part, 0, 0.8))
  return { z: z * pace, y: heel * pace, tilt: tilt * pace }
}

export function createOperator (): HelperObject {
  const [cloth, trousers] = [paint('#6cbfd8', 0.9), paint('#63b5cf', 0.9)]
  const [trim, glove] = [paint('#4c9fb9', 0.9), paint('#dfeaf0', 0.45)]

  // Bones, each at its joint, and the skin that follows them.
  const bones = Array.from({ length: 10 }, () => new THREE.Bone())
  const [hips, chest] = [bones[HIPS]!, bones[CHEST]!]
  hips.position.set(0, HIP.y, 0)
  chest.position.set(0, 1.06 - HIP.y, 0)
  hips.add(chest)
  const limbs = [1, -1].map(side => {
    const [thigh, shin, upper, fore] = (['thigh', 'shin', 'upper', 'fore'] as const).map(name => bones[boneOf(name, side)]!) as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone]
    thigh.position.set(side * HIP.x, 0, 0)
    shin.position.set(0, -THIGH, 0)
    upper.position.set(side * SHOULDER.x, SHOULDER.y - 1.06, 0)
    fore.position.set(0, -UPPER, 0)
    hips.add(thigh)
    thigh.add(shin)
    chest.add(upper)
    upper.add(fore)
    const [foot, hand] = [createShoe(side), createHand(side, glove)]
    foot.position.set(0, -SHIN, 0)
    hand.position.set(0, -FORE, 0)
    shin.add(foot)
    fore.add(hand)
    return { side, thigh, shin, upper, fore, foot, hand }
  })
  const object = joint(0, FLOOR, 0, hips)
  object.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  const dress = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const worn = new THREE.SkinnedMesh(geometry, material)
    worn.castShadow = true
    worn.receiveShadow = true
    worn.frustumCulled = false
    object.add(worn)
    worn.updateMatrixWorld(true)
    worn.bind(skeleton, worn.matrixWorld)
  }
  cloth.side = THREE.DoubleSide
  dress(mergeGeometries([createTop(), createSleeve(1), createSleeve(-1)]), cloth)
  dress(mergeGeometries([createSeat(), createLeg(1), createLeg(-1)]), trousers)

  // Neck, head, and what is sewn on: the front's press studs, the pocket with a pen and a badge.
  const onChest = (y: number) => y - 1.06
  const head = createHead()
  head.position.set(0, onChest(1.636), 0.012)
  const front = (x: number, y: number) => 0.004 + 0.1215 * (1 - Math.abs(x / 0.178) ** 2.4) ** (1 / 2.4) - (y - 1.27) ** 2 * 0.4
  const pocket = solid(new THREE.BoxGeometry(0.078, 0.082, 0.003), trim, 0.082, onChest(1.262), front(0.082, 1.262) + 0.0015)
  const badge = joint(-0.085, onChest(1.29), front(0.085, 1.29) + 0.005, solid(new THREE.BoxGeometry(0.052, 0.075, 0.002), paint('#ffffff', 0.4)), solid(new THREE.BoxGeometry(0.052, 0.016, 0.0022), paint('#1f827c', 0.5), 0, 0.03, 0.0002), solid(new THREE.BoxGeometry(0.02, 0.024, 0.0022), paint('#9fb3bd', 0.6), -0.012, 0.004, 0.0002))
  pocket.rotation.y = 0.32
  badge.rotation.y = -0.32
  const pen = solid(new THREE.CylinderGeometry(0.0035, 0.0035, 0.05, 10), paint('#2a5fa5', 0.4), 0.1, onChest(1.307), front(0.1, 1.3) - 0.001)
  const neck = solid(new THREE.CylinderGeometry(0.05, 0.054, 0.11, 32), paint('#d9a583', 0.62), 0, onChest(1.535), -0.002)
  const collar = solid(new THREE.TorusGeometry(0.0605, 0.0055, 10, 40), trim, 0, onChest(1.518), -0.004)
  collar.rotation.x = Math.PI / 2 + 0.06
  chest.add(head, neck, collar, pocket, badge, pen)

  const supplies = createSupplies()
  object.add(supplies.object)

  const [point, inside] = [new THREE.Vector3(), new THREE.Matrix4()]
  const be = ({ x, z, turn, walked, pace, act, carries }: Stance) => {
    object.position.set(x, FLOOR, z)
    object.rotation.y = turn
    // Up over the module, tipped, and down again.
    const up = act <= 1 ? smoothstep(act, 0, 1) : 1 - smoothstep(act, 2, 3)
    const tip = smoothstep(act, 1.14, 1.4) * (1 - smoothstep(act, 1.62, 1.84))
    const phase = walked / STRIDE * 2 * Math.PI
    const bob = -0.016 * pace * Math.cos(2 * phase) // lowest with both feet down

    hips.position.set(0.012 * pace * Math.sin(phase + 0.9), HIP.y - 0.027 * pace + bob - 0.004, 0)
    hips.rotation.set(0, 0.09 * pace * Math.cos(phase), 0)
    chest.rotation.set(0.03 * pace + 0.1 * up + 0.05 * tip, -0.13 * pace * Math.cos(phase), 0)
    head.rotation.set(0.12 + 0.02 * pace - 0.1 * up + 0.12 * tip, 0.05 * pace * Math.cos(phase), 0)
    for (const { side, thigh, shin, foot } of limbs) {
      const { z: ahead, y: high, tilt } = step(walked + (side > 0 ? 0 : STRIDE / 2), pace)
      const stands = act > 0 && act < 3 ? (side > 0 ? 0.05 : -0.03) * up : 0
      point.set(side * (HIP.x - 0.012), ANKLE + high, ahead + stands)
      hips.updateMatrix()
      point.applyMatrix4(inside.copy(hips.matrix).invert())
      bend(thigh, shin, [THIGH, SHIN], point, new THREE.Vector3(side * 0.08, 0, 1))
      foot.quaternion.setFromEuler(new THREE.Euler(tilt, side * 0.1, 0)).premultiply(hips.quaternion.clone().multiply(thigh.quaternion).multiply(shin.quaternion).invert())
    }

    // The box, and the hands at its two ends.
    const box = supplies.object
    box.position.set(0.006 * pace * Math.sin(phase), lerp(1.03, 1.42, up) + 0.06 * tip + bob, lerp(0.255, 0.43, up) - 0.02 * tip)
    box.rotation.set(1.05 * tip, 0, 0)
    supplies.fill(carries)
    box.updateMatrix()
    hips.updateMatrixWorld(true)
    inside.copy(object.matrixWorld).invert().multiply(chest.matrixWorld).invert()
    for (const { side, upper, fore, hand } of limbs) {
      const end = point.set(side * (BOX.long / 2 + 0.017), 0.05, -0.005).applyMatrix4(box.matrix).clone()
      const fingers = new THREE.Vector3(0, -0.42, 0.9).applyQuaternion(box.quaternion).normalize()
      const wrist = end.addScaledVector(fingers, -PALM).applyMatrix4(inside)
      bend(upper, fore, [UPPER, FORE], wrist, new THREE.Vector3(side * 0.55, -1, -0.35))
      // The palm lies on the box, its fingers ahead.
      const down = fingers.clone().negate()
      const aside = new THREE.Vector3(1, 0, 0).applyQuaternion(box.quaternion)
      const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(aside, down, new THREE.Vector3().crossVectors(aside, down)))
      hand.quaternion.copy(chest.quaternion.clone().premultiply(hips.quaternion).multiply(upper.quaternion).multiply(fore.quaternion).invert().multiply(want))
    }
  }
  return { object, high: 0.93, be }
}
