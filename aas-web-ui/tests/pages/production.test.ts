import type { Machine, Stock } from '../../src/pages/modules/Production/gateway'
import type { Health } from '../../src/pages/modules/Production/health'
import { describe, expect, it } from 'vitest'
import { frameLabel, heading, inverse, matrix, moduleBases, moduleKind, multiply, placeFrames } from '../../src/pages/modules/Production/frames'
import { batchLabel, followed, HELP, inspectionMachine, lastReason, machineChips, machinesSummary, machineState, moduleOrder, notFollowed, notReady, orderHeaders, orderLabel, shuttleRows, startLabel, stockCall, stockLabel, stockRows, tableMachine } from '../../src/pages/modules/Production/gateway'
import { duration, endpointHost, hostOf, moduleServices, stateColor, verdict } from '../../src/pages/modules/Production/health'
import { boardShuttles, layoutGeometry, liveEndpoints, logLine, parseLayout, parseTable } from '../../src/pages/modules/Production/live'
import { byPort, deviceNode, LAB_NETWORK, moduleNode } from '../../src/pages/modules/Production/network'
import { describedRobots, LAB_ROBOTS, robotBase, robotFrame, robotModule } from '../../src/pages/modules/Production/robots'
import routes from '../../src/pages/modules/Production/routes'
import { sections } from '../../src/pages/modules/Production/sections'
import { sharedConnection } from '../../src/pages/modules/Production/shared'

function module (idShort: string, endpoint?: string) {
  const interfaces = endpoint
    ? [{ idShort: 'AssetInterfacesDescription', submodelElements: [{ idShort: 'InterfaceOPCUA', modelType: 'SubmodelElementCollection', value: [{ idShort: 'EndpointMetadata', modelType: 'SubmodelElementCollection', value: [{ idShort: 'base', modelType: 'Property', value: endpoint }] }] }] }]
    : []
  return { shell: { id: `https://example.org/aas/${idShort}`, idShort }, submodels: interfaces }
}

describe('Production: the modules\' services', () => {
  it('finds each module service from the OPC UA endpoint its AAS names', () => {
    const models = [
      module('StopperingModule', 'opc.tcp://172.20.100.155:4840'),
      module('CappingModule', 'opc.tcp://172.20.100.152:4840'),
      module('StopperingArm'),
    ]
    expect(moduleServices(models)).toEqual([
      { id: 'https://example.org/aas/CappingModule', name: 'Capping', host: '172.20.100.152', url: 'http://172.20.100.152:8000' },
      { id: 'https://example.org/aas/StopperingModule', name: 'Stoppering', host: '172.20.100.155', url: 'http://172.20.100.155:8000' },
    ])
  })

  it('takes each module of a host that serves several at /modules/<Module>, and none without an endpoint', () => {
    expect(moduleServices([module('LoadingModule', 'opc.tcp://172.20.100.172:4840'), module('UnloadingModule', 'opc.tcp://172.20.100.172:4840/')])).toEqual([
      { id: 'https://example.org/aas/LoadingModule', name: 'Loading', host: '172.20.100.172', url: 'http://172.20.100.172:8000/modules/Loading' },
      { id: 'https://example.org/aas/UnloadingModule', name: 'Unloading', host: '172.20.100.172', url: 'http://172.20.100.172:8000/modules/Unloading' },
    ])
    expect(endpointHost(module('C', 'http://10.0.0.2:8080'))).toBeUndefined()
  })

  it('leaves out a module whose endpoint is still a planned one on localhost', () => {
    expect(moduleServices([module('InspectionModule', 'opc.tcp://localhost:4840'), module('D', 'opc.tcp://127.0.0.1:4840')])).toEqual([])
  })

  it('takes the endpoint read apart from the model, which is loaded without its interface description', () => {
    const endpoints = { 'https://example.org/aas/FillingModule': 'opc.tcp://172.20.100.181:4840/', 'https://example.org/aas/TableAAS': undefined }
    expect(moduleServices([module('FillingModule'), module('TableAAS')], endpoints)).toEqual([
      { id: 'https://example.org/aas/FillingModule', name: 'Filling', host: '172.20.100.181', url: 'http://172.20.100.181:8000' },
    ])
    expect(hostOf('opc.tcp://pi-filling.local:4840')).toBe('pi-filling.local')
    expect(hostOf(undefined)).toBeUndefined()
  })

  it('judges a reading: unreachable without an answer, else the service\'s own status', () => {
    const health = { status: 'degraded', problems: ['module Stopped'] } as Health
    expect(verdict(health, undefined)).toBe('degraded')
    expect(verdict(health, 'timeout')).toBe('unreachable')
    expect(verdict(undefined, undefined)).toBe('unknown')
  })

  it('colours the PackML states', () => {
    expect(stateColor('Execute')).toBe('success')
    expect(stateColor('Held')).toBe('warning')
    expect(stateColor('Idle')).toBe('info')
    expect(stateColor('Aborted')).toBe('error')
    expect(stateColor('Stopped')).toBe('grey')
    expect(stateColor(undefined)).toBe('grey')
  })

  it('says an uptime in its largest units', () => {
    expect(duration(341_073)).toBe('3 d 22 h')
    expect(duration(3720)).toBe('1 h 2 min')
    expect(duration(undefined)).toBe('–')
  })

  it('lists every section once, operate before configure', () => {
    expect(new Set(sections.map(section => section.path)).size).toBe(sections.length)
    expect(sections.findIndex(section => section.group === 'configure')).toBeGreaterThan(sections.findLastIndex(section => section.group === 'operate'))
  })

  it('routes every section, the order manager\'s orders among them', () => {
    const paths = routes.children.map(route => route.path)
    for (const section of sections) {
      expect(paths.some(path => path === section.path || (path.endsWith('/:section') && section.path.startsWith(path.slice(0, -':section'.length))))).toBe(true)
    }
    expect(sections.find(section => section.path === 'orders')?.group).toBe('operate')
  })

  it('has the execution trace as an Analyze section, after the others', () => {
    expect(sections.find(section => section.path === 'trace')?.group).toBe('analyze')
    expect(sections.findIndex(section => section.group === 'analyze')).toBeGreaterThan(sections.findLastIndex(section => section.group !== 'analyze'))
    expect(routes.children.some(route => route.path === 'trace')).toBe(true)
  })
})

