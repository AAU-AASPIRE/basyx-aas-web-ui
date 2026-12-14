import type { Health } from '../../src/pages/modules/Production/health'
import { describe, expect, it } from 'vitest'
import { duration, endpointHost, hostOf, moduleServices, stateColor, verdict } from '../../src/pages/modules/Production/health'
import { boardShuttles, liveEndpoints, logLine, parseTable } from '../../src/pages/modules/Production/live'
import { sections } from '../../src/pages/modules/Production/sections'

function module (idShort: string, endpoint?: string) {
  const interfaces = endpoint
    ? [{ idShort: 'AssetInterfacesDescription', submodelElements: [{ idShort: 'InterfaceOPCUA', modelType: 'SubmodelElementCollection', value: [{ idShort: 'EndpointMetadata', modelType: 'SubmodelElementCollection', value: [{ idShort: 'base', modelType: 'Property', value: endpoint }] }] }] }]
    : []
  return { shell: { id: `https://example.org/aas/${idShort}`, idShort }, submodels: interfaces }
}

describe('Production: the modules\' services', () => {
  it('finds each module service from the OPC UA endpoint its AAS names', () => {
    const models = [
      module('StopperingModuleAAS', 'opc.tcp://172.20.100.155:4840'),
      module('CappingModuleAAS', 'opc.tcp://172.20.100.152:4840'),
      module('StopperingArmAAS'),
    ]
    expect(moduleServices(models)).toEqual([
      { id: 'https://example.org/aas/CappingModuleAAS', name: 'Capping', host: '172.20.100.152', url: 'http://172.20.100.152:8000' },
      { id: 'https://example.org/aas/StopperingModuleAAS', name: 'Stoppering', host: '172.20.100.155', url: 'http://172.20.100.155:8000' },
    ])
  })

  it('takes one service per host, and none without an endpoint', () => {
    expect(moduleServices([module('A', 'opc.tcp://10.0.0.1:4840/Objects'), module('B', 'opc.tcp://10.0.0.1:4841')])).toHaveLength(1)
    expect(endpointHost(module('C', 'http://10.0.0.2:8080'))).toBeUndefined()
  })

  it('takes the endpoint read apart from the model, which is loaded without its interface description', () => {
    const endpoints = { 'https://example.org/aas/FillingModuleAAS': 'opc.tcp://172.20.100.181:4840/', 'https://example.org/aas/TableAAS': undefined }
    expect(moduleServices([module('FillingModuleAAS'), module('TableAAS')], endpoints)).toEqual([
      { id: 'https://example.org/aas/FillingModuleAAS', name: 'Filling', host: '172.20.100.181', url: 'http://172.20.100.181:8000' },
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
})

describe('Production: the live data', () => {
  it('finds the brokers on the AAS repository\'s host unless the browser sets them', () => {
    expect(liveEndpoints('http://172.20.100.172:8081/shells', () => null)).toEqual({ mqtt: 'ws://172.20.100.172:9001', zenoh: 'ws://172.20.100.172:10000', topic: 'aaspire/lab/table' })
    expect(liveEndpoints('', key => key === 'production.mqtt' ? 'ws://localhost:9001' : null).mqtt).toBe('ws://localhost:9001')
  })

  it('draws the shuttles the planar controller published with a pose', () => {
    const message = parseTable(JSON.stringify({ at: 1, table: { name: 'PlanarTable', state: 'Execute' }, shuttles: [
      { id: 1, name: 'PlanarShuttle1', state: 'Execute', x: 300, y: 60, rz: 90, xbot: 'idle' },
      { id: 2, name: 'PlanarShuttle2', state: 'Stopped' },
    ] }))
    expect(boardShuttles(message)).toEqual([{ id: 'PlanarShuttle1', number: 1, x: 300, y: 60, rz: 90 }])
    expect(parseTable('not json')).toBeUndefined()
    expect(parseTable('{"shuttles": []}')).toBeUndefined()
  })

  it('reads a journal entry as one line of the log', () => {
    const entry = { time: 10, agent: 'aaspire/lab/agent/filling', kind: 'sent', unit: 'u-1', message: { frame: { type: 'callForProposal', sender: { identification: { id: 'filling' } }, receiver: { identification: { id: 'shuttle-1' } } } } }
    expect(logLine('aaspire/lab/trace/filling', JSON.stringify(entry))).toMatchObject({ time: 10, agent: 'filling', kind: 'sent', unit: 'u-1', text: 'callForProposal filling → shuttle-1' })
    expect(logLine('aaspire/lab/events/reconfigured/capping', '{"time": 3}')).toMatchObject({ agent: 'capping', kind: 'event reconfigured', time: 3 })
  })
})
