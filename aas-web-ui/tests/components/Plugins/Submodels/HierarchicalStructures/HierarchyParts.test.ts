// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readHierarchy } from '@/components/Plugins/Submodels/HierarchicalStructures/hierarchy'
import HierarchyParts from '@/components/Plugins/Submodels/HierarchicalStructures/HierarchyParts.vue'
import { asset, structure } from './submodels'

const server = vi.hoisted(() => ({ hierarchies: {} as Record<string, any>, models: {} as Record<string, any>, namedBy: [] as string[], close: vi.fn() }))
vi.mock('@/components/Plugins/Submodels/HierarchicalStructures/useHierarchySource', () => ({
  useHierarchySource: () => ({
    hierarchyOf: async (part: { assetId: string }) => server.hierarchies[part.assetId] ?? null,
    pictureOf: async () => '',
    modelOf: async (assetId: string) => server.models[assetId] ?? null,
    namedBy: async () => server.namedBy,
    close: server.close,
  }),
}))

const slot = { template: '<div><slot /></div>' }
const button = { props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' }
const global = {
  stubs: {
    'v-icon': true,
    'v-spacer': true,
    'v-divider': true,
    'v-tooltip': true,
    'v-skeleton-loader': true,
    'v-sheet': slot,
    'v-chip': button,
    'v-btn': button,
    'v-btn-group': slot,
    'v-card': { template: '<article><slot /></article>' },
    'v-empty-state': { props: ['text'], template: '<p>{{ text }}</p>' },
    'HierarchyPicture': true,
    'CADPreview': { name: 'CADPreview', props: ['submodelElementData', 'fill', 'inside', 'part'], emits: ['parts', 'error'], template: '<div data-test="cad" />' },
  },
}

const line = structure('Line', 'OneDown', [{ name: 'FillingModule', same: 'urn:module:bom', title: 'Filling module' }, { name: 'Sign', about: 'The sign on the line.' }])
const cards = (view: VueWrapper) => view.findAll('article')
const texts = (view: VueWrapper) => cards(view).map(card => card.text())

async function open (submodel: Record<string, any>) {
  const view = mount(HierarchyParts, { props: { submodel }, global })
  await flushPromises()
  return view
}

beforeEach(() => {
  server.hierarchies = { [asset('FillingModule')]: readHierarchy(structure('FillingModule', 'OneDown', [{ name: 'Pump' }, { name: 'Latch', count: 4 }])) }
  server.models = {}
  server.namedBy = []
})

describe('HierarchyParts', () => {
  it('shows the parts and which of them have parts themselves', async () => {
    const [module, sign] = texts(await open(line))
    expect(module).toContain('Filling module')
    expect(module).toContain('Made of 2 parts')
    expect(sign).toContain('The sign on the line.')
    expect(sign).not.toContain('Made of')
  })

  it('goes down to what a part is made of and back', async () => {
    const view = await open(line)
    await cards(view)[0]!.trigger('click')
    await flushPromises()
    expect(texts(view).map(text => text.replaceAll(/\s+/g, ' '))).toEqual(['Pump', '× 4Latch'])
    await view.findAll('button').find(item => item.text() === 'Line')!.trigger('click')
    await flushPromises()
    expect(texts(view)[0]).toContain('Filling module')
  })

  it('opens the AAS of a part', async () => {
    const view = await open(line)
    await view.get('[aria-label="Open the AAS of Sign"]').trigger('click')
    expect(view.emitted('open')).toEqual([[asset('Sign')]])
    expect(cards(view)).toHaveLength(2) // and stays where it is
  })

  it('says of what an asset without parts is a part', async () => {
    const view = await open(structure('Pump', 'OneUp', [{ name: 'FillingModule' }]))
    expect(view.text()).toContain('names nothing below it')
    await view.findAll('button').find(item => item.text() === 'Filling Module')!.trigger('click')
    expect(view.emitted('open')).toEqual([[asset('FillingModule')]])
  })

  it('finds out what an asset with parts is a part of when asked', async () => {
    server.namedBy = [asset('Line')]
    const view = await open(structure('FillingModule', 'OneDown', [{ name: 'Pump' }]))
    await view.findAll('button').find(item => item.text().includes('What is it a part of'))!.trigger('click')
    await flushPromises()
    expect(view.findAll('button').some(item => item.text() === 'Line')).toBe(true)
  })

  it('points a part out in the 3D model, and sees behind the covers', async () => {
    server.models = { [asset('Line')]: { modelType: 'File', value: '/line.glb' } }
    const view = await open(line)
    await view.get('[aria-label="Show in 3D"]').trigger('click')
    const cad = view.getComponent({ name: 'CADPreview' })
    expect(view.find('[aria-label="See inside"]').exists()).toBe(false)
    cad.vm.$emit('parts', [{ name: 'Sign', label: 'Sign', cover: true, of: '' }])
    await flushPromises()
    await view.get('[aria-label="See inside"]').trigger('click')
    expect(cad.props('inside')).toBe(true)

    await cards(view)[0]!.trigger('mouseenter') // the model does not have it
    expect(cad.props('part')).toBe('')
    await cards(view)[1]!.trigger('mouseenter')
    expect(cad.props('part')).toBe('Sign')
    await cards(view)[1]!.trigger('mouseleave')
    expect(cad.props('part')).toBe('')
    await cards(view)[1]!.trigger('click') // it stays shown, and the view where it is
    expect(cad.props('part')).toBe('Sign')
    expect(cards(view)).toHaveLength(2)
  })

  it('goes back to the picture where the model cannot be shown', async () => {
    server.models = { [asset('Line')]: { modelType: 'File', value: '/line.glb' } }
    const view = await open(line)
    await view.get('[aria-label="Show in 3D"]').trigger('click')
    view.getComponent({ name: 'CADPreview' }).vm.$emit('error')
    await flushPromises()
    expect(view.find('[data-test="cad"]').exists()).toBe(false)
    expect(view.find('[aria-label="Show in 3D"]').exists()).toBe(false)
  })

  it('lets go of the pictures when it is closed', async () => {
    (await open(line)).unmount()
    expect(server.close).toHaveBeenCalled()
  })
})
