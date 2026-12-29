import type { AasElement } from '../Production/process/utils/sequenceModel'
import { readCapabilities } from '../Production/process/utils/capabilities'
import cartridge from './templates/Cartridge3mL.json'
import syringe from './templates/PrefilledSyringe1mL.json'
import vial from './templates/Vial2mL.json'
import { uuid } from './uuid'

export type Element = AasElement
/** An AAS and its submodels; ``partial``: only some submodels, or some of their elements, were read (never written back). */
export interface Model { shell: Element, submodels: Element[], partial?: boolean }
// JSON cloning also unwraps nested Vue proxies in AAS JSON documents.
// eslint-disable-next-line unicorn/prefer-structured-clone
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
export const children = (node?: Element): Element[] => node?.submodelElements ?? node?.statements ?? (Array.isArray(node?.value) ? node.value : [])
export const semantic = (node?: Element): string => node?.semanticId?.keys?.[0]?.value ?? ''
export const label = (node?: Element): string => node?.displayName?.find((item: Element) => item.language === 'en')?.text ?? node?.idShort ?? node?.id ?? ''
export const field = (node: Element | undefined, name: string): Element | undefined => children(node).find(item => item.idShort === name)
export const walk = (node?: Element): Element[] => node ? [node, ...children(node).flatMap(item => walk(item))] : []
export const submodel = (model: Model, name: string): Element | undefined => model.submodels.find(item => semantic(item).includes(`/${name}/`)) ?? model.submodels.find(item => item.idShort === name)
export const entry = (model: Model): Element | undefined => children(submodel(model, 'HierarchicalStructures')).find(item => item.modelType === 'Entity')
/** What an AAS is, from its shell alone (its asset type), so a section can load only the kinds it shows. */
export type ShellKind = 'Module' | 'Component' | 'System' | 'Product' | 'Process' | 'Order' | 'Other'
/** An asset type may name a kind below Module, System, Product or Process (aas-model's type hierarchy, e.g.
 * ``/Resource/Module/CappingModule``, ``/Resource/System/FillingLine``, ``/Product/VialProduct``): it is still that kind. A resource's
 * Type AAS (assetKind Type, e.g. CappingModuleType) is no module on a line, so it is Other. */
export function shellKind (shell?: Element): ShellKind {
  const type = String(shell?.assetInformation?.assetType ?? '')
  const below = (name: string) => type.endsWith(`/Resource/${name}`) || type.includes(`/Resource/${name}/`)
  const resource = (['Component', 'System', 'Module'] as const).find(name => below(name))
  if (resource) {
    return shell?.assetInformation?.assetKind === 'Type' ? 'Other' : resource
  }
  const found = (['Product', 'Process', 'ProductionOrder'] as const).find(name => type === name || type.endsWith(`/${name}`) || type.includes(`/${name}/`))
  return found === 'ProductionOrder' ? 'Order' : found ?? 'Other'
}
export const kind = (model: Model): string => shellKind(model.shell)
export const asset = (model: Model): string => model.shell.assetInformation?.globalAssetId ?? ''
export const isProduct = (model: Model): boolean => Boolean(submodel(model, 'ProcessParameters'))
export const meanings = (node: Element): string[] => (node.supplementalSemanticIds ?? []).flatMap((ref: Element) => ref.keys?.map((key: Element) => key.value) ?? [])
export const hasMeaning = (node: Element, name: string): boolean => meanings(node).some(id => id.endsWith(`/${name}`))
export const offers = (model: Model) => model.submodels.flatMap(sm => readCapabilities(sm, model.shell.id)).filter(cap => cap.role === 'Offered')
export const families = [{ id: 'vial', name: 'Vial 2 mL' }, { id: 'syringe', name: 'Prefilled syringe 1 mL' }, { id: 'cartridge', name: 'Cartridge 3 mL' }]
const templates: Record<string, Element> = { vial, syringe, cartridge }
export function newProduct (family: string, name: string, id: string, reference?: Model): Model {
  if (!name.trim() || !id.trim() || !templates[family]) {
    throw new Error('Choose a family and enter a name and unique AAS identifier.')
  }
  const template = reference ? { assetAdministrationShells: [reference.shell], submodels: reference.submodels } : templates[family]!
  const shell = template.assetAdministrationShells[0]
  const encoded = btoa(String.fromCodePoint(...new TextEncoder().encode(id))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  // An asset's id is its AAS's id, as every asset's of the lab.
  const ids = new Map<string, string>([[shell.assetInformation.globalAssetId, id], [shell.id, id]])
  for (const sm of template.submodels) {
    ids.set(sm.id, semantic(sm).includes('/ProductionSequence/') ? `https://smartproductionlab.aau.dk/sm/process-plan/${encoded}` : `${id}/submodels/${sm.idShort}`)
  }
  function remap (value: any): any {
    if (typeof value === 'string') {
      return ids.get(value) ?? value
    }
    if (Array.isArray(value)) {
      return value.map(item => remap(item))
    }
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remap(item)])) : value
  }
  const model: Model = { shell: remap(shell), submodels: remap(template.submodels) }
  model.shell.idShort = `Product_${uuid().replaceAll('-', '')}`
  model.shell.displayName = [{ language: 'en', text: name.trim() }]
  const root = entry(model)
  if (root) {
    root.displayName = clone(model.shell.displayName)
  }
  const nameplate = submodel(model, 'Nameplate')
  const designation = field(nameplate, 'ModelNameOfProduct') ?? field(nameplate, 'ManufacturerProductDesignation') // 4.0, 3.0
  if (designation) {
    designation.value = clone(model.shell.displayName)
  }
  return model
}

