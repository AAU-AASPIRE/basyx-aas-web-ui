import type { BoardModule, BoardRobot } from './components/TableBoard.vue'
import type { Placement } from './frames'
import type { TableLayout } from './live'
import type { AasRobot, Robot } from './robots'
import type { Ref } from 'vue'
import { asset, children, entry, inStorage, kind, label, TABLE_AAS } from '../Configurator/model'
import { moduleBases, moduleKind, placeFrames, POINT_MEANINGS } from './frames'
import { machineState } from './gateway'
import { stateColor } from './health'
import { layoutGeometry } from './live'
import { describedRobots, LAB_ROBOTS, robotBase, robotFrame, robotModule } from './robots'
import { useGateway } from './useGateway'
import { useHealth } from './useHealth'
import { labGeometry, useLine } from './useLine'

export const shortName = (name: string) => name.replace(/(Module)?(AAS)?$/, '')

/** The table with what stands round it, as the board draws it: the flyways (``layout``: as the table's own controller has
 * them), the modules where they are plugged in with their state, the robots and the coordinate frames. */
export function useBoard (layout: Ref<TableLayout | undefined>) {
  const { models, line, members, table, geometry } = useLine()
  const { list } = useHealth()
  const { view } = useGateway()

  /** The table's flyways: as its PMC has them (the planar controller publishes the layout), else as
   * its AAS has them, else the lab's table. */
  const shape = computed(() => {
    if (layout.value) {
      return { geometry: layoutGeometry(layout.value), source: 'controller' }
    }
    if (table.value && geometry.value) {
      return { geometry: geometry.value, source: 'aas' }
    }
    return { geometry: labGeometry(), source: 'lab' }
  })

  /** Where the modules' services say they are plugged in (their switch port's place on the table). */
  const ports = computed(() => new Map(list.value.flatMap(reading => reading.position?.pose ? [[reading.service.id, reading.position] as const] : [])))

  /** Every coordinate placed in the table's frame (frames.ts): a module's base where its port is, or
   * where its AAS has it; its points follow it. */
  const frames = computed(() => {
    const placements: Record<string, Placement> = Object.fromEntries([...ports.value].map(([id, position]) => [id, { pose: position.pose, relativeTo: position.relative_to }]))
    return placeFrames(models.value, { table: table.value, rootAas: [TABLE_AAS.id, TABLE_AAS.idShort, TABLE_AAS.asset], placements })
  })

  /** The modules on the table: those plugged into a port, those placed where their robot stands, and
   * those the AAS places that are on the line; each with its state from its module service. A robot
   * module (modpy's: Loading, Unloading) is drawn and listed once, as its robot (17 Dec 2026: no longer also with the modules). */

  const board = computed(() => {
    const byId = new Map(list.value.map(reading => [reading.service.id, reading]))
    const known = new Map((view.value?.machines ?? []).flatMap(machine => machine.id ? [[machine.id, machine] as const] : []))
    // A module whose service stopped answering is offline, not in the state it last reported; it is asked again every 3 s. One
    // without that service (a simulated one) is in the state the behaviour tree has of it, while it answers.
    const state = (id: string) => {
      const reading = byId.get(id)
      if (reading?.health && !reading.error) {
        return reading.health.module?.state
      }
      const machine = known.get(id)
      return machine ? (machine.connected === false ? 'offline' : machineState(machine)) : (reading?.error ? 'offline' : undefined)
    }
    const bases = moduleBases(frames.value)
    const modules: (BoardModule & { from: string })[] = models.value.flatMap(model => {
      const id = model.shell.id
      const port = ports.value.get(id)
      const base = bases.get(id)
      if (kind(model) !== 'Module' || (!port && (!base || inStorage(model) || (line.value && !members.value.has(asset(model)) && !members.value.has(id))))) {
        return []
      }
      const pose = base ?? port!.pose
      const from = port?.robot ? `where ${port.robot} stands` : (port ? `${(port.port ?? 'port ?').replace(/^port\s*/i, 'port ')}${port.side ? `, ${port.side}` : ''}` : 'its AAS')
      const name = shortName(label(model.shell))
      const now = state(id)
      const at: [number, number][] = frames.value.filter(frame => frame.aas === id && POINT_MEANINGS.includes(frame.meaning)).map(frame => [frame.x, frame.y])
      return [{ id, name, kind: moduleKind(name), pose, points: at, from, state: now, color: now === 'offline' ? 'error' : stateColor(now) }]
    })
    // The robots the AASs describe (a Robot component of a module on the line, at its RobotBase frame); without any,
    // the lab's own list, each standing for its module by name.
    const described: AasRobot[] = modules.flatMap(item => {
      const model = models.value.find(candidate => candidate.shell.id === item.id)
      const parts = new Set(children(model && entry(model)).map(node => node.globalAssetId))
      return models.value.filter(candidate => String(candidate.shell.assetInformation?.assetType ?? '').endsWith('/Resource/Component/Robot') && (parts.has(asset(candidate)) || parts.has(candidate.shell.id))).flatMap(robot => {
        const frame = frames.value.find(found => found.aas === robot.shell.id && found.meaning === 'RobotBase')
        return frame ? [{ name: shortName(label(robot.shell)), base: { x: frame.x, y: frame.y, yaw: frame.heading }, module: item }] : []
      })
    })
    const robots: (BoardRobot & Robot)[] = described.length > 0
      ? describedRobots(described, shape.value.geometry.width, shape.value.geometry.height)
      : LAB_ROBOTS.map(robot => {
          const item = robotModule(robot, modules)
          return item ? { ...robot, id: item.id, base: robotBase(robot, item.pose), module: item.name, state: item.state, color: item.color } : { ...robot, module: undefined }
        })
    const isRobot = new Set(robots.filter(robot => robot.module).map(robot => robot.id))
    const shown = new Set(modules.map(item => item.id))
    // A robot module is drawn once, as its robot, with the robot's base (KUKA1_base); its point as any module's.
    const drawn = frames.value.filter(frame => frame.meaning === 'TableBase'
      ? frame.source === 'root'
      : shown.has(frame.aas) && ((frame.meaning === 'ModuleBase' && !isRobot.has(frame.aas)) || POINT_MEANINGS.includes(frame.meaning)))
    const others = modules.filter(item => !isRobot.has(item.id))
    return { modules: others, listed: others, robots, frames: [...drawn, ...robots.map(robot => robotFrame(robot))] }
  })

  return { shape, frames, board }
}
