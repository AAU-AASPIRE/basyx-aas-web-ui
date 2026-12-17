import type { Pose } from '../Configurator/model'
import type { Frame } from './frames'
import { makeFrame, matrix } from './frames'

/** The lab's KUKA robots, each on a plate at a corner of the table underneath the planar table (the user,
 * 15 Dec 2026): KUKA1, the infeed (loading), in the bottom left corner; KUKA4, the outfeed (unloading), in
 * the bottom right corner. KUKA5 (172.20.100.16, a KR4 R600) may become a scrapping robot later. Drawn
 * from above as white KUKAs. ``ip``: its controller, where the C3 Bridge answers. ``base``: its base frame
 * (KUKA's $ROBROOT) relative to the planar table's TableBase, mm, with the table's axes as every frame of
 * the line has (15 Dec 2026): the middle of its corner plate (not measured yet), turned 90°: both plates stand square to the
 * table's slots, X towards the table (the user, 15 Dec 2026), and the plate is drawn so. ``arm``: which way its arm points in the drawing, degrees in the table's frame (towards its point on the
 * table; later its base's turn plus axis 1 as the C3 Bridge reads it). ``module``: the module it is (modpy's robot modules, 15 Dec 2026), whose base is the robot's
 * base (deploy's places.yaml, ``fixed``); the module's place, once registered, overrides ``base``. */
export type Corner = 'southwest' | 'southeast' | 'northwest' | 'northeast'
export interface Robot { id: string, name: string, role: string, corner: Corner, model: string, ip: string, base: Pose, arm: number, module?: string }

export const LAB_ROBOTS: Robot[] = [
  { id: 'kuka1', name: 'KUKA1', role: 'Infeed', corner: 'southwest', model: 'KUKA KR3 R540', ip: '172.20.100.15', base: { x: -125, y: -125, yaw: 90 }, arm: 45, module: 'Loading' },
  { id: 'kuka4', name: 'KUKA4', role: 'Outfeed', corner: 'southeast', model: 'KUKA KR3 R540', ip: '172.20.100.14', base: { x: 845, y: -125, yaw: 90 }, arm: 135, module: 'Unloading' },
]

/** The module a robot stands for, by its name: ``Loading`` is the module named so, or ``LoadingStation`` (aas-model's
 * stations' names). */
export function robotModule<T extends { name: string }> (robot: Pick<Robot, 'module'>, modules: T[]): T | undefined {
  return robot.module ? modules.find(item => item.name === robot.module || item.name === `${robot.module}Station`) : undefined
}

export const CORNER_NAMES: Record<Corner, string> = { southwest: 'bottom left', southeast: 'bottom right', northwest: 'top left', northeast: 'top right' }

/** A robot's base frame in the table's frame, drawn with the modules' frames (``KUKA1_base``). */
export function robotFrame (robot: Robot): Frame {
  const { x, y, yaw } = robot.base
  return makeFrame(robot.id, robot.name, `${robot.name}_base`, 'RobotBase', matrix(x, y, 0, 0, 0, yaw), 'root')
}
