import type { Corner, Pose } from '../Configurator/model'
import type { Frame } from './frames'
import { inModule } from '../Configurator/model'
import { makeFrame, matrix } from './frames'

/** The lab's KUKA robots, each on a plate at a corner of the table underneath the planar table (the user,
 * 15 Dec 2026): KUKA1, the infeed (loading), in the bottom left corner; KUKA4, the outfeed (unloading), in
 * the bottom right corner; KUKA5, which rejects the vials that did not pass, in the top right corner, between N3 and E4
 * (the user, 23 Dec 2026). Drawn
 * from above as white KUKAs. ``ip``: its controller, where the C3 Bridge answers. ``base``: its base frame
 * (KUKA's $ROBROOT) relative to the planar table's TableBase, mm, with the table's axes as every frame of
 * the line has (15 Dec 2026): the middle of its corner plate (not measured yet), turned 90° (KUKA5's -90°): the plates stand square to the
 * table's slots, X towards the table (the user, 15 Dec 2026), and the plate is drawn so. ``arm``: which way its arm points in the drawing, degrees in the table's frame (towards its point on the
 * table; later its base's turn plus axis 1 as the C3 Bridge reads it). ``module``: the module it is (modpy's robot modules, 15 Dec 2026), built around
 * the robot, whose base is ``inModule`` (mm) in the module's frame: the module's place, once registered, overrides
 * ``base`` (``robotBase``). ``stands``: what stands on the places beside it: the holders for nests, two at each of the loading and unloading robots,
 * and the box for rejected vials (the user, 28 Dec 2026). */
export interface Robot { id: string, name: string, role: string, corner: Corner, model: string, ip: string, base: Pose, inModule?: [number, number], arm: number, module?: string, stands?: Stand[] }
/** A nest in its holder, or the box for rejects, on a ``place`` of the table (``W1``, ``N3``). */
export interface Stand { place: string, kind: 'nest' | 'box' }

export const LAB_ROBOTS: Robot[] = [
  { id: 'kuka1', name: 'KUKA1', role: 'Infeed', corner: 'southwest', model: 'KUKA KR3 R540', ip: '172.20.100.15', base: { x: -125, y: -125, yaw: 90 }, inModule: [115, 125], arm: 45, module: 'Loading', stands: [{ place: 'S1', kind: 'nest' }, { place: 'W1', kind: 'nest' }] },
  { id: 'kuka4', name: 'KUKA4', role: 'Outfeed', corner: 'southeast', model: 'KUKA KR3 R540', ip: '172.20.100.14', base: { x: 845, y: -125, yaw: 90 }, inModule: [115, 115], arm: 135, module: 'Unloading', stands: [{ place: 'S3', kind: 'nest' }, { place: 'E1', kind: 'nest' }] },
  { id: 'kuka5', name: 'KUKA5', role: 'Reject', corner: 'northeast', model: 'KUKA KR4 R600', ip: '172.20.100.16', base: { x: 845, y: 1085, yaw: -90 }, inModule: [115, 125], arm: -135, module: 'Rejecting', stands: [{ place: 'N3', kind: 'box' }] },
]

/** A robot as the AASs describe it (since 17 Dec 2026): a Robot component (``…/Resource/Component/Robot``) of a
 * module, its HierarchicalStructures' part, at its RobotBase frame in the table's. */
export interface AasRobot { name: string, base: Pose, module: { id: string, name: string, points?: [number, number][], state?: string, color?: string } }

/** The robots to draw from those the AASs describe: each with what the lab knows of it by name (``known``: its model,
 * controller and role), its corner from where it stands on the table (``width`` by ``height`` mm) and its arm towards
 * its module's point. It stands for its module (``id``, ``module``), as a robot module is drawn as its robot. */
export function describedRobots (described: AasRobot[], width: number, height: number, known: Robot[] = LAB_ROBOTS): (Robot & { state?: string, color?: string })[] {
  return described.map(robot => {
    const lab = known.find(item => item.name === robot.name)
    const corner = `${robot.base.y < height / 2 ? 'south' : 'north'}${robot.base.x < width / 2 ? 'west' : 'east'}` as Corner
    const point = robot.module.points?.[0]
    const arm = point ? Math.round(Math.atan2(point[1] - robot.base.y, point[0] - robot.base.x) * 180 / Math.PI) : (lab?.arm ?? 0)
    return { id: robot.module.id, name: robot.name, role: lab?.role ?? robot.module.name, corner, model: lab?.model ?? 'Robot', ip: lab?.ip ?? '',
      base: robot.base, arm, module: robot.module.name, state: robot.module.state, color: robot.module.color, stands: lab?.stands }
  })
}

/** The module a robot stands for, by its name: ``Loading`` is the module named so, or ``LoadingModule`` (the lab's
 * modules' names, since 21 Dec 2026). */
export function robotModule<T extends { name: string }> (robot: Pick<Robot, 'module'>, modules: T[]): T | undefined {
  return robot.module ? modules.find(item => item.name === robot.module || item.name === `${robot.module}Module`) : undefined
}

/** Where a robot stands when its module's base is at ``module``: turned as the module, at its place in it. A server
 * whose modules were registered before 24 Dec 2026 has the robot's own base as its module's, not the corner of the
 * module's square: a module that stands where the robot does is the robot's base already. */
export function robotBase (robot: Pick<Robot, 'inModule' | 'base'>, module: Pose): Pose {
  if (Math.hypot(module.x - robot.base.x, module.y - robot.base.y) < 60) {
    return module
  }
  const [u, v] = robot.inModule ?? [0, 0]
  return { ...inModule(module, u, v), yaw: module.yaw }
}

export const CORNER_NAMES: Record<Corner, string> = { southwest: 'bottom left', southeast: 'bottom right', northwest: 'top left', northeast: 'top right' }

/** A robot's base frame in the table's frame, drawn with the modules' frames (``KUKA1_base``). */
export function robotFrame (robot: Robot): Frame {
  const { x, y, yaw } = robot.base
  return makeFrame(robot.id, robot.name, `${robot.name}_base`, 'RobotBase', matrix(x, y, 0, 0, 0, yaw), 'root')
}