describe('Production: the live data', () => {
  it('finds the brokers on the AAS repository\'s host unless the browser sets them', () => {
    expect(liveEndpoints('http://172.20.100.172:8081/shells', () => null)).toEqual({ mqtt: 'ws://172.20.100.172:9001', zenoh: 'ws://172.20.100.172:10000', gateway: 'http://172.20.100.172:8096', simulation: 'http://172.20.100.172:8097', scheduler: 'http://172.20.100.172:8099', topic: 'aaspire/lab/table', robots: 'aaspire/lab/robot', modules: 'aaspire/lab/module' })
    expect(liveEndpoints('', key => key === 'production.mqtt' ? 'ws://localhost:9001' : null).mqtt).toBe('ws://localhost:9001')
  })

  it('draws the shuttles the planar controller published with a pose', () => {
    const message = parseTable(JSON.stringify({ at: 1, table: { name: 'PlanarTable', state: 'Execute' }, shuttles: [
      { id: 1, name: 'PlanarShuttle1', state: 'Execute', x: 300, y: 60, rz: 90, xbot: 'idle', unit: 'vial2ml-4' },
      { id: 2, name: 'PlanarShuttle2', state: 'Stopped' },
    ] }))
    expect(boardShuttles(message)).toEqual([{ id: 'PlanarShuttle1', number: 1, x: 300, y: 60, rz: 90, product: 'vial2ml-4' }])
    const named = { ...message!, shuttles: message!.shuttles.map(shuttle => ({ ...shuttle, unit: 'urn:uuid:521b10b5-f746-40c6-99e1-b4f83746cd9d' })) }
    expect(boardShuttles(named)[0]!.product).toBe('521b10b5')
    expect(boardShuttles({ ...named, shuttles: named.shuttles.map(shuttle => ({ ...shuttle, agent: 'vial2ml-3' })) })[0]!.product).toBe('vial2ml-3')
    expect(parseTable('not json')).toBeUndefined()
    expect(parseTable('{"shuttles": []}')).toBeUndefined()
  })

  it('reads a journal entry as one line of the log', () => {
    const entry = { time: 10, agent: 'aaspire/lab/agent/filling', kind: 'sent', unit: 'u-1', message: { frame: { type: 'callForProposal', sender: { identification: { id: 'filling' } }, receiver: { identification: { id: 'shuttle-1' } } } } }
    expect(logLine('aaspire/lab/trace/filling', JSON.stringify(entry))).toMatchObject({ time: 10, agent: 'filling', kind: 'sent', unit: 'u-1', text: 'callForProposal filling → shuttle-1' })
    expect(logLine('aaspire/lab/events/reconfigured/capping', '{"time": 3}')).toMatchObject({ agent: 'capping', kind: 'event reconfigured', time: 3 })
  })
})

