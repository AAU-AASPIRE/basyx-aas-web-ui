import { jsonization } from '@aas-core-works/aas-core3.1-typescript'
import { describe, expect, it } from 'vitest'
import { clone, newProduct, submodel } from '../../src/pages/modules/Production/configure/model'
import { cancellable, cancelOrder, createOrder, orderDetails, orderError, releasable, releaseOrder } from '../../src/pages/modules/Production/configure/orders'

const product = newProduct('vial', 'Vial', 'urn:product')
const system = { shell: { id: 'urn:line' }, submodels: [{ modelType: 'Submodel', id: 'urn:line:composition', idShort: 'HierarchicalStructures' }] }
const input = { name: 'Vial run', quantity: '100', product, system }
describe('Production orders', () => {
  it('creates the original application order contract with saved model references', () => {
    const order = createOrder(input)
    expect(jsonization.assetAdministrationShellFromJsonable(order.shell as never).error).toBeNull()
    expect(jsonization.submodelFromJsonable(order.submodels[0] as never).error).toBeNull()
    expect(orderDetails(order)).toMatchObject({ name: 'Vial run', quantity: '100', status: 'Created', productId: 'urn:product', systemId: 'urn:line' })
    const info = submodel(order, 'OrderInformation')!
    expect(info.submodelElements.find((node: any) => node.idShort === 'ProductionSequence').value.keys[0].value).toBe(submodel(product, 'ProductionSequence')!.id)
    expect(orderDetails(createOrder({ ...input, quantity: '1e3' })).quantity).toBe('1000')
    expect(createOrder(input).shell.id).not.toBe(order.shell.id)
  })
  it('releases a created order only, as a copy with its status Released', () => {
    const order = createOrder(input)
    expect(releasable(order)).toBe(true)
    const released = releaseOrder(order)
    expect(orderDetails(released).status).toBe('Released')
    expect(orderDetails(order).status).toBe('Created')
    expect(releasable(released)).toBe(false)
    expect(() => releaseOrder(released)).toThrow('Only an order that is created')
  })
  it('releases an order again that was interrupted, not one in production', () => {
    const order = createOrder(input)
    const status = submodel(order, 'OrderInformation')!.submodelElements.find((node: any) => node.idShort === 'Status')
    status.value = 'InProduction'
    expect(releasable(order)).toBe(false)
    status.value = 'Interrupted'
    expect(orderDetails(releaseOrder(order)).status).toBe('Released')
  })
  it('cancels an order that is not made at the moment, for good', () => {
    const order = createOrder(input)
    const cancelled = cancelOrder(releaseOrder(order))
    expect(orderDetails(cancelled).status).toBe('Cancelled')
    expect([cancellable(cancelled), releasable(cancelled), cancellable(order)]).toEqual([false, false, true])
    const status = submodel(order, 'OrderInformation')!.submodelElements.find((node: any) => node.idShort === 'Status')
    for (const [now, can] of [['Interrupted', true], ['InProduction', false], ['Completed', false], ['Failed', false]] as const) {
      status.value = now
      expect(cancellable(order)).toBe(can)
    }
    expect(() => cancelOrder(order)).toThrow('not in production')
  })
  it.each(['0', '-1', '1.2', '', 'NaN', 'Infinity', '9007199254740992'])('rejects invalid quantity %s', quantity => {
    expect(() => createOrder({ ...input, quantity })).toThrow('positive whole')
  })
  it('rejects missing references or incomplete recipes', () => {
    expect(orderError({ ...input, product: undefined })).toContain('complete production sequence')
    expect(orderError({ ...input, system: undefined })).toContain('composition')
    const broken = clone(product)
    broken.submodels = broken.submodels.filter(sm => sm.idShort !== 'ProcessParameters')
    expect(orderError({ ...input, product: broken })).toContain('complete production sequence')
    expect(orderError({ ...input, name: ' ' })).toContain('name')
  })
})
