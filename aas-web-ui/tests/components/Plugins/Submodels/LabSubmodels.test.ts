import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { readCapabilityGroups } from '@/components/Plugins/Submodels/Lab/capabilities'
import { readInterfaces } from '@/components/Plugins/Submodels/Lab/interfaces'
import LabRules from '@/components/Plugins/Submodels/Lab/LabRules.vue'
import { readDeviations } from '@/components/Plugins/Submodels/Lab/order'
import { type Element, formula, lines, nth, type Section, short, target, term, valueOf, words } from '@/components/Plugins/Submodels/Lab/terms'
import { plans, readFrames, readParameters, readVariables } from '@/components/Plugins/Submodels/Lab/variables'
import { LAB_VIEWS, viewOf } from '@/components/Plugins/Submodels/Lab/views'
import aas from './fixtures/labSubmodels.json'

// The submodels as aas-model writes them (its examples/aas), without the parts no view reads.

const prop = (idShort: string, value: unknown): Element => ({ modelType: 'Property', idShort, value })
const group = (idShort: string, ...value: Element[]): Element => ({ modelType: 'SubmodelElementCollection', idShort, value })
const ref = (idShort: string, ...keys: string[]): Element => ({ modelType: 'ReferenceElement', idShort, value: { keys: keys.map(value => ({ value })) } })
const texts = (section?: Section): string[][] => (section?.rows ?? []).map(row => row.map(item => item.text))
const shown = (submodel: Element): Section[] => viewOf(submodel)!.read(submodel)

describe('names and values', () => {
  it('writes names as words and IRIs as their last telling part', () => {
    expect(words('MaxRejectRate')).toBe('Max reject rate')
    expect(words('PackMLState')).toBe('PackML state')
    expect(short('https://smartproductionlab.aau.dk/submodels/Variables/1/0')).toBe('Variables')
    expect(target({ keys: [{ value: 'urn:x' }, { value: 'PropertySet' }, { value: 'FillVolume' }, { value: 'Value' }] })).toBe('FillVolume')
    expect([1, 2, 3, 11, 12, 21, 113].map(count => nth(count))).toEqual(['1st', '2nd', '3rd', '11th', '12th', '21st', '113th'])
  })

  it('gives a range, an open one and a zero their unit', () => {
    const mm = { qualifiers: [{ type: 'Unit', value: 'mm' }] }
    expect(valueOf({ modelType: 'Range', min: '6.0', max: '30.0', ...mm })).toBe('6 – 30 mm')
    expect(valueOf({ modelType: 'Range', max: '30.0', ...mm })).toBe('≤ 30 mm')
    expect(valueOf({ modelType: 'Range', min: '0', max: '5', ...mm })).toBe('0 – 5 mm')
    expect(valueOf({ modelType: 'Property', value: 0, ...mm })).toBe('0 mm')
  })
})

describe('capabilities', () => {
  const [offered] = readCapabilityGroups(aas.capabilities)
  const filling = offered!.capabilities[0]!

  it('reads what the module offers, its limits and what it is made of', () => {
    expect(filling.name).toBe('Filling')
    expect(filling.realizedBy).toEqual(['Filling'])
    expect(filling.composedOf).toEqual(['Positioning', 'Dosing', 'Weighing'])
    expect(filling.properties.map(row => row.slice(0, 2).map(item => item.text))).toContainEqual(['Fill volume', '0.5 – 10 mL'])
  })

  it('writes its conditions, effects and outcomes out', () => {
    const rule = (label: string): string[] => filling.rules.find(item => item.label === label)!.lines
    expect(rule('Before it starts')).toEqual(['ContentVolume(Unit being filled) = 0'])
    expect(rule('All the while')).toContain('Landed(Shuttle holding it) = true')
    expect(rule('Changes at the end')).toContain('ContentVolume(Unit being filled) += Volume at the value set in the skill Filling')
    expect(rule('Changes at the end').find(line => line.startsWith('InTolerance (expected), if FillWeight'))).toBeDefined()
    expect(filling.duration).toBe('2 · (AxisOrigin − Mount − RimHeight + InsertDepth) / Speed + Volume / FlowRate + Weighing')
  })

  it('reads the constraints of an AAS from before the execution semantics', () => {
    const old = { submodelElements: [group('OfferedCapabilities', group('Capping', { modelType: 'Capability', idShort: 'Capability' }, group('CapabilityRelations', group('ConstraintSet',
      group('PreStoppered', prop('BasicConstraint', '= true'), prop('PropertyConditionalType', 'Pre'), group('ConstraintPropertyRelations', { modelType: 'RelationshipElement', second: { keys: [{ value: 'Stoppered' }, { value: 'Value' }] } }))))))] }
    expect(readCapabilityGroups(old)[0]!.capabilities[0]!.rules).toEqual([{ label: 'Before it starts', lines: ['Stoppered = true'] }])
  })
})

