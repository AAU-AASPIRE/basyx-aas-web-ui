import type { HelperObject, Stance } from './helpers'
import * as THREE from 'three'
import { FLOOR } from './helpers'
import { cadOf } from './scene'
import { BOX, createSupplies, joint, paint, solid } from './supplies'

/** The mobile robot: a UR5e on a driverless vehicle, as Enabled Robotics' ER-ABILITY. It drives along +z and has its table's side, where
 * the arm stands, on its right. From the CAD when that is there (``ur5e.glb``, ``er-ability.glb``), else plain shapes of the same size. */

/** The UR5e, m: the shoulder's height, its two arms, how far beside it the wrist is, the wrist's two lengths. */
const UR = { shoulder: 0.1625, upper: 0.425, fore: 0.3922, beside: 0.1333, wrist: 0.0997, flange: 0.0996 }
/** The arm's foot on the vehicle, the deck's height, and from the flange to between the fingertips. */
const FOOT = new THREE.Vector3(-0.15, 0.8928, -0.3075)
const DECK = 0.7634
const TOOL = 0.214
/** The gripper's bars: where they turn, and how long they are. */
const BAR = { x: 0.024, z: 0.14, long: 0.058 }

/** Where the tool is to be: between the fingertips (m, of the arm's foot), how far it leans out from looking down, and how the fingers open:
 * ``along``: 0 across the arm, 1 along the vehicle. */
interface Aim { at: [x: number, y: number, z: number], lean: number, along: number }

/** The six joints' angles for that; the elbow is up. Out of reach, the arm points there. */
export function armAngles ({ at: [x, y, z], lean, along }: Aim): number[] {
  const far = Math.hypot(x, z)
  const radial = Math.sqrt(Math.max(0.0001, far * far - UR.beside * UR.beside))
  const turn = Math.atan2(-z, x) + Math.atan2(UR.beside, radial)
  const down = TOOL + UR.flange
  const [sin, cos] = [Math.sin(lean), Math.cos(lean)]
  const [u, v] = [radial - sin * down - cos * UR.wrist, y + cos * down - sin * UR.wrist - UR.shoulder]
  const long = THREE.MathUtils.clamp(Math.hypot(u, v), UR.upper - UR.fore + 0.001, UR.upper + UR.fore - 0.001)
  const upper = Math.atan2(u, v) - Math.acos((UR.upper ** 2 + long ** 2 - UR.fore ** 2) / (2 * UR.upper * long))
  const reach = long / Math.max(0.001, Math.hypot(u, v))
  const fore = Math.atan2(u * reach - UR.upper * Math.sin(upper), v * reach - UR.upper * Math.cos(upper))
  return [turn, -upper, upper - fore, lean - Math.PI / 2 + fore, Math.PI / 2, turn * along]
}

const GRASP: Aim = { at: [0.17, DECK + BOX.handle - FOOT.y, 0.44], lean: 0, along: 1 }
const HOVER: Aim = { ...GRASP, at: [0.17, GRASP.at[1] + 0.2, 0.44] }
const LIFTED: Aim = { at: [0.12, 0.55, 0.32], lean: 0.12, along: 1 }
const OVER: Aim = { at: [-0.41, 0.62, 0], lean: 0.3, along: 0 }
const POURS: Aim = { at: [-0.4, 0.69, 0], lean: 1.35, along: 0 }
/** The arm's places by ``act``: at 1 it is at the module, at 2 it leaves. */
const PLAN: [act: number, aim: Aim, grips: number][] = [
  [0, HOVER, 0], [0.45, GRASP, 0], [0.6, GRASP, 1], [1, LIFTED, 1], [1.28, OVER, 1], [1.42, POURS, 1], [1.6, POURS, 1], [1.72, OVER, 1], [2, LIFTED, 1], [2.45, GRASP, 1], [2.6, GRASP, 0], [3, HOVER, 0],
]
const ANGLES = PLAN.map(([, aim]) => armAngles(aim))
const ease = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1)

/** The arm's angles and its grip at a moment of the work. */
export function armAt (act: number): { angles: number[], grips: number, holds: boolean } {
  const next = Math.max(1, PLAN.findIndex(([at]) => at >= act))
  const [[from,, gripped], [to,, grips]] = [PLAN[next - 1]!, PLAN[next]!]
  const part = ease((act - from) / (to - from))
  const angles = ANGLES[next]!.map((angle, i) => THREE.MathUtils.lerp(ANGLES[next - 1]![i]!, angle, part))
  return { angles, grips: THREE.MathUtils.lerp(gripped, grips, part), holds: gripped === 1 && act < 3 && act > 0.6 }
}