describe('Production: the table\'s layout from the planar controller', () => {
  it('reads the layout and draws a flyway at every position but the holes', () => {
    const layout = parseLayout('{"columns": 4, "rows": 3, "flyway": 240.0, "holes": [[2, 1]]}')!
    expect(layout).toEqual({ columns: 4, rows: 3, flyway: 240, holes: [[2, 1]] })
    const geometry = layoutGeometry(layout)
    expect([geometry.width, geometry.height, geometry.pitch]).toEqual([960, 720, 240])
    expect(geometry.cells).toHaveLength(11)
    expect(geometry.cells).not.toContainEqual({ x: 600, y: 360 })
    expect(geometry.cells).toContainEqual({ x: 120, y: 600 })
  })

  it('reads where the shuttles dock, queue, wait and are taken off, and what the agents say of it', () => {
    const layout = parseLayout(JSON.stringify({
      columns: 3, rows: 4, flyway: 240, holes: [], docks: { Filling: [60, 420, 90], Infeed: [60, 180, null] }, queues: { Filling: [[60, 300], [60, 180]] },
      waiting: [[300, 300]], service: [690, 420], remarks: ['Capping has no queue'],
    }))!
    expect(layout.places).toEqual([
      { kind: 'queue', x: 60, y: 300, dock: 'Filling', number: 1 }, { kind: 'queue', x: 60, y: 180, dock: 'Filling', number: 2 },
      { kind: 'waiting', x: 300, y: 300 }, { kind: 'service', x: 690, y: 420 },
      { kind: 'dock', x: 60, y: 420, dock: 'Filling', rz: 90 }, { kind: 'dock', x: 60, y: 180, dock: 'Infeed' },
    ])
    expect(layout.remarks).toEqual(['Capping has no queue'])
    expect(parseLayout('{"columns": 3, "rows": 4, "flyway": 240, "docks": {"Filling": "?"}, "waiting": 3}')).toEqual({ columns: 3, rows: 4, flyway: 240, holes: [] })
  })

  it('ignores what is not a layout', () => {
    expect(parseLayout('{"columns": 0, "rows": 3, "flyway": 240}')).toBeUndefined()
    expect(parseLayout('not json')).toBeUndefined()
  })
})

const SEMANTICS = 'https://smartproductionlab.aau.dk/semantics'
const TABLE = 'https://smartproductionlab.aau.dk/aas/PlanarTable'
type Values = Partial<Record<'X' | 'Y' | 'Z' | 'Roll' | 'Pitch' | 'Yaw', number>>
function coordinate (name: string, meaning: string, values: Values, relativeTo?: [string, string]) {
  const value: any[] = Object.entries(values).map(([idShort, number]) => ({ idShort, modelType: 'Property', value: String(number) }))
  if (relativeTo) {
    value.push({ idShort: 'RelativeTo', modelType: 'ReferenceElement', value: { type: 'ModelReference', keys: [{ type: 'Submodel', value: `${relativeTo[0]}/submodels/Variables` }, { type: 'SubmodelElementCollection', value: 'Measurements' }, { type: 'SubmodelElementCollection', value: 'Coordinates' }, { type: 'SubmodelElementCollection', value: relativeTo[1] }] } })
  }
  return { idShort: name, modelType: 'SubmodelElementCollection', supplementalSemanticIds: [{ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `${SEMANTICS}/${meaning}` }] }], value }
}
function located (id: string, coordinates: any[]) {
  const idShort = id.split('/').at(-1)!
  return {
    shell: { id, idShort, assetInformation: { assetKind: 'Instance', assetType: 'Resource/Module', globalAssetId: `${id}-asset` } },
    submodels: [{ id: `${id}/submodels/Variables`, idShort: 'Variables', submodelElements: [{ idShort: 'Measurements', modelType: 'SubmodelElementCollection', value: [{ idShort: 'Coordinates', modelType: 'SubmodelElementCollection', value: coordinates }] }] }],
  }
}
const ROOT = { rootAas: [TABLE, 'PlanarTable'] }
const near = (frame: { x: number, y: number, heading: number } | undefined) => frame && [frame.x, frame.y, frame.heading].map(value => Math.round(value * 1000) / 1000)

