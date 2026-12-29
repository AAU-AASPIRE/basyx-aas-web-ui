import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { newProduct } from '../../src/pages/modules/Production/configure/model'
import { lineRequest } from '../../src/pages/modules/Production/simulation/agents'
import { labLine, lacks, parseLine } from '../../src/pages/modules/Production/simulation/engine/config'
import { run } from '../../src/pages/modules/Production/simulation/engine/run'
import { madeProduct } from '../../src/pages/modules/Production/simulation/product'
import { provideSimulation, type SimulationState } from '../../src/pages/modules/Production/simulation/useSimulation'

/** A product type with these steps, as the lab's AASs have them. */
function product (id: string, ...steps: string[]) {
  const property = (idShort: string, value: string) => ({ modelType: 'Property', idShort, value })
  return {
    shell: { id, idShort: 'TwoFills', assetInformation: { assetKind: 'Type', assetType: 'https://smartproductionlab.aau.dk/Product' } },
    submodels: [{ modelType: 'Submodel', id: `${id}/sequence`, idShort: 'ProductionSequence', submodelElements: [{ modelType: 'SubmodelElementList', idShort: 'Steps', value: steps.map((name, i) => ({
      modelType: 'SubmodelElementCollection', idShort: `Step_${i}`, value: [property('Kind', 'step'), property('Name', name), property('Order', String(i)),
        { modelType: 'SubmodelElementCollection', idShort: 'RequiredCapabilities', value: [{ modelType: 'SubmodelElementCollection', idShort: name, value: [] }] }],
    })).toReversed() }] }],
  }
}
const TWO = product('urn:two', 'Filling', 'Stoppering', 'Filling', 'Stoppering', 'Labelling', 'Inspection')
const overview = vi.fn(async () => ({ models: [TWO], failures: [], interfaces: {} }))
vi.mock('../../src/pages/modules/Production/configure/useRepository', () => ({ useRepository: () => ({ overview }) }))

describe('the product a line makes', () => {
  it('has its steps in their order, more than once where it has them so, and says what no module here does', () => {
    expect(madeProduct(TWO as never)).toEqual({ id: 'urn:two', name: 'TwoFills', recipe: ['filling', 'stoppering', 'filling', 'stoppering', 'inspection'], left: ['Labelling'] })
    expect(madeProduct(newProduct('vial', 'Vial', 'urn:vial')).recipe).toEqual(['filling', 'stoppering', 'capping', 'inspection'])
  })
  it('is asked of the services by its id, kept with the line, and run by the quick model', () => {
    const { recipe } = madeProduct(TWO as never)
    const line = { ...labLine(), vials: 2, product: { id: 'urn:two', name: 'TwoFills' }, recipe }
    expect(lineRequest(line)).toMatchObject({ product: 'urn:two', recipe })
    expect(lineRequest(labLine())).not.toHaveProperty('product')
    expect(parseLine(structuredClone(line))).toEqual(line)
    expect(parseLine({ ...line, product: 'urn:two' })).toBeUndefined()
    expect(lacks({ modules: [], recipe })).toEqual(['No module does filling', 'No module does stoppering', 'No module does inspection'])
    const made = run(line, 1, true)
    expect(made.ok).toBe(true)
    expect(made.log!.units[0]!.steps.map(step => step.kind)).toEqual(recipe)
  })
})

describe('the page\'s line', () => {
  let page: ReturnType<typeof mount>
  let simulation: SimulationState
  beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.stubGlobal('Worker', class {
      postMessage () {} terminate () {} addEventListener () {}
    })
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('not here')
    }))
    page = mount({ setup: () => {
      simulation = provideSimulation()
      return () => h('div')
    } })
    await flushPromises()
  })
  afterEach(() => {
    page.unmount()
    vi.unstubAllGlobals()
  })
  it('takes a product\'s steps, keeps them on another layout, and lets them be chosen again without it', async () => {
    await simulation.makes('urn:two')
    expect(simulation.line.value).toMatchObject({ product: { id: 'urn:two', name: 'TwoFills' }, recipe: ['filling', 'stoppering', 'filling', 'stoppering', 'inspection'] })
    expect(simulation.said.value.text).toContain('Labelling')
    simulation.use({ ...labLine(), ...simulation.making() })
    expect(simulation.line.value.product?.id).toBe('urn:two')
    await simulation.makes()
    expect(simulation.line.value.product).toBeUndefined()
    expect(simulation.line.value.recipe).toEqual(['filling', 'stoppering', 'inspection'])
  })
  it('stays as it is where the server has no such product', async () => {
    const before = simulation.line.value
    await simulation.makes('urn:none')
    expect(simulation.line.value).toBe(before)
    expect(simulation.said.value).toMatchObject({ wrong: true })
  })
})