describe('terms', () => {
  it('writes a goal with its or and and', () => {
    const [section] = shown(aas.goal)
    expect(section!.rules!.find(rule => rule.label === 'At the end')!.lines[0]).toMatch(/^\(ContentVolume\(The unit\) = FillVolume and .+\) or Rejected\(The unit\) = true$/)
  })

  it('tells the tenth argument of a formula from the first', () => {
    const names = Array.from({ length: 11 }, (_, i) => ({ displayName: [{ language: 'en', text: `a${i}` }] }))
    expect(formula(group('Formula', prop('Text', '$1 + $10'), group('Arguments', ...names)))).toBe('a1 + a10')
  })

  it('writes a quantifier, a negation and a conditional effect', () => {
    const sem = (name: string): Element => ({ semanticId: { keys: [{ value: `https://smartproductionlab.aau.dk/execution/${name}/1/0` }] } })
    const landed = { ...group('Term_00', { ...group('Term_00', ref('Subject', 'x', 'Shuttle')), ...sem('Fluent'), supplementalSemanticIds: [{ keys: [{ value: 'https://x/Landed' }] }] }, prop('Term_01', 'true')), ...sem('Relation'), supplementalSemanticIds: [{ keys: [{ value: 'http://x/relation1#eq' }] }] }
    expect(term({ ...group('Term_00', landed), ...sem('Not') })).toBe('not (Landed(Shuttle) = true)')
    expect(term({ ...group('Term_00', ref('Variable', 'https://x/types/Shuttle'), group('Body', landed)), ...sem('ForAll') })).toBe('every Shuttle: Landed(Shuttle) = true')
    expect(lines(group('End', { ...group('Term_00', group('Condition', landed), group('Then', landed)), ...sem('When') }))).toEqual(['when Landed(Shuttle) = true: Landed(Shuttle) = true'])
  })
})

describe('variables', () => {
  it('puts the places of a module in the frame they go back to, turned with it', () => {
    const [plan] = plans(readFrames(aas.variables))
    expect(plan!.from).toBe('TableBase')
    expect(plan!.places.find(place => place.name === 'Fill')).toEqual({ name: 'Fill', x: 30, y: 600, yaw: 180 })
    const at = (name: string, relativeTo: string, x: number, y: number, yaw = 0) => ({ name, relativeTo, x, y, z: 0, roll: 0, pitch: 0, yaw })
    const turned = plans([at('Base', 'Table', 100, 0, 90), at('Tool', 'Base', 10, 0)])[0]!.places[1]!
    expect(turned.x).toBeCloseTo(100)
    expect(turned.y).toBeCloseTo(10)
  })

  it('leaves out places that go round in a circle', () => {
    const at = (name: string, relativeTo: string) => ({ name, relativeTo, x: 0, y: 0, z: 0, roll: 0, pitch: 0, yaw: 0 })
    expect(plans([at('A', 'B'), at('B', 'A')])).toEqual([])
  })

  it('puts a point in one row and numbers the members of a list', () => {
    const point = (x: number, y: number): Element => ({ modelType: 'SubmodelElementCollection', value: [prop('X', x), prop('Y', y)] })
    const lane: Element = { modelType: 'SubmodelElementList', idShort: 'LanePoints', value: [point(300, 60), point(300, 180)] }
    const speed = group('MaxSpeed', prop('Value', 1.5), prop('Unit', 'm/s'))
    const [values] = readParameters({ modelType: 'Submodel', idShort: 'Parameters', submodelElements: [lane, speed] })
    expect(texts(values)).toEqual([['Lane points / 1', 'X 300, Y 60'], ['Lane points / 2', 'X 300, Y 180'], ['Max speed', '1.5 m/s']])
  })

  it('lists its state and its series', () => {
    const sections = readVariables(aas.variables)
    expect(sections.map(section => section.title)).toEqual(['Places', 'What is known of its state', 'What is recorded over time'])
    expect(texts(sections[1])).toContainEqual(['PackML state', 'reference', 'PackMLExecute', 'FillingModule', 'PackMLState'])
  })
})