describe('Production: the coordinate frames', () => {
  it('turns about Z, then Y, then X as ROS\'s RPY, and undoes a pose with its inverse', () => {
    const p = matrix(100, 50, 10, 20, -30, 90)
    expect(heading(matrix(0, 0, 0, 0, 0, 90))).toBe(90)
    const back = multiply(inverse(p), p)
    expect(back.flat().map(value => Math.round(value * 1e9) / 1e9 + 0)).toEqual(matrix().flat().map(value => value + 0))
    // a point 150 mm along the module's -y (out from the table) is 150 mm east when the module faces west
    const press = multiply(matrix(720, 360, 0, 0, 0, 90), matrix(0, -150))
    expect([press[0]![3], press[1]![3]].map(value => Math.round(value!))).toEqual([870, 360])
  })

  it('places a module\'s points where its port puts its base, its AAS giving the base no parent', () => {
    const stoppering = located('https://example.org/aas/StopperingModule', [
      coordinate('ModuleBase', 'ModuleBase', { X: 0, Y: 0, Yaw: 0 }),
      coordinate('Press', 'ProcessingPoint', { X: 0, Y: -150, Z: 80 }, ['https://example.org/aas/StopperingModule', 'ModuleBase']),
      coordinate('Transfer', 'TransferPoint', { X: 0, Y: 60 }, ['https://example.org/aas/StopperingModule', 'ModuleBase']),
    ])
    const frames = placeFrames([stoppering], { ...ROOT, placements: { [stoppering.shell.id]: { pose: { x: 720, y: 360, yaw: 90 }, relativeTo: ['PlanarTable', 'TableBase'] } } })
    const byName = (name: string) => frames.find(frame => frame.name === name)
    expect(near(byName('TableBase'))).toEqual([0, 0, 0])
    expect(near(byName('ModuleBase'))).toEqual([720, 360, 90])
    expect(byName('ModuleBase')!.source).toBe('port')
    expect(near(byName('Press'))).toEqual([870, 360, 90])
    expect(byName('Press')!.z).toBe(80)
    expect(near(byName('Transfer'))).toEqual([660, 360, 90])
    expect(moduleBases(frames).get(stoppering.shell.id)).toEqual({ x: 720, y: 360, yaw: 90, source: 'port' })
  })

  it('follows the AAS\'s references through another AAS to the table\'s base, and leaves out what does not reach it', () => {
    const table = located(TABLE, [coordinate('TableBase', 'TableBase', {})])
    const filling = located('https://example.org/aas/FillingModule', [
      coordinate('ModuleBase', 'ModuleBase', { X: 240, Y: 0, Yaw: 0 }, [TABLE, 'TableBase']),
      coordinate('Needle', 'ProcessingPoint', { X: 0, Y: -100 }, ['https://example.org/aas/FillingArm', 'Tip']),
    ])
    const arm = located('https://example.org/aas/FillingArm', [
      coordinate('Mount', 'Mount', { X: 10, Y: -20 }, ['https://example.org/aas/FillingModule', 'ModuleBase']),
      coordinate('Tip', 'EndEffector', { Y: -5 }, ['https://example.org/aas/FillingArm', 'Mount']),
    ])
    const loose = located('https://example.org/aas/LooseAAS', [
      coordinate('A', 'ModuleBase', {}, ['https://example.org/aas/LooseAAS', 'B']),
      coordinate('B', 'Mount', {}, ['https://example.org/aas/LooseAAS', 'A']),
      coordinate('C', 'Mount', {}, ['https://example.org/aas/NowhereAAS', 'X']),
    ])
    const frames = placeFrames([table, filling, arm, loose], { ...ROOT, table })
    const at = (aas: string, name: string) => near(frames.find(frame => frame.id === `https://example.org/aas/${aas}#${name}`))
    expect(near(frames.find(frame => frame.meaning === 'TableBase'))).toEqual([0, 0, 0])
    expect(at('FillingModule', 'ModuleBase')).toEqual([240, 0, 0])
    expect(at('FillingArm', 'Tip')).toEqual([250, -25, 0])
    expect(at('FillingModule', 'Needle')).toEqual([250, -125, 0])
    expect(frames.filter(frame => frame.aas.endsWith('LooseAAS'))).toEqual([])
  })
})