export function newPart (type: string, name: string, quantity: string, unit: string): Element {
  if (!name.trim() || !quantity.trim() || !Number.isFinite(Number(quantity)) || Number(quantity) < 0 || !unit.trim()) {
    throw new Error('Enter a name, a non-negative quantity and a unit.')
  }
  const ref = (value: string) => ({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value }] })
  return {
    modelType: 'Entity', entityType: 'CoManagedEntity',
    idShort: `${type.replaceAll(/\W/g, '') || 'Component'}_${uuid().replaceAll('-', '')}`,
    displayName: [{ language: 'en', text: name.trim() }],
    semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/Node/1/0'),
    statements: [
      { modelType: 'Property', idShort: 'Quantity', value: quantity, valueType: 'xs:double', semanticId: ref('https://smartproductionlab.aau.dk/semantics/Quantity') },
      { modelType: 'Property', idShort: 'QuantityUnit', value: unit.trim(), valueType: 'xs:string', semanticId: ref('https://smartproductionlab.aau.dk/semantics/QuantityUnit') },
    ],
  }
}

export function newSystem (name: string, id: string, table: Model): Model {
  if (!name.trim() || !id.trim() || !coordinate(table, 'TableBase') || !asset(table)) {
    throw new Error('Enter a name and identifier and select a planar table.')
  }
  const ref = (value: string) => ({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value }] })
  const hierarchyId = `${id}/submodels/HierarchicalStructures`
  const model: Model = {
    shell: { modelType: 'AssetAdministrationShell', id, idShort: `Line_${uuid().replaceAll('-', '')}`, displayName: [{ language: 'en', text: name.trim() }], assetInformation: { assetKind: 'Instance', assetType: 'https://smartproductionlab.aau.dk/Resource/System', globalAssetId: id }, submodels: [{ type: 'ModelReference', keys: [{ type: 'Submodel', value: hierarchyId }] }] },
    submodels: [{ modelType: 'Submodel', id: hierarchyId, idShort: 'HierarchicalStructures', kind: 'Instance', semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/1/1/Submodel'), submodelElements: [
      { modelType: 'Entity', idShort: 'EntryNode', entityType: 'SelfManagedEntity', globalAssetId: id, semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/EntryNode/1/0'), statements: [] },
      { modelType: 'Property', idShort: 'ArcheType', valueType: 'xs:string', value: 'OneDown', semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/ArcheType/1/0') },
    ] }],
  }
  addMember(model, table)
  return model
}

const LAB = 'https://smartproductionlab.aau.dk'
/** The planar table's AAS as modreg names it (aaspire-tools modreg/planar.py): registering the table
 * from its controller replaces a draft made here with the controller's full description. */
export const TABLE_AAS = { id: `${LAB}/aas/PlanarTable`, idShort: 'PlanarTable', asset: `${LAB}/aas/PlanarTable` }
/** A planar table's AAS for a line on a server that has none yet: its frame (TableBase), each
 * flyway's centre relative to it, and its Parameters (Columns, Rows, FlywaySize), as modreg writes
 * them. No skills or interfaces: those come from the controller when modreg registers the table. */