function plainArm (): Record<string, THREE.Object3D[]> {
  const [silver, blue] = [paint('#c3cbd1', 0.35, 0.3), paint('#6093ad', 0.5)]
  const across = (radius: number, long: number, x: number, y: number, z: number) => {
    const object = solid(new THREE.CylinderGeometry(radius, radius, long, 24), blue, x, y, z)
    object.rotation.x = Math.PI / 2
    return object
  }
  return {
    base: [solid(new THREE.CylinderGeometry(0.058, 0.075, 0.09, 32), silver, 0, 0.045, 0)],
    a1: [solid(new THREE.CylinderGeometry(0.058, 0.058, 0.14, 32), silver, 0, 0.16, 0)],
    a2: [across(0.058, 0.14, 0, 0, 0.12), solid(new THREE.CylinderGeometry(0.042, 0.042, 0.425, 32), silver, 0, 0.2125, 0.13), across(0.058, 0.14, 0, 0.425, 0.12)],
    a3: [solid(new THREE.CylinderGeometry(0.036, 0.036, 0.392, 32), silver, 0, 0.196, 0.01), across(0.046, 0.12, 0, 0.392, 0.01)],
    a4: [across(0.045, 0.1, 0, 0, 0.12)],
    a5: [solid(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 32), silver, 0, 0.09, 0)],
    a6: [across(0.037, 0.06, 0, 0, 0.07)],
  }
}
function plainVehicle (): THREE.Object3D[] {
  const [light, dark, glow] = [paint('#b9bbbe', 0.5), paint('#4b4d50', 0.6), paint('#35c8ea', 0.4)]
  return [
    solid(new THREE.BoxGeometry(0.58, 0.14, 0.89), light, 0, 0.285, 0), solid(new THREE.BoxGeometry(0.56, 0.03, 0.87), glow, 0, 0.2, 0), solid(new THREE.BoxGeometry(0.5, 0.13, 0.7), light, 0, 0.12, 0),
    solid(new THREE.BoxGeometry(0.5, 0.335, 0.815), light, 0, 0.525, 0), solid(new THREE.BoxGeometry(0.502, 0.071, 0.817), dark, 0, 0.727, 0), solid(new THREE.BoxGeometry(0.2, 0.13, 0.2), light, FOOT.x, 0.828, FOOT.z),
  ]
}

/** What Universal Robots asks to stand by a picture of the arm's own shape. */
export const NOTICE = '© 2023 Universal Robots A/S. Use hereof is subject to Universal Robots A/S’ Terms and Conditions for Use of Graphical Documentation.'

export function createMobileRobot (): HelperObject {
  const [platform, arm] = [cadOf('er-ability'), cadOf('ur5e')]
  const parts = (of: typeof platform, starts: string) => (of ?? []).filter(({ name }) => name.startsWith(`${starts}-`)).map(({ geometry, material }) => solid(geometry, material!))
  const plain = plainArm()
  const link = (name: string) => arm ? parts(arm, name) : plain[name]!

  // The joints' frames as they are while the arm stands straight up.
  const a6 = joint(0, UR.wrist, 0, ...link('a6'))
  const a5 = joint(0, 0, UR.beside, ...link('a5'), a6)
  const a4 = joint(0, UR.fore, 0, ...link('a4'), a5)
  const a3 = joint(0, UR.upper, 0, ...link('a3'), a4)
  const a2 = joint(0, UR.shoulder, 0, ...link('a2'), a3)
  const a1 = joint(0, 0, 0, ...link('a1'), a2)

  // The gripper: its bars turn, its tips stay upright.
  const gripper = joint(0, 0, UR.flange)
  const fingers = [-1, 1].map(side => {
    const tip = joint(0, 0, 0, ...(platform ? parts(platform, 'tip') : [solid(new THREE.BoxGeometry(0.014, 0.022, 0.04), paint('#232527'), 0, 0, 0.01)]))
    const bar = joint(side * BAR.x, 0, BAR.z, ...(platform ? parts(platform, 'bar') : [solid(new THREE.BoxGeometry(0.01, 0.02, BAR.long), paint('#c9cccf', 0.3, 0.8), 0, 0, BAR.long / 2)]))
    tip.scale.x = side
    gripper.add(bar, tip)
    return { side, bar, tip }
  })
  gripper.add(...(platform ? parts(platform, 'rg') : [solid(new THREE.BoxGeometry(0.07, 0.04, 0.14), paint('#c9cccf', 0.3, 0.8), 0, 0, 0.07)]))
  a6.add(gripper)
  const open = (width: number) => { // between the tips' middles, m
    for (const { side, bar, tip } of fingers) {
      const lean = Math.asin(THREE.MathUtils.clamp((width / 2 - BAR.x) / BAR.long, -0.6, 0.95))
      bar.rotation.y = side * lean
      tip.position.set(side * width / 2, 0, BAR.z + BAR.long * Math.cos(lean))
    }
  }

  const supplies = createSupplies()
  const body = joint(FOOT.x, FOOT.y, FOOT.z, ...link('base'), a1)
  const object = joint(0, FLOOR, 0, ...(platform ? parts(platform, 'body') : plainVehicle()), body, supplies.object)
  const pose = ([q1, q2, q3, q4, q5, q6]: number[]) => {
    a1.rotation.y = q1!
    a2.rotation.z = q2!
    a3.rotation.z = q3!
    a4.rotation.z = q4!
    a5.rotation.y = q5!
    a6.rotation.z = q6!
  }
  /** Where a thing on the tool is, of the vehicle. */
  const ofTool = () => {
    object.updateMatrixWorld(true)
    return object.matrixWorld.clone().invert().multiply(gripper.matrixWorld)
  }

  // The box on the deck, and as the gripper has it from there on.
  const stands = new THREE.Matrix4().makeTranslation(FOOT.x + GRASP.at[0], DECK, FOOT.z + GRASP.at[2])
  pose(armAngles(GRASP))
  const held = ofTool().invert().multiply(stands)
  const be = ({ x, z, turn, act, carries }: Stance) => {
    object.position.set(x, FLOOR, z)
    object.rotation.y = turn
    const { angles, grips, holds } = armAt(act)
    pose(angles)
    open(THREE.MathUtils.lerp(0.1, 0.031, grips))
    const at = holds ? ofTool().multiply(held) : stands
    at.decompose(supplies.object.position, supplies.object.quaternion, supplies.object.scale)
    supplies.fill(carries)
  }
  return { object, high: 0.72, be }
}