describe('Production: the lab\'s network', () => {
  const service = (host: string) => ({ id: `aas/${host}`, name: host, host, url: `http://${host}:8000` })
  const health = (state: string): Health => ({ at: '', status: 'ok', problems: [], containers: [], program: null, ports: { opcua: true, management: true }, module: { name: 'Capping', state }, pi: { temperature_c: 53.4, load: [0.61, 0.5, 0.5] } })

  it('shows a module by its state, its Pi\'s temperature and load, and how long ago it answered', () => {
    const now = 100_000
    const node = moduleNode({ service: service('172.20.100.152'), health: health('Stopped'), okAt: now - 2000, position: { port: 'Port23', pose: { x: 360, y: 0, yaw: 0 } } }, now)
    expect([node.status, node.color, node.device.port]).toEqual(['ok', 'success', 'Port23'])
    expect(node.facts).toEqual(['Stopped', '53 °C · load 0.61', 'read 2 s ago'])
  })

  it('calls a module stale when its service stopped answering, and unreachable when it never did', () => {
    const now = 100_000
    expect(moduleNode({ service: service('a'), health: health('Execute'), okAt: now - 30_000, error: 'timeout' }, now).status).toBe('stale')
    expect(moduleNode({ service: service('b'), error: 'timeout' }, now).status).toBe('unreachable')
  })

  it('draws a device without an address and asks the others', () => {
    expect(deviceNode({ id: 'new', name: 'A new robot', kind: 'robot', parent: 'switch' }, undefined, 0).status).toBe('no address')
    const robot = LAB_NETWORK.find(item => item.id === 'kuka-infeed')!
    expect(robot.ip).toBe('172.20.100.15') // KUKA1, the infeed
    expect(deviceNode(robot, undefined, 0).status).toBe('unknown')
    const router = LAB_NETWORK.find(item => item.id === 'router')!
    expect(deviceNode(router, { at: 0, reached: true, ms: 4, note: 'answers' }, 1000).facts).toEqual(['172.20.0.1', 'answers, 4 ms', 'asked 1 s ago'])
    expect(deviceNode(router, { at: 0, reached: false, note: 'no answer' }, 0).status).toBe('unreachable')
  })

  it('orders the modules on the switch by their port', () => {
    const at = (port?: string) => moduleNode({ service: service(port ?? 'none'), position: port ? { port, pose: { x: 0, y: 0, yaw: 0 } } : undefined }, 0)
    expect(byPort([at('Port23'), at(), at('Port17')]).map(node => node.device.port)).toEqual(['Port17', 'Port23', undefined])
  })
})

describe('Production: the modules\' drawings', () => {
  it('knows a module\'s kind from its name', () => {
    expect(['Filling', 'Stoppering2', 'Capping', 'Inspection', 'Other'].map(name => moduleKind(name))).toEqual(['filling', 'stoppering', 'capping', 'inspection', undefined])
  })

  it('names a transfer point as the module\'s dock and a processing point after the module', () => {
    expect(frameLabel({ owner: 'Stoppering2Module', name: 'Transfer', meaning: 'TransferPoint' })).toBe('stoppering2_p')
    expect(frameLabel({ owner: 'FillingModule', name: 'Fill', meaning: 'ProcessingPoint' })).toBe('filling_p')
    expect(frameLabel({ owner: 'FillingModule', name: 'ModuleBase', meaning: 'ModuleBase' })).toBe('filling_base')
  })
})

describe('Production: the robots', () => {
  it('are drawn as the AASs describe them: at their base, in their corner, the arm towards their module\'s point', () => {
    const [kuka1, other] = describedRobots([
      { name: 'KUKA1', base: { x: -125, y: -125, yaw: 90 }, module: { id: 'urn:loading', name: 'LoadingModule', points: [[120, 120]], state: 'Execute' } },
      { name: 'Arm9', base: { x: 845, y: 1085, yaw: 0 }, module: { id: 'urn:other', name: 'Other', points: [[600, 840]] } },
    ], 720, 960)
    expect(kuka1).toMatchObject({ id: 'urn:loading', name: 'KUKA1', module: 'LoadingModule', corner: 'southwest', arm: 45,
      base: { x: -125, y: -125, yaw: 90 }, ip: LAB_ROBOTS[0]!.ip, role: 'Infeed', state: 'Execute' })
    expect(other).toMatchObject({ corner: 'northeast', arm: -135, role: 'Other', ip: '', model: 'Robot' })
  })

  it('stand for their module by its name, or the lab\'s module name', () => {
    const modules = [{ name: 'UnloadingModule' }, { name: 'LoadingModule' }, { name: 'Filling' }]
    expect(robotModule(LAB_ROBOTS[0]!, modules)?.name).toBe('LoadingModule')
    expect(robotModule(LAB_ROBOTS[1]!, modules)?.name).toBe('UnloadingModule')
    expect(robotModule(LAB_ROBOTS[0]!, [{ name: 'Loading' }])?.name).toBe('Loading')
    expect(['Rejecting', 'RejectingModule'].map(name => robotModule(LAB_ROBOTS[2]!, [...modules, { name }])?.name)).toEqual(['Rejecting', 'RejectingModule'])
    expect(robotModule(LAB_ROBOTS[2]!, modules)).toBeUndefined()
    expect(robotModule({ module: undefined }, modules)).toBeUndefined()
  })

  it('places each robot\'s base frame in the table\'s frame, with the table\'s axes', () => {
    const [kuka1, kuka4, kuka5] = LAB_ROBOTS.map(robot => robotFrame(robot))
    expect(kuka1).toMatchObject({ id: 'kuka1#KUKA1_base', meaning: 'RobotBase', x: -125, y: -125, heading: 90, source: 'root' })
    expect(frameLabel(kuka1!)).toBe('KUKA1_base')
    expect(kuka4).toMatchObject({ x: 845, y: -125, heading: 90 })
    expect(kuka5).toMatchObject({ x: 845, y: 1085, heading: -90 })
    // and from its module's base, the back right corner of the module's square in the table's corner
    expect(robotBase(LAB_ROBOTS[0]!, { x: 0, y: -240, yaw: 90 })).toEqual(LAB_ROBOTS[0]!.base)
    expect(robotBase(LAB_ROBOTS[1]!, { x: 960, y: -240, yaw: 90 })).toEqual(LAB_ROBOTS[1]!.base)
    expect(robotBase(LAB_ROBOTS[2]!, { x: 720, y: 1200, yaw: -90 })).toEqual(LAB_ROBOTS[2]!.base)
    // Registered before 24 Dec 2026: the robot's own base as the module's.
    expect(robotBase(LAB_ROBOTS[0]!, { x: -121, y: -128, yaw: 90 })).toEqual({ x: -121, y: -128, yaw: 90 })
  })
})