export function newTable (columns: number, rows: number, pitch: number): Model {
  if (![columns, rows].every(n => Number.isInteger(n) && n > 0 && n <= 20) || !(pitch > 0)) {
    throw new Error('A table needs 1 to 20 columns and rows of flyways and a flyway size above 0 mm.')
  }
  const { id, idShort, asset } = TABLE_AAS
  const ref = (value: string) => ({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value }] })
  const variables = `${id}/submodels/Variables`
  const base = { type: 'ModelReference', keys: [{ type: 'Submodel', value: variables }, ...['Measurements', 'Coordinates', 'TableBase'].map(value => ({ type: 'SubmodelElementCollection', value }))] }
  const axes = [['X', 'xframe'], ['Y', 'yframe'], ['Z', 'zframe'], ['Roll', 'rxframe'], ['Pitch', 'ryframe'], ['Yaw', 'rzframe']] as const
  const point = (name: string, meaning: string, x: number, y: number, description: string): Element => ({
    modelType: 'SubmodelElementCollection',
    idShort: name,
    description: [{ language: 'en', text: description }],
    semanticId: ref(`${LAB}/variables/Coordinate/1/0`),
    supplementalSemanticIds: [ref(`${LAB}/semantics/${meaning}`)],
    value: [
      ...axes.map(([axis, frame]) => ({ modelType: 'Property', idShort: axis, valueType: 'xs:double', value: String(axis === 'X' ? x : (axis === 'Y' ? y : 0)), semanticId: ref(`https://admin-shell.io/idta/cds/${frame}/1`) })),
      ...(name === 'TableBase' ? [] : [{ modelType: 'ReferenceElement', idShort: 'RelativeTo', semanticId: ref(`${LAB}/variables/Coordinate/RelativeTo/1/0`), value: base }]),
    ],
  })
  const cells = Array.from({ length: columns * rows }, (_, i) => ({ column: i % columns, row: Math.floor(i / columns) }))
  const parameter = (name: string, valueType: string, value: number, unit: string, description: string): Element => ({
    modelType: 'SubmodelElementCollection',
    idShort: name,
    description: [{ language: 'en', text: description }],
    value: [{ modelType: 'Property', idShort: 'Value', valueType, value: String(value) }, ...(unit ? [{ modelType: 'Property', idShort: 'Unit', valueType: 'xs:string', value: unit }] : [])],
  })
  const submodels: Element[] = [
    { modelType: 'Submodel', id: variables, idShort: 'Variables', kind: 'Instance', semanticId: ref(`${LAB}/submodels/Variables/1/0`), submodelElements: [
      { modelType: 'SubmodelElementCollection', idShort: 'Measurements', semanticId: ref(`${LAB}/variables/Measurements/1/0`), value: [
        { modelType: 'SubmodelElementCollection', idShort: 'Coordinates', semanticId: ref(`${LAB}/variables/Coordinates/1/0`), value: [
          point('TableBase', 'TableBase', 0, 0, 'The corner of the table the shuttles\' positions are measured from'),
          ...cells.map(({ column, row }) => point(`Flyway_${column}_${row}`, 'Flyway', (column + 0.5) * pitch, (row + 0.5) * pitch, `The centre of the flyway in column ${column}, row ${row}`)),
        ] },
      ] },
    ] },
    { modelType: 'Submodel', id: `${id}/submodels/Parameters`, idShort: 'Parameters', kind: 'Instance', semanticId: ref(`${LAB}/ARSO/Parameters/1/0/Submodel`), submodelElements: [
      parameter('Columns', 'xs:int', columns, '', 'Flyway positions along the table\'s X axis (a position may hold none)'),
      parameter('Rows', 'xs:int', rows, '', 'Flyway positions along the table\'s Y axis (a position may hold none)'),
      parameter('FlywaySize', 'xs:double', pitch, 'mm', 'A flyway\'s side'),
    ] },
    { modelType: 'Submodel', id: `${id}/submodels/HierarchicalStructures`, idShort: 'HierarchicalStructures', kind: 'Instance', semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/1/1/Submodel'), submodelElements: [
      { modelType: 'Entity', idShort: 'EntryNode', entityType: 'SelfManagedEntity', globalAssetId: asset, semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/EntryNode/1/0'), statements: cells.map(({ column, row }) => ({
        modelType: 'Entity', idShort: `Flyway_${column}_${row}`, entityType: 'CoManagedEntity', description: [{ language: 'en', text: `Flyway in column ${column}, row ${row}` }], supplementalSemanticIds: [ref(`${LAB}/semantics/Flyway`)], semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/Node/1/0'), statements: [],
      })) },
      { modelType: 'Property', idShort: 'ArcheType', valueType: 'xs:string', value: 'OneDown', semanticId: ref('https://admin-shell.io/idta/HierarchicalStructures/ArcheType/1/0') },
    ] },
  ]
  return {
    shell: { modelType: 'AssetAdministrationShell', id, idShort, displayName: [{ language: 'en', text: 'Planar table' }], assetInformation: { assetKind: 'Instance', assetType: `${LAB}/Resource/Module`, globalAssetId: asset }, submodels: submodels.map(sm => ({ type: 'ModelReference', keys: [{ type: 'Submodel', value: sm.id }] })) },
    submodels,
  }
}

