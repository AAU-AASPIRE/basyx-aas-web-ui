// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { useCadParts } from '@/utils/AAS/CadParts'

function piece (part?: string, more: Record<string, unknown> = {}): Mesh {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  if (part) {
    mesh.userData = { part, ...more }
  }
  return mesh
}

/** A module: a cover, a box with a cover of its own and a supply in it, and something without a name. */
function module () {
  const model = new Group(), box = new Group()
  const cover = piece('Enclosure', { label: 'Enclosure, upper part', cover: true }), door = piece('Door', { cover: true }), supply = piece('PowerSupply'), screw = piece()
  box.userData = { part: 'ElectricalBox', label: 'Electrical box' }
  box.add(door, supply)
  model.add(cover, box, screw)
  return { model, cover, door, supply, screw }
}

const opacity = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).opacity

describe('useCadParts', () => {
  it('reads the named parts, what they belong to and which cover something', () => {
    expect(useCadParts(module().model).parts).toEqual([
      { name: 'Enclosure', label: 'Enclosure, upper part', cover: true, of: '' },
      { name: 'ElectricalBox', label: 'Electrical box', cover: false, of: '' },
      { name: 'Door', label: 'Door', cover: true, of: 'ElectricalBox' },
      { name: 'PowerSupply', label: 'PowerSupply', cover: false, of: 'ElectricalBox' },
    ])
  })

  it('has no parts where a model names none', () => {
    const model = new Group()
    model.add(piece())
    expect(useCadParts(model).parts).toEqual([])
  })

  it('looks through the covers and back', () => {
    const { model, cover, door, supply, screw } = module()
    const solid = cover.material
    const { show } = useCadParts(model)
    show(true)
    expect([cover, door].map(mesh => opacity(mesh) < 0.5)).toEqual([true, true])
    expect([supply, screw].map(mesh => opacity(mesh))).toEqual([1, 1])
    show(false)
    expect(cover.material).toBe(solid)
    expect(opacity(cover)).toBe(1)
  })

  it('shows one part with all that is in it, covers or not', () => {
    const { model, cover, door, supply, screw } = module()
    const { show } = useCadParts(model)
    show(true, 'ElectricalBox')
    expect([door, supply].map(mesh => opacity(mesh))).toEqual([1, 1])
    expect([cover, screw].map(mesh => opacity(mesh) < 0.5)).toEqual([true, true])
  })

  it('shows everything where the model has no part of that name', () => {
    const { model, cover, supply } = module()
    const { show } = useCadParts(model)
    show(false, 'Pump')
    expect([cover, supply].map(mesh => opacity(mesh))).toEqual([1, 1])
  })

  it('disposes what it made and gives the model its own materials back', () => {
    const { model, cover } = module()
    const solid = cover.material
    const { show, dispose } = useCadParts(model)
    show(true)
    const disposed = vi.spyOn(cover.material as MeshStandardMaterial, 'dispose')
    dispose()
    expect(disposed).toHaveBeenCalledOnce()
    expect(cover.material).toBe(solid)
  })
})