describe('Production: the line\'s machines under its state machine', () => {
  const machines = [
    { agent: 'capper', kind: 'resource', state: 'Stopped', mode: 'Manual' },
    { agent: 'filler', kind: 'resource', state: 'Stopped', mode: 'Manual' },
    { agent: 'transport', kind: 'transport', state: 'Execute', mode: 'Production' },
  ]

  it('sums the machines up by state and names those not in the line\'s mode', () => {
    expect(machinesSummary(machines, 'Manual')).toBe('2 Stopped, 1 Execute; not in Manual: transport (Production)')
    expect(machinesSummary(machines.slice(0, 2), 'Manual')).toBe('2 Stopped')
    expect(machinesSummary([], 'Production')).toBe('no machine has reported')
  })

  it('says whether every machine has followed the line into its state and mode', () => {
    const view = { state: 'Stopped', mode: 'Manual' as const, since: 0, orchestrator: 'mas' as const, commands: {} }
    expect(followed({ ...view, machines })).toBe(false)
    expect(followed({ ...view, machines: machines.slice(0, 2) })).toBe(true)
    expect(followed({ ...view, state: 'Idle', mode: 'Production', machines: [{ agent: 'filler', kind: 'resource', state: 'Execute', mode: 'Production' }] })).toBe(true)
    // A machine taken out of the line is its operator's: the line does not wait for it.
    expect(followed({ ...view, machines: [...machines.slice(0, 2), { agent: 'capper', kind: 'resource', state: 'Execute', mode: 'Production', taken_out: true }] })).toBe(true)
  })
})

describe('Production: the line under the behaviour tree', () => {
  it('names the order to start and how far the batch is', () => {
    expect(orderLabel({ number: 78, product: 'Vial2mL', quantity: 6, state: 'Checked' })).toBe('Order0078: 6 × Vial2mL')
    expect(batchLabel({ state: 'EXECUTE', batch: { quantity: 6, admitted: 5, running: 3, succeeded: 2, failed: 0 } })).toBe('2 of 6 units done, 3 on the line')
    expect(batchLabel({ batch: { quantity: 6, running: 1, succeeded: 2, failed: 1, closed: true } })).toBe('2 of 6 units done, 1 on the line, 1 failed, no more to come')
    expect(batchLabel({ why: 'it does not answer' })).toBe('')
    expect(startLabel({ starting: { order: 78, since: 0 } })).toContain('Order0078 is being prepared')
    expect(startLabel({ orders: [{ number: 78, product: 'Vial2mL', quantity: 4, state: 'Scheduled' }] })).toBe('The machines for Order0078 are being brought up.')
    expect(startLabel({ not_started: { order: 78, why: 'no plan' } })).toBe('Order0078 did not start: no plan')
    expect(startLabel({ orders: [] })).toBe('')
    expect(Object.keys(HELP.bt)).toEqual(Object.keys(HELP.mas))
  })

  it('shows the shuttles alike as one, and which machines a unit could not use', () => {
    const shuttle = (n: number, state: string): Machine => ({ agent: `PlanarShuttle${n}`, kind: 'resource', state, mode: 'Production', available: state === 'Execute' })
    const machines: Machine[] = [
      { agent: 'FillingModule', kind: 'resource', state: 'Execute', connected: false, available: false },
      shuttle(1, 'Execute'), shuttle(2, 'Aborted'), shuttle(3, 'Execute'),
    ]
    expect(machineChips(machines).map(chip => `${chip.name} ${machineState(chip.machine)}`)).toEqual(['FillingModule disconnected', '2 × PlanarShuttle Execute', 'PlanarShuttle2 Aborted'])
    expect(notReady(machines).map(machine => machine.agent)).toEqual(['FillingModule', 'PlanarShuttle2'])
  })
})