export interface Part { node: Element, path: string[], depth: number }
export function parts (model: Model): Part[] {
  function visit (node: Element, path: string[], depth: number): Part[] {
    return children(node).filter(item => item.modelType === 'Entity').flatMap(item => {
      const next = [...path, item.idShort]
      return [{ node: item, path: next, depth }, ...visit(item, next, depth + 1)]
    })
  }
  const root = entry(model)
  return root ? visit(root, [root.idShort], 0) : []
}
// Stored component order follows assembly from base to closure. Render top-to-bottom
// in reverse, without rewriting the bill of material or production recipe.
export const assemblyParts = (model: Model): Part[] => parts(model).toReversed()

/** Remove a component subtree and its known material uses, without leaving dangling references. */
export function removePart (model: Model, path: string[]): Model {
  const next = clone(model)
  const hierarchy = submodel(next, 'HierarchicalStructures')
  const target = parts(next).find(part => canonical(part.path) === canonical(path))
  if (!target || !hierarchy) {
    throw new Error('The component no longer exists. Reopen the product.')
  }
  const removed = new Set(walk(target.node))
  const pointsToRemoved = (ref?: Element) => removed.has(resolve(next, ref)!)
  // Only process material uses and hierarchy relationships are safe to remove automatically.
  for (const bom of walk(submodel(next, 'ProcessParameters')).filter(node => node.idShort === 'ProcessBoM')) {
    for (const use of children(bom)) {
      if (use.modelType === 'SubmodelElementCollection' && pointsToRemoved(field(use, 'MaterialReference')?.value)) {
        for (const node of walk(use)) {
          removed.add(node)
        }
      }
    }
  }
  for (const node of walk(hierarchy)) {
    if (node.modelType === 'RelationshipElement' && (pointsToRemoved(node.first) || pointsToRemoved(node.second))) {
      removed.add(node)
    }
  }
  const references: { ref: Element, target: Element }[] = []
  function inspect (value: any) {
    if (!value || typeof value !== 'object' || removed.has(value)) {
      return
    }
    if (value.type === 'ModelReference') {
      const target = resolve(next, value)
      if (target) {
        references.push({ ref: value, target })
      }
    }
    for (const child of Object.values(value)) {
      inspect(child)
    }
  }
  inspect(next)
  if (references.some(reference => removed.has(reference.target))) {
    throw new Error('This component has other AAS references. Update those references before deleting it.')
  }
  function prune (node: Element) {
    const members = children(node)
    for (let i = members.length - 1; i >= 0; i--) {
      if (removed.has(members[i]!)) {
        members.splice(i, 1)
      } else {
        prune(members[i]!)
      }
    }
  }
  for (const sm of next.submodels) {
    prune(sm)
  }
  return next
}

export function shape (part: Part, _model: Model): string {
  const name = `${part.node.idShort} ${label(part.node)}`.toLowerCase()
  if (/liquid/.test(name)) {
    return 'liquid'
  }
  if (/stopper|piston/.test(name)) {
    return 'stopper'
  }
  if (/cap/.test(name)) {
    return 'cap'
  }
  if (/barrel|syringe/.test(name)) {
    return 'syringe'
  }
  if (/cartridge/.test(name)) {
    return 'cartridge'
  }
  if (/vial/.test(name)) {
    return 'vial'
  }
  return 'generic'
}
export const properties = (model: Model): Element[] => walk(submodel(model, 'ProcessParameters')).filter(node => node.modelType === 'Property' && node.value !== undefined)
export function resolve (model: Model, reference?: Element): Element | undefined {
  const keys = reference?.keys ?? []
  let node = model.submodels.find(sm => sm.id === keys[0]?.value)
  for (const key of keys.slice(1)) {
    node = field(node, key.value)
  }
  return node
}
export function setParameter (model: Model, node: Element, next: string): void {
  const meaning = semantic(node)
  if (/double|float|decimal|integer|int$/.test(node.valueType ?? '') && (!next.trim() || !Number.isFinite(Number(next)))) {
    throw new Error('Enter a finite numeric value.')
  }
  node.value = next
  // The same product fact can be used by multiple processes and required capabilities.
  if (meaning.startsWith('https://smartproductionlab.aau.dk/semantics/')) {
    for (const item of [...properties(model), ...walk(submodel(model, 'CapabilityDescription'))]) {
      if (item.modelType === 'Property' && (semantic(item) === meaning || meanings(item).includes(meaning))) {
        item.value = next
      }
    }
    for (const use of walk(submodel(model, 'ProcessParameters'))) {
      const parameter = resolve(model, field(use, 'QuantityParameterReference')?.value)
      const material = resolve(model, field(use, 'MaterialReference')?.value)
      const quantity = field(material, 'Quantity')
      if (parameter && semantic(parameter) === meaning && quantity) {
        quantity.value = next
      }
    }
  }
}

