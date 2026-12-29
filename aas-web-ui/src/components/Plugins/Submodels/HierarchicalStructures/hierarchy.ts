// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { useHierarchicalStructure_v1_xUtils } from '@/composables/AAS/SubmodelTemplates/HierarchicalStructures_v1_xUtils'
import { getSemanticIdValue } from '@/utils/AAS/SemanticIdUtils'

type Element = Record<string, any>

const TEMPLATE = 'https://admin-shell.io/idta/HierarchicalStructures'
export const HIERARCHY_SUBMODELS = [`${TEMPLATE}/1/1/Submodel`, `${TEMPLATE}/1/0/Submodel`]

/** A node of a bill of materials: what an asset is made of, or what it is a part of. */
export interface HierarchyPart {
  /** The node's idShort: its name in the 3D model of the asset it is a part of. */
  name: string
  title: string
  about: string
  /** Its asset; empty where the node is co-managed, which has no AAS. */
  assetId: string
  /** How many there are of it, where the hierarchy states it (BulkCount). */
  count: string
  /** The nodes below it in the same submodel (a hierarchy of the archetype Full). */
  parts: HierarchyPart[]
  /** The submodel with its own hierarchy, where the node says it is the same asset (SameAs). */
  submodelId: string
}

/** What one Hierarchical Structures submodel says of its asset. */
export interface Hierarchy {
  assetId: string
  archetype: string
  parts: HierarchyPart[]
  above: HierarchyPart[]
}

const { extractChildEntities, findEntryNode, findRelationshipLabelForChild } = useHierarchicalStructure_v1_xUtils()

/** "PowerSupply12V" as "Power Supply 12V", "AAUFillingLine" as "AAU Filling Line", "Flyway_1_2" as "Flyway 1 2". */
export function readable (name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z\d])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim()
}

function english (texts: unknown): string {
  const all = Array.isArray(texts) ? texts as { language?: string, text?: string }[] : []
  return (all.find(text => text.language?.startsWith('en')) ?? all[0])?.text ?? ''
}

/** Not the template's own sentence about nodes, which many tools leave in. */
function aboutThis (text: string): string {
  return text.startsWith('Can be a Co-managed or Self-managed entity') ? '' : text
}

function partOf (entity: Element, submodelId: string): HierarchyPart {
  const statements: Element[] = entity.statements ?? []
  const meant = (kind: string) => statements.find(item => getSemanticIdValue(item)?.startsWith(`${TEMPLATE}/${kind}/`))
  const same = [meant('SameAs')?.first, meant('SameAs')?.second].map(end => String(end?.keys?.[0]?.value ?? ''))
  return {
    name: String(entity.idShort ?? ''),
    title: english(entity.displayName) || readable(String(entity.idShort ?? '')),
    about: aboutThis(english(entity.description)),
    assetId: String(entity.globalAssetId ?? ''),
    count: String(meant('BulkCount')?.value ?? ''),
    parts: extractChildEntities(entity).map(child => partOf(child, submodelId)),
    submodelId: same.find(id => id && id !== submodelId) ?? '',
  }
}

/** The hierarchy a submodel states, or null where it has no entry node. What is above the asset is told from what is below it by the
 * relationship to it, and by the archetype where there is none. */
export function readHierarchy (submodel: Element | null | undefined): Hierarchy | null {
  const entry = submodel ? findEntryNode(submodel) as Element | undefined : undefined
  if (!submodel || !entry) {
    return null
  }
  const archetype = String((submodel.submodelElements as Element[]).find(item => getSemanticIdValue(item)?.startsWith(`${TEMPLATE}/ArcheType/`))?.value ?? '')
  const parts: HierarchyPart[] = [], above: HierarchyPart[] = []
  for (const entity of extractChildEntities(entry)) {
    const relation = findRelationshipLabelForChild(entry, entity)
    const up = relation ? relation === 'IsPartOf' : archetype === 'OneUp'
    ;(up ? above : parts).push(partOf(entity, String(submodel.id ?? '')))
  }
  return { assetId: String(entry.globalAssetId ?? ''), archetype, parts, above }
}