describe('Production: the modules\' stock', () => {
  const stock = (name: string, given: Partial<Stock>): Stock => ({
    name, capacity: 7, level: 7, low: 2, collect: false, nest: null, left: 7, empty: false, calling: false, call: 'Replenish' as const, ...given,
  })
  const machines: Machine[] = [
    { agent: 'stoppering', kind: 'resource', stock: { Stoppers: stock('Stoppers', { level: 2, left: 2, calling: true }) } },
    { agent: 'capping', kind: 'resource', stock: { Caps: stock('Caps', { capacity: 0, level: 0, left: 0 }) } },
    { agent: 'unloading', kind: 'resource', stock: { Finished: stock('Finished', {
      capacity: 12, level: 12, left: 0, empty: true, calling: true, collect: true, call: 'TakeAway', nest: 'vial-18', nest_name: '12 vials, 18 mm', slot: 13 }) } },
    { agent: 'filling', kind: 'resource' },
  ]

  it('lists every machine\'s stocks, the full or empty ones first, then the ones calling', () => {
    expect(stockRows(machines).map(row => `${row.agent}/${row.stock.name}`)).toEqual(['unloading/Finished', 'stoppering/Stoppers', 'capping/Caps'])
    expect(stockRows([])).toEqual([])
  })

  it('says what is left or free, and what the call asks for', () => {
    const [unloading, stoppering, capping] = stockRows(machines)
    expect(stockLabel(stoppering!.stock)).toBe('2 of 7 left')
    expect(stockLabel(unloading!.stock)).toBe('0 of 12 slots free')
    expect(stockLabel(capping!.stock)).toBe('off: never runs out')
    expect(stockCall(stoppering!)).toBe('Low: refill stoppering\'s Stoppers')
    expect(stockCall(unloading!)).toBe('Full: take the full 12 vials, 18 mm away from unloading')
  })
})

describe('Production: what the line has not followed, and why', () => {
  const machines: Machine[] = [
    { agent: 'filling', kind: 'resource', state: 'Execute', mode: 'Production' },
    { agent: 'capping', kind: 'resource', state: 'Stopped', mode: 'Production' },
    { agent: 'stoppering', kind: 'resource', state: 'Unreachable', connected: false },
  ]
  const view = { state: 'Stopping', mode: 'Production' as const, since: 0, orchestrator: 'mas' as const, commands: {}, machines }

  it('names the machines still on their way while the line stops or resets, not the unplugged ones', () => {
    expect(notFollowed(view).map(machine => machine.agent)).toEqual(['filling'])
    expect(notFollowed({ ...view, state: 'Resetting' }).map(machine => machine.agent)).toEqual(['capping'])
    expect(followed({ ...view, machines: machines.slice(1) })).toBe(true)
  })

  it('shows an unplugged machine and one that waits for a reset as such, whatever state it was in', () => {
    expect(machineState({ state: 'Execute', connected: false })).toBe('disconnected')
    expect(machineState({ state: 'Stopped', connected: true, waits_for_reset: true })).toBe('waits for a reset')
    expect(machineState({ state: 'Execute', taken_out: true })).toBe('Execute, taken out')
    expect(machineState({ state: 'Execute' })).toBe('Execute')
  })

  it('sends a key with an order only where there is one', () => {
    expect(orderHeaders('')).toEqual({ 'Content-Type': 'application/json' })
    expect(orderHeaders(' secret\n')).toEqual({ 'Content-Type': 'application/json', 'Authorization': 'Bearer secret' })
  })

  it('gives the reason the gateway kept for the state the line is in', () => {
    const entry = { command: 'aborted', by: 'operator', why: 'the line did not reach Stopped: filling is Execute', time: 0, accepted: true, state: 'Aborted' }
    const refused = { command: 'start', by: 'operator', why: 'again', time: 1, accepted: false, state: 'Aborted' }
    expect(lastReason({ ...view, last: [entry, refused] })).toBe('aborted by operator: the line did not reach Stopped: filling is Execute')
    expect(lastReason({ ...view, last: [{ ...entry, not_followed: ['capping: no answer'] }] })).toContain('Not followed by capping: no answer')
    expect(lastReason(view)).toBe('')
  })
})