export function coordinate (model: Model, meaning: string): { sm: Element, node: Element, path: string[] } | undefined {
  function find (node: Element, path: string[]): { node: Element, path: string[] } | undefined {
    if (hasMeaning(node, meaning)) {
      return { node, path }
    }
    for (const child of children(node)) {
      const found = find(child, [...path, child.idShort])
      if (found) {
        return found
      }
    }
  }
  const sm = submodel(model, 'Variables')
  const measurements = field(sm, 'Measurements')
  const coordinates = field(measurements, 'Coordinates')
  if (sm && measurements && coordinates) {
    const found = find(coordinates, [measurements.idShort, coordinates.idShort])
    if (found) {
      return { sm, ...found }
    }
  }
}
export function coordinateRef (model: Model, meaning: string): Element {
  const found = coordinate(model, meaning)
  if (!found) {
    throw new Error(`${label(model.shell)} has no ${meaning} coordinate.`)
  }
  return { type: 'ModelReference', keys: [{ type: 'Submodel', value: found.sm.id }, ...found.path.map(value => ({ type: 'SubmodelElementCollection', value }))] }
}
export interface Pose { x: number, y: number, yaw: number }
/** The mount of a shuttle that holds the unit at its centre. */
const CENTRED: Pose = { x: 0, y: 0, yaw: 0 }
/** The switch port a module is plugged into, as the lab's registration last found it (its Variables' Registration,
 * deploy/reconcile.py); empty when it is disconnected or nobody registers it. */
export function registeredPort (model: Model): string {
  const found = field(submodel(model, 'Variables'), 'Registration')
  return String(field(found, 'Connected')?.value) === 'true' ? String(field(found, 'Port')?.value ?? '') : ''
}
export function pose (model: Model, table: Model): Pose | undefined {
  const found = coordinate(model, 'ModuleBase')
  if (!found) {
    return
  }
  const relative = field(found.node, 'RelativeTo')?.value
  const target = coordinateRef(table, 'TableBase')
  if (canonical(relative?.keys) !== canonical(target.keys)) {
    return
  }
  const values = ['X', 'Y', 'Yaw'].map(name => Number(field(found.node, name)?.value))
  if (!values.every(value => Number.isFinite(value))) {
    return
  }
  return { x: values[0]!, y: values[1]!, yaw: values[2]! }
}
export function place (model: Model, table: Model, next: Pose): void {
  const found = coordinate(model, 'ModuleBase')
  if (!found || !Object.values(next).every(value => Number.isFinite(value))) {
    throw new Error('This resource needs a valid ModuleBase coordinate before it can be placed.')
  }
  const reference = coordinateRef(table, 'TableBase')
  const updates = Object.entries({ X: next.x, Y: next.y, Yaw: next.yaw }).map(([name, value]) => {
    const property = field(found.node, name)
    if (!property) {
      throw new Error(`ModuleBase is missing ${name}.`)
    }
    return { property, value: String(value) }
  })
  for (const update of updates) {
    update.property.value = update.value
  }
  const relative = field(found.node, 'RelativeTo')
  if (relative) {
    relative.value = reference
  } else {
    found.node.value.push({ modelType: 'ReferenceElement', idShort: 'RelativeTo', semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'https://smartproductionlab.aau.dk/variables/Coordinate/RelativeTo/1/0' }] }, value: reference })
  }
}
/** Whether a module is in its line's storage (its Parameters' Installation): its base still says where it stood last. */
export function inStorage (model: Model): boolean {
  const at = field(field(submodel(model, 'Parameters'), 'Installation'), 'Place')?.value
  return typeof at === 'string' && at.endsWith('#Measurements.Coordinates.Storage')
}
/** A module taken out of the line in the editor stands at none of its places any more. */
export function uninstall (model: Model, timestamp = new Date().toISOString()): void {
  const installation = field(submodel(model, 'Parameters'), 'Installation')
  for (const [name, value] of Object.entries({ Place: '', PlacedAt: timestamp, PlacedBy: '' })) {
    const property = field(installation, name)
    if (property) {
      property.value = value
    }
  }
}
/** Whether a module that can be moved was put where the line has no place for one: no changeover can be planned with it there. */
export function atNoPlace (model: Model): boolean {
  const place = field(field(submodel(model, 'Parameters'), 'Installation'), 'Place')
  return !!place && !place.value
}

