import type { Pose } from '../Configurator/model'
import type { Frame } from './frames'
import { makeFrame, matrix } from './frames'

/** The lab's KUKA robots, each on a plate at a corner of the table underneath the planar table (the user,
 * 15 Dec 2026): KUKA1, the infeed (loading), in the bottom left corner; KUKA4, the outfeed (unloading), in
 * the bottom right corner. KUKA5 (172.20.100.16, a KR4 R600) may become a scrapping robot later. Drawn
 * from above as white KUKAs. ``ip``: its controller, where the C3 Bridge answers. ``base``: its base frame
 * (KUKA's $ROBROOT, X forward from the robot's foot) relative to the planar table's TableBase, mm and
 * degrees: the middle of its corner plate, X towards the table's middle (not measured yet). */
export type Corner = 'southwest' | 'southeast' | 'northwest' | 'northeast'
export interface Robot { id: string, name: string, role: string, corner: Corner, model: string, ip: string, base: Pose }

export const LAB_ROBOTS: Robot[] = [
  { id: 'kuka1', name: 'KUKA1', role: 'Infeed', corner: 'southwest', model: 'KUKA KR3 R540', ip: '172.20.100.15', base: { x: -125, y: -125, yaw: 45 } },
  { id: 'kuka4', name: 'KUKA4', role: 'Outfeed', corner: 'southeast', model: 'KUKA KR3 R540', ip: '172.20.100.14', base: { x: 845, y: -125, yaw: 135 } },
]

export const CORNER_NAMES: Record<Corner, string> = { southwest: 'bottom left', southeast: 'bottom right', northwest: 'top left', northeast: 'top right' }

/** A robot's base frame in the table's frame, drawn with the modules' frames (``KUKA1_base``). */
export function robotFrame (robot: Robot): Frame {
  const { x, y, yaw } = robot.base
  return makeFrame(robot.id, robot.name, `${robot.name}_base`, 'RobotBase', matrix(x, y, 0, 0, 0, yaw), 'root')
}