describe('Production: a connection its sections share', () => {
  const deferred = () => {
    let done = () => {}
    const promise = new Promise<void>(resolve => {
      done = resolve
    })
    return { promise, done: () => done() }
  }

  it('leaves no second connection when a section leaves while it opens and another comes', async () => {
    const opening = deferred()
    const log: string[] = []
    const shared = sharedConnection(() => log.push('failed'))
    const open = async () => {
      log.push('open')
      await opening.promise
      return () => log.push('close')
    }
    void shared.enter(open)
    void shared.leave()
    const last = shared.enter(open)
    opening.done()
    await last
    expect(log).toEqual(['open'])
    await shared.leave()
    expect(log).toEqual(['open', 'close'])
  })

  it('opens again after a failure and after the connection was lost', async () => {
    const failures: unknown[] = []
    let tries = 0
    const shared = sharedConnection(why => failures.push(why))
    await shared.enter(async () => {
      tries++
      if (tries === 1) {
        throw new Error('no router')
      }
      return () => {}
    })
    expect(failures).toHaveLength(1)
    expect(shared.isOpen).toBe(false)
    await shared.again(false)
    expect(shared.isOpen).toBe(true)
    await shared.again(false)
    expect(tries).toBe(2)
    await shared.again(true)
    expect(tries).toBe(3)
  })
})

describe('Production: a vial rejected on demand', () => {
  it('is asked of the inspection, as the lab and the simulation call it, and of no other', () => {
    const machine = (agent: string) => ({ agent, kind: 'resource' }) as Machine
    expect(inspectionMachine([machine('fillingmodule'), machine('inspectionmodule')])?.agent).toBe('inspectionmodule')
    expect(inspectionMachine([machine('inspection')])?.agent).toBe('inspection')
    expect(inspectionMachine([machine('fillingmodule'), machine('transport')])).toBeUndefined()
  })
})

describe('Production: the shuttles back in service', () => {
  it('marks the shuttles the table\'s agent has out of service or resting, and lists one lifted off the table', () => {
    const machines: Machine[] = [
      { agent: 'filling', kind: 'resource', state: 'Execute' },
      { agent: 'transport', kind: 'transport', state: 'Execute', shuttles: 3, out: [2, 3], resting: [1] },
    ]
    const table = tableMachine(machines)
    expect(table?.agent).toBe('transport')
    const rows = shuttleRows([
      { id: 2, name: 'PlanarShuttle2', state: 'Aborted', x: 60, y: 180, rz: 90, xbot: 'OBSTACLE' },
      { id: 1, name: 'PlanarShuttle1', state: 'Execute' },
    ], table)
    expect(rows.map(row => [row.id, row.state, row.out, row.resting])).toEqual([
      [1, 'Hands off', false, true],
      [2, 'Out of service', true, false],
      [3, 'Out of service', true, false],
    ])
    expect(rows[1].where).toBe('60, 180 mm · 90° · OBSTACLE')
    expect(rows[2].where).toBe('not on the table')
    expect(shuttleRows([{ id: 1, name: 'PlanarShuttle1', state: 'Idle' }]).map(row => row.state)).toEqual(['Idle'])
  })

  it('offers a person what one module needs: to be let in, given back, or taken out', () => {
    const machine = { agent: 'stopperingmodule', kind: 'resource', state: 'Execute' }
    expect(moduleOrder(machine)).toBe('take out')
    expect(moduleOrder({ ...machine, state: 'Aborted' })).toBe('recover')
    expect(moduleOrder({ ...machine, waits_for_reset: true })).toBe('recover')
    expect(moduleOrder({ ...machine, state: 'Aborted', taken_out: true })).toBe('put back')
    expect(moduleOrder({ ...machine, state: 'Aborted', connected: false })).toBeUndefined()
    expect(moduleOrder({ agent: 'transport', kind: 'transport', state: 'Aborted' })).toBeUndefined()
  })

  it('tells a shuttle on its way to the place for service from one that can be taken off there', () => {
    const table = { agent: 'transport', kind: 'transport', state: 'Execute', shuttles: 3, out: [2, 3], service: true, to_service: [1], at_service: [2, 3] }
    const rows = shuttleRows([{ id: 1, name: 'PlanarShuttle1', state: 'Execute' }, { id: 2, name: 'PlanarShuttle2', state: 'Aborted' }], table)
    expect(rows.map(row => [row.state, row.out, row.toService])).toEqual([
      ['To service', false, true], ['At service', true, false], ['At service', true, false]])
    expect(rows[2]!.where).toBe('not on the table')
  })
})