/** A module moved in the editor also says at which of the line's places it is now (its Parameters' Installation, plan D85): the one with
 * the pose it was given, or none. Whoever plans a changeover goes by it. */
export function install (model: Model, line: Model, next: Pose, timestamp = new Date().toISOString()): void {
  const installation = field(submodel(model, 'Parameters'), 'Installation')
  const variables = submodel(line, 'Variables')
  if (!installation) {
    return
  }
  const same = (node: Element, name: string, value: number) => Math.abs(Number(field(node, name)?.value) - value) < 1
  const at = children(field(field(variables, 'Measurements'), 'Coordinates'))
    .find(node => hasMeaning(node, 'ModulePlace') && same(node, 'X', next.x) && same(node, 'Y', next.y) && same(node, 'Yaw', next.yaw))
  for (const [name, value] of Object.entries({ Place: at ? `${variables!.id}#Measurements.Coordinates.${at.idShort}` : '', PlacedAt: timestamp, PlacedBy: '' })) {
    const property = field(installation, name)
    if (property) {
      property.value = value
    }
  }
}
/** Where a table's shuttles hold the unit, from their centre (their Mount coordinate, mm and degrees): that of the
 * first of its shuttles among ``models``, their centre when none is there. */
export function shuttleMount (table: Model, models: Model[]): Pose {
  const shuttles = children(entry(table)).filter(node => node.entityType === 'SelfManagedEntity')
  const node = models.filter(model => shuttles.some(shuttle => isAsset(shuttle, model)))
    .map(model => coordinate(model, 'Mount')?.node)
    .find(Boolean)
  const value = (name: string) => Number(field(node, name)?.value ?? 0) || 0
  return { x: value('X'), y: value('Y'), yaw: value('Yaw') }
}
/** Where a shuttle's centre is while its mount is at a place (a place is where the unit is, and which way it faces). */
export function shuttleAt (place: Pose, mount: Pose): { x: number, y: number } {
  return inModule({ ...place, yaw: place.yaw - mount.yaw }, -mount.x, -mount.y)
}
/** A line's service point in its table's frame (mm): where a person puts a shuttle on the line or takes it out (the
 * ServicePoint coordinate of the line's AAS), as where the shuttle's centre then is; undefined when it has none
 * relative to this table. */
export function servicePoint (system: Model, table: Model, mount: Pose = CENTRED): { x: number, y: number } | undefined {
  const node = coordinate(system, 'ServicePoint')?.node
  if (!node || canonical(field(node, 'RelativeTo')?.value?.keys) !== canonical(coordinateRef(table, 'TableBase').keys)) {
    return
  }
  const [x, y] = [Number(field(node, 'X')?.value), Number(field(node, 'Y')?.value)]
  return Number.isFinite(x) && Number.isFinite(y) ? shuttleAt({ x, y, yaw: Number(field(node, 'Yaw')?.value ?? 0) || 0 }, mount) : undefined
}
/** The service point moved so that a shuttle there has its centre at (x, y); the way it faces stays. */
export function moveServicePoint (system: Model, x: number, y: number, mount: Pose = CENTRED): void {
  const node = coordinate(system, 'ServicePoint')?.node
  const [px, py] = [field(node, 'X'), field(node, 'Y')]
  if (!px || !py) {
    throw new Error('This line has no service point in its AAS.')
  }
  const yaw = Number(field(node, 'Yaw')?.value ?? 0) || 0
  const unit = inModule({ x, y, yaw: yaw - mount.yaw }, mount.x, mount.y)
  px.value = String(unit.x)
  py.value = String(unit.y)
}
/** Where a shuttle's centre is for a module's process, in the table's frame: from its processing points, its base and
 * where the shuttle holds the unit (without ``mount`` the points themselves, where the unit is). */
