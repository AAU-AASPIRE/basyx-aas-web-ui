// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

const TEMPLATE = 'https://admin-shell.io/idta/HierarchicalStructures'
export const asset = (name: string) => `https://example.org/assets/${name}`

const means = (kind: string) => ({ type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `${TEMPLATE}/${kind}/1/0` }] })
const to = (submodel: string, ...path: string[]) => ({ type: 'ModelReference', keys: [{ type: 'Submodel', value: submodel }, ...path.map(value => ({ type: 'Entity', value }))] })
const relation = (idShort: string, kind: string, first: unknown, second: unknown) => ({ modelType: 'RelationshipElement', idShort, semanticId: means(kind), first, second })

export interface Node { name: string, count?: number, same?: string, managed?: boolean, title?: string, about?: string, nodes?: Node[], relation?: string }

/** A Hierarchical Structures submodel (IDTA 02011) of an asset with these nodes. */
export function structure (name: string, archetype: string, nodes: Node[]): Record<string, any> {
  const id = `${asset(name)}/bom`
  const entity = (node: Node, path: string[]): Record<string, any> => ({
    modelType: 'Entity',
    idShort: node.name,
    semanticId: means('Node'),
    entityType: node.managed === false ? 'CoManagedEntity' : 'SelfManagedEntity',
    ...(node.managed === false ? {} : { globalAssetId: asset(node.name) }),
    ...(node.title ? { displayName: [{ language: 'de', text: 'Teil' }, { language: 'en', text: node.title }] } : {}),
    ...(node.about ? { description: [{ language: 'en', text: node.about }] } : {}),
    statements: [
      ...(node.count ? [{ modelType: 'Property', idShort: 'BulkCount', semanticId: means('BulkCount'), valueType: 'xs:unsignedLong', value: String(node.count) }] : []),
      ...(node.same ? [relation('SameAs', 'SameAs', to(id, ...path, node.name), to(node.same, 'EntryNode'))] : []),
      ...(node.nodes ?? []).map(child => entity(child, [...path, node.name])),
    ],
  })
  return {
    modelType: 'Submodel',
    id,
    idShort: 'HierarchicalStructures',
    semanticId: { type: 'ExternalReference', keys: [{ type: 'GlobalReference', value: `${TEMPLATE}/1/1/Submodel` }] },
    submodelElements: [
      {
        modelType: 'Entity',
        idShort: 'EntryNode',
        semanticId: means('EntryNode'),
        entityType: 'SelfManagedEntity',
        globalAssetId: asset(name),
        statements: [
          ...nodes.map(node => entity(node, ['EntryNode'])),
          ...nodes.filter(node => node.relation !== '').map((node, index) => relation(`Relation${index}`, node.relation ?? (archetype === 'OneUp' ? 'IsPartOf' : 'HasPart'), to(id, 'EntryNode'), to(id, 'EntryNode', node.name))),
        ],
      },
      { modelType: 'Property', idShort: 'ArcheType', semanticId: means('ArcheType'), valueType: 'xs:string', value: archetype },
    ],
  }
}
