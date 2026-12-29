// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest'
import { readable, readHierarchy } from '@/components/Plugins/Submodels/HierarchicalStructures/hierarchy'
import { asset, structure } from './submodels'

describe('readable', () => {
  it.each([
    ['PowerSupply12V', 'Power Supply 12V'],
    ['AAUFillingLine', 'AAU Filling Line'],
    ['Flyway_1_2', 'Flyway 1 2'],
    ['Pump', 'Pump'],
  ])('%s as %s', (name, words) => expect(readable(name)).toBe(words))
})

describe('readHierarchy', () => {
  it('reads what an asset is made of', () => {
    const found = readHierarchy(structure('Module', 'OneDown', [
      { name: 'PowerSupply12V', title: 'Power supply, 12 V', about: 'It feeds the driver.', same: 'urn:supply:bom' },
      { name: 'Latch', count: 4 },
      { name: 'Screws', managed: false, about: 'Can be a Co-managed or Self-managed entity that ...' },
    ]))!
    expect([found.assetId, found.archetype, found.above]).toEqual([asset('Module'), 'OneDown', []])
    expect(found.parts).toEqual([
      { name: 'PowerSupply12V', title: 'Power supply, 12 V', about: 'It feeds the driver.', assetId: asset('PowerSupply12V'), count: '', parts: [], submodelId: 'urn:supply:bom' },
      { name: 'Latch', title: 'Latch', about: '', assetId: asset('Latch'), count: '4', parts: [], submodelId: '' },
      { name: 'Screws', title: 'Screws', about: '', assetId: '', count: '', parts: [], submodelId: '' },
    ])
  })

  it('reads what an asset is a part of', () => {
    const found = readHierarchy(structure('Pump', 'OneUp', [{ name: 'Module' }]))!
    expect(found.parts).toEqual([])
    expect(found.above.map(part => part.assetId)).toEqual([asset('Module')])
  })

  it('goes by the archetype where no relationship says which way it is', () => {
    expect(readHierarchy(structure('Pump', 'OneUp', [{ name: 'Module', relation: '' }]))!.above).toHaveLength(1)
    expect(readHierarchy(structure('Module', 'OneDown', [{ name: 'Pump', relation: '' }]))!.parts).toHaveLength(1)
  })

  it('reads all levels of a full hierarchy', () => {
    const [box] = readHierarchy(structure('Module', 'Full', [{ name: 'Box', nodes: [{ name: 'Rail', count: 2 }] }]))!.parts
    expect(box!.parts.map(part => [part.name, part.count])).toEqual([['Rail', '2']])
  })

  it('is null without an entry node', () => {
    expect([readHierarchy(null), readHierarchy({ submodelElements: [] })]).toEqual([null, null])
  })
})