export function processingPoints (module: Model, base: Pose, mount: Pose = CENTRED): { x: number, y: number }[] {
  return walk(field(field(submodel(module, 'Variables'), 'Measurements'), 'Coordinates'))
    .filter(node => node.modelType === 'SubmodelElementCollection' && hasMeaning(node, 'ProcessingPoint'))
    .map(node => shuttleAt({ ...inModule(base, Number(field(node, 'X')?.value ?? 0), Number(field(node, 'Y')?.value ?? 0)), yaw: base.yaw + (Number(field(node, 'Yaw')?.value ?? 0) || 0) }, mount))
}
/** Whether a hierarchy's node is this AAS's asset: by its asset id, or by its AAS id, as aas-model's line names its
 * modules (a module described by its spec has an asset id of its own). */
export function isAsset (node: Element, model: Model): boolean {
  return Boolean(node.globalAssetId) && [asset(model), model.shell.id].includes(node.globalAssetId)
}
export function addMember (system: Model, module: Model): void {
  const root = entry(system)
  if (!root || !asset(module)) {
    throw new Error('The system needs a hierarchy and the module needs an asset identifier.')
  }
  if (children(root).some(node => isAsset(node, module))) {
    return
  }
  const idShort = `Module_${uuid().replaceAll('-', '')}`
  root.statements ??= []
  root.statements.push({ modelType: 'Entity', entityType: 'SelfManagedEntity', idShort, globalAssetId: asset(module), displayName: [{ language: 'en', text: label(module.shell) }], semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: 'https://admin-shell.io/idta/HierarchicalStructures/Node/1/0' }] }, statements: [] })
}
export function canonical (value: any): string {
  return JSON.stringify(value, (_key, item) => {
    if (item?.shell && Array.isArray(item.submodels)) {
      item = { ...item, submodels: item.submodels.toSorted((a: Element, b: Element) => a.id.localeCompare(b.id)) }
    }
    return item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).toSorted(([a], [b]) => a.localeCompare(b))) : item
  })
}

/** The table's frame as its PMC is set up (the table's Parameters: Columns, Rows, FlywaySize in mm),
 * which the planar side reports; the configurator only reads it. Undefined for a table without it. */
export function tableSize (table: Model): { columns: number, rows: number, flyway: number } | undefined {
  const value = (name: string) => Number(field(field(submodel(table, 'Parameters'), name), 'Value')?.value)
  const [columns, rows, flyway] = [value('Columns'), value('Rows'), value('FlywaySize')]
  return [columns, rows, flyway].every(v => Number.isFinite(v) && v > 0) && Number.isInteger(columns) && Number.isInteger(rows) ? { columns, rows, flyway } : undefined
}
/** The flyways' centres (the table's measured Flyway coordinates) in the table's frame. A position of
 * the frame without a flyway is a hole. Without the frame, it is taken to end at the outermost flyways. */
export function tableGeometry (table: Model) {
  const cells = walk(field(field(submodel(table, 'Variables'), 'Measurements'), 'Coordinates')).filter(node => hasMeaning(node, 'Flyway') && node.modelType === 'SubmodelElementCollection').map(node => ({ x: Number(field(node, 'X')?.value), y: Number(field(node, 'Y')?.value) }))
  if (cells.length === 0 || cells.some(cell => !Number.isFinite(cell.x) || !Number.isFinite(cell.y))) {
    return
  }
  const size = tableSize(table)
  const pitch = size?.flyway ?? Math.min(...cells.flatMap(cell => [cell.x, cell.y]).filter(value => value > 0)) * 2
  if (!(pitch > 0) || cells.some(cell => [cell.x, cell.y].some(value => Math.abs(value / pitch - 0.5 - Math.round(value / pitch - 0.5)) > 0.001))) {
    return
  }
  const columns = size?.columns ?? Math.round(Math.max(...cells.map(cell => cell.x)) / pitch + 0.5)
  const rows = size?.rows ?? Math.round(Math.max(...cells.map(cell => cell.y)) / pitch + 0.5)
  if (cells.some(cell => cell.x > columns * pitch || cell.y > rows * pitch)) {
    return
  }
  return { cells, pitch, columns, rows, width: columns * pitch, height: rows * pitch, measured: Boolean(size) }
}
/** The table for routing: its frame, the slots one xbot wide (two by two per flyway) and which positions hold a flyway. */
export function tableFrame (table: Model) {
  const g = tableGeometry(table)
  return g && { columns: g.columns, rows: g.rows, flyway: g.pitch, slot: g.pitch / 2, flyways: new Set(g.cells.map(cell => `${Math.floor(cell.x / g.pitch)},${Math.floor(cell.y / g.pitch)}`)) }
}
/** Where on the table's edge a module's front would meet it near (x, y): the front's middle and heading (moduleBase gives its base). */
export function perimeterPose (x: number, y: number, width: number, height: number, pitch: number): Pose | undefined {
  if (x > 0 && x < width && y > 0 && y < height) {
    return
  }
  if (x < -pitch || x > width + pitch || y < -pitch || y > height + pitch) {
    return
  }
  const snap = (value: number, max: number) => Math.max(pitch / 2, Math.min(max - pitch / 2, Math.round(value / (pitch / 4)) * pitch / 4))
  if (y >= height && x >= 0 && x <= width) {
    return { x: snap(x, width), y: height, yaw: 180 }
  }
  if (y <= 0 && x >= 0 && x <= width) {
    return { x: snap(x, width), y: 0, yaw: 0 }
  }
  if (x <= 0 && y >= 0 && y <= height) {
    return { x: 0, y: snap(y, height), yaw: -90 }
  }
  if (x >= width && y >= 0 && y <= height) {
    return { x: width, y: snap(y, height), yaw: 90 }
  }
}
/** A point (u, v) of a module's frame (X to its right, Y towards the table) in the table's, for a frame at ``p``. */
export function inModule (p: Pose, u: number, v: number): { x: number, y: number } {
  const radians = p.yaw * Math.PI / 180
  const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0
  return { x: round(p.x + u * Math.cos(radians) - v * Math.sin(radians)), y: round(p.y + u * Math.sin(radians) + v * Math.cos(radians)) }
}
/** A module's base from the middle of its front on the table's edge (a perimeter pose): its back right corner, seen from
 * the module towards the table, turned with the module so that X points towards the table and Y to its left; its points
 * are translations from it (since 15 Dec 2026; deploy's register.py and aseptic-line's example_line agree). The module
 * is one flyway (``pitch``) wide and deep. */