describe('interfaces', () => {
  it('reads values with what their numbers mean, and calls with their inputs', () => {
    const [opcua] = readInterfaces({ submodelElements: [group('interface_opcua', prop('title', 'Capping module'), group('EndpointMetadata', prop('base', 'opc.tcp://module:4840')), group('InteractionMetadata',
      group('properties', group('Module_State', prop('title', 'PackML state: 1 Clearing, 2 Stopped'), prop('type', 'integer'), prop('observable', 'true'), group('forms', prop('href', '/1:State')))),
      group('actions', group('Reset', prop('title', 'Reset the module'), group('input', prop('type', 'object'), group('properties', group('RD_1', prop('title', 'Session'), prop('type', 'string'))))))))] })
    expect(opcua).toMatchObject({ protocol: 'OPC UA', name: 'Capping module', base: 'opc.tcp://module:4840' })
    expect(texts(opcua!.sections[1])).toEqual([['PackML state', 'integer', 'read, subscribe', '1 Clearing, 2 Stopped', '/1:State']])
    expect(texts(opcua!.sections[2])[0]!.slice(0, 2)).toEqual(['Reset the module', 'Session: string'])
  })
})

describe('products, orders and batches', () => {
  it('reads the bill of process and what each process is asked for', () => {
    expect(texts(shown(aas.sequence)[1]).map(row => row[1])).toEqual(['Filling', 'Stoppering', 'Capping', 'Inspection'])
    expect(shown(aas.parameters)[0]).toMatchObject({ title: 'Filling', note: 'Planned to take 10 s; needs Filling' })
    expect(texts(shown(aas.parameters)[0])).toContainEqual(['Liquid', 'as much as Fill volume', 'material, incorporated'])
  })

  it('reads an order, its sampling, its history and its tasks', () => {
    const order = shown(aas.order)
    expect(order[1]!.facts).toContainEqual({ label: 'Rejects allowed', value: '20 %' })
    expect(texts(order[2])).toEqual([['1', 'Vial2mL', '10', 'planned from the product', 'every 3rd unit']])
    expect(texts(shown(aas.status)[1]).map(row => [row[0], row[2]])).toEqual([['Created', '1 s'], ['Planning', '2 s'], ['Checked', '5 min'], ['Scheduled', '']])
    const tasks = shown(aas.recipe)[1]!
    expect(tasks.shares).toEqual([{ label: 'Scheduled', count: 10, colour: 'grey' }])
    expect(texts(tasks).filter(row => row[3] === 'yes').map(row => row[0])).toEqual(['1', '4', '7', '10'])
  })

  it('puts the open deviations before the closed ones', () => {
    const record = (state: string, capability: string) => group('', prop('State', state), prop('RaisedAt', '2026-12-16T09:00:00Z'), group('Cause', prop('Capability', capability), prop('Check', 'Landed = true')))
    const sections = readDeviations({ submodelElements: [group('Records', record('Closed', 'Filling'), record('Open', 'Capping'))] })
    expect(sections.map(section => section.title)).toEqual(['Open: Capping failed (1 of 2)', 'Closed: Filling failed (2 of 2)'])
    expect(sections[0]!.rules![0]).toEqual({ label: 'What did not hold', lines: ['Landed = true'] })
  })

  it('shows an empty submodel of every kind as empty, without an error', () => {
    for (const [id, view] of Object.entries(LAB_VIEWS)) {
      const rows = view.read({ id, semanticId: { keys: [{ value: id }] } }).flatMap(section => section.rows ?? [])
      expect(rows, id).toEqual([])
    }
  })
})

it('draws rules as their labels and lines', () => {
  const text = mount(LabRules, { props: { rules: [{ label: 'Before it starts', lines: ['Stoppered = true'] }] } }).text()
  expect(text).toContain('Before it starts')
  expect(text).toContain('Stoppered = true')
})
