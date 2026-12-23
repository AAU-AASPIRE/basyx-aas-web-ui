import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { dockOf, labLine, moduleNames } from '../../src/pages/modules/Production/simulation/engine/config'
import { checkRequest, lineFromAas, placeAt } from '../../src/pages/modules/Production/simulation/fromAas'
import { robotAngles, robotFrames } from '../../src/pages/modules/Production/simulation/scene'
import { parseRuns } from '../../src/pages/modules/Production/simulation/useAgentsCheck'

const pose = (x: number, y: number, yaw: number) => ({ x, y, z: 0, roll: 0, pitch: 0, yaw })
/** The lab's modules as their AASs have them (ModuleBase, a corner of the plate), and a robot. */
const modules = [
  { name: 'CappingModuleAAS', pose: pose(0, 1200, -90) },
  { name: 'FillingModuleAAS', pose: pose(240, 1200, -90) },
  { name: 'InspectionModuleAAS', pose: pose(960, 480, 180) },
  { name: 'Stoppering2ModuleAAS', pose: pose(960, 720, 180) },
  { name: 'StopperingModuleAAS', pose: pose(-240, 240, 0) },
  { name: 'LoadingModuleAAS', pose: pose(-125, -125, 90) },
]
const geometry = { columns: 3, rows: 4 }

describe('the line from the AASs', () => {
  it('finds the place a module stands at', () => {
    expect(modules.map(module => placeAt(module.pose))).toEqual(['N1', 'N2', 'E2', 'E3', 'W2', undefined])
    expect(placeAt(pose(0, 0, 0))).toBeUndefined()
  })

  it('is the lab\'s when the AASs have the lab\'s line', () => {
    const found = lineFromAas({ geometry, modules, shuttles: 4 })
    expect(found).toMatchObject({ config: { shuttles: 4 }, left: [] })
    const places = (line: { modules: { kind: string, place: string }[] }) => line.modules.map(({ kind, place }) => `${kind} ${place}`).toSorted()
    expect(places((found as { config: ReturnType<typeof labLine> }).config)).toEqual(places(labLine()))
  })

  it('names the modules it cannot place, and says why there is no line', () => {
    expect(lineFromAas({ geometry, modules: [...modules, { name: 'Filling2ModuleAAS', pose: pose(240, 1200, -90) }], shuttles: 3 })).toMatchObject({ left: ['Filling2ModuleAAS'] })
    expect(lineFromAas({ modules, shuttles: 3 })).toHaveProperty('problem')
    expect(lineFromAas({ geometry: { columns: 4, rows: 4 }, modules, shuttles: 3 })).toHaveProperty('problem')
    expect(lineFromAas({ geometry, modules: [], shuttles: 3 })).toHaveProperty('problem')
  })
})

describe('the check on the agents', () => {
  it('asks for the line with its docks and times', () => {
    const line = labLine()
    const names = moduleNames(line.modules)
    const request = checkRequest(line, names, line.modules.map(() => ({ mean: 5, spread: 0.5 })))
    expect(request.modules).toHaveLength(5)
    expect(request.modules[0]).toEqual({ id: names[0], kind: line.modules[0]!.kind, dock: dockOf(line.modules[0]!.kind, line.modules[0]!.place), seconds: 5, spread: 0.5 })
    expect(request).toMatchObject({ shuttles: 3, vials: 12, runs: 3 })
  })

  it('reads the runs whose lines have come whole', () => {
    expect(parseRuns('{"ok":true,"seed":1,"span":277.4}\n{"ok":false,"se')).toEqual([{ ok: true, seed: 1, span: 277.4 }])
    expect(parseRuns('')).toEqual([])
  })
})

describe('the robots', () => {
  it('reach what they are sent to, with the gripper straight down', () => {
    for (const [x, y, z] of [[0.3, 0, 0.1], [0.25, 0.2, 0.15], [0.2, -0.25, 0.2]] as const) {
      const flange = robotFrames(robotAngles(x, y, z)).at(-1)!
      const at = new Vector3().setFromMatrixPosition(flange)
      const out = new Vector3().setFromMatrixColumn(flange, 2)
      expect(at.x).toBeCloseTo(x, 3)
      expect(at.y).toBeCloseTo(y, 3)
      expect(out.z).toBeCloseTo(-1, 3)
      expect(at.z).toBeGreaterThan(z)
    }
  })
})