export function moduleBase (front: Pose, pitch: number): Pose {
  const yaw = (front.yaw + 90 + 360) % 360
  return { ...inModule(front, pitch / 2, -pitch), yaw: yaw > 180 ? yaw - 360 : yaw }
}
/** The middle of a module's footprint, from its base (X towards the table, Y to the module's left). */
export function moduleCenter (base: Pose, pitch: number): { x: number, y: number } {
  return inModule(base, pitch / 2, pitch / 2)
}
export type Corner = 'southwest' | 'southeast' | 'northwest' | 'northeast'
/** The bases a module can have in the square outside one of the table's corners: facing along one edge or the other. */
export function cornerBases (corner: Corner, width: number, height: number, pitch: number): Pose[] {
  const [south, west] = [corner.startsWith('south'), corner.endsWith('west')]
  const x = west ? -pitch / 2 : width + pitch / 2
  const y = south ? -pitch / 2 : height + pitch / 2
  return [
    moduleBase({ x, y: south ? 0 : height, yaw: south ? 0 : 180 }, pitch),
    moduleBase({ x: west ? 0 : width, y, yaw: west ? -90 : 90 }, pitch),
  ]
}
/** Whether a module belongs in a corner of the table: a shuttle stands for it beside its square, not in front of it (a
 * robot reaches the flyway next to its corner). Every other module stands along an edge. */
export function cornerModule (module: Model, pitch: number): boolean {
  return processingPoints(module, { x: 0, y: 0, yaw: 0 }).some(p => p.y < 0 || p.y > pitch)
}
/** The way a module stands in a corner: the one of its bases there from which its processing points lie on the table
 * (a robot's module reaches a flyway from the corner). */
export function cornerBase (module: Model | undefined, corner: Corner, width: number, height: number, pitch: number): Pose {
  const bases = cornerBases(corner, width, height, pitch)
  const reaches = (base: Pose) => {
    const points = module ? processingPoints(module, base) : []
    return points.length > 0 && points.every(p => p.x > 0 && p.x < width && p.y > 0 && p.y < height)
  }
  return bases.find(base => reaches(base)) ?? bases[0]!
}
export type Side = 'west' | 'east' | 'south' | 'north'
/** The side of the table (``width`` by ``height``) a module stands on, from its base: where its middle is. */
export function moduleSide (base: Pose, pitch: number, width: number, height: number): Side {
  const { x, y } = moduleCenter(base, pitch)
  if (x < 0) {
    return 'west'
  }
  if (x > width) {
    return 'east'
  }
  return y > height ? 'north' : 'south'
}
/** The middle of a module's front, where it meets the table's edge, and which way it faces (a perimeter pose), from its base. */
export function moduleFront (base: Pose, pitch: number): Pose {
  const yaw = (base.yaw - 90 + 360) % 360
  return { ...inModule(base, pitch, pitch / 2), yaw: yaw > 180 ? yaw - 360 : yaw }
}
