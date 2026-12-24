import type { Model } from './model'
import { children, clone, field, resolve, submodel } from './model'
import { uuid } from './uuid'
const reference = (type: string, value: string) => ({ type: 'ModelReference', keys: [{ type, value }] })
const value = (node: any, name: string) => field(node, name)?.value
export interface OrderInput { name: string, quantity: string, product?: Model, system?: Model }
export function orderError ({ name, quantity, product, system }: OrderInput): string {
  if (!name.trim()) {
    return 'Enter an order name.'
  }
  if (!Number.isSafeInteger(Number(quantity)) || Number(quantity) <= 0) {
    return 'Quantity must be a positive whole number.'
  }
  const steps = children(field(product && submodel(product, 'ProductionSequence'), 'Steps'))
  if (!product || steps.length === 0 || steps.some(step => !resolve(product, field(step, 'ProcessReference')?.value))) {
    return 'Select a product with a complete production sequence.'
  }
  if (!system || !submodel(system, 'HierarchicalStructures')) {
    return 'Select a line with a saved module composition.'
  }
  return ''
}

// Application-owned contract: a production request, not an execution command.
export const ORDER_SCHEMA = 'production-order/1.0'
const property = (idShort: string, value: string, valueType = 'xs:string') => ({ modelType: 'Property', idShort, value: String(value), valueType })
const link = (idShort: string, type: string, id: string) => ({ modelType: 'ReferenceElement', idShort, value: reference(type, id) })
export function createOrder (input: OrderInput, token = uuid(), timestamp = new Date().toISOString()): Model {
  const error = orderError(input)
  if (error) {
    throw new Error(error)
  }
  const { name, quantity } = input
  const product = input.product!, system = input.system!
  const hierarchy = submodel(system, 'HierarchicalStructures')!
  const aasId = `https://smartproductionlab.aau.dk/aas/orders/${token}`
  const submodelId = `${aasId}/submodels/OrderInformation`
  return {
    shell: {
      modelType: 'AssetAdministrationShell', id: aasId, idShort: `Order_${token.replace(/-/g, '_')}`,
      displayName: [{ language: 'en', text: name.trim() }],
      assetInformation: { assetKind: 'Instance', assetType: 'ProductionOrder', globalAssetId: `https://smartproductionlab.aau.dk/assets/orders/${token}` },
      submodels: [reference('Submodel', submodelId)],
    },
    submodels: [{ modelType: 'Submodel', id: submodelId, idShort: 'OrderInformation', kind: 'Instance',
      submodelElements: [property('Schema', ORDER_SCHEMA), property('OrderId', token), property('Name', name.trim()),
        property('Quantity', String(Number(quantity)), 'xs:positiveInteger'), property('CreatedAt', timestamp, 'xs:dateTime'), property('Status', 'Created'),
        link('Product', 'AssetAdministrationShell', product.shell.id), link('ProductionSystem', 'AssetAdministrationShell', system.shell.id),
        link('ProductionSequence', 'Submodel', submodel(product, 'ProductionSequence')!.id), link('SystemComposition', 'Submodel', hierarchy.id)],
    }],
  }
}
/** An order's statuses: created here, released by an operator (the line's agents take it then: aaspire-mas, the
 * agent manager), in production, and completed or failed (the agents write those); interrupted when the agents stopped in the middle
 * of it, until an operator has cleared the shuttles and releases it again: what is missing is made then. Cancelled by an
 * operator before the agents took it, or instead of making its rest. */
export const ORDER_STATUSES = ['Created', 'Released', 'InProduction', 'Interrupted', 'Completed', 'Failed', 'Cancelled'] as const
/** Whether an order can be released: saved and still only created, or interrupted. */
export function releasable (model: Model): boolean {
  return ['Created', 'Interrupted'].includes(value(submodel(model, 'OrderInformation'), 'Status'))
}
/** The order released: a copy with its Status Released, to be saved (the agents produce it once the line runs). */
export function releaseOrder (model: Model): Model {
  if (!releasable(model)) {
    throw new Error('Only an order that is created or was interrupted can be released.')
  }
  return withStatus(model, 'Released')
}
/** Whether an order can be cancelled: the agents do not make it (one in production ends, or the line is stopped). */
export function cancellable (model: Model): boolean {
  return ['Created', 'Released', 'Interrupted'].includes(value(submodel(model, 'OrderInformation'), 'Status'))
}
/** The order cancelled: a copy with its Status Cancelled, to be saved. What was made of it stays in the journal. */
export function cancelOrder (model: Model): Model {
  if (!cancellable(model)) {
    throw new Error('Only an order that is not in production and has not ended can be cancelled.')
  }
  return withStatus(model, 'Cancelled')
}
function withStatus (model: Model, status: typeof ORDER_STATUSES[number]): Model {
  const copy = clone(model)
  field(submodel(copy, 'OrderInformation'), 'Status')!.value = status
  return copy
}
export function orderDetails (model: Model) {
  const sm = submodel(model, 'OrderInformation')
  return { name: value(sm, 'Name'), quantity: value(sm, 'Quantity'), status: value(sm, 'Status'), createdAt: value(sm, 'CreatedAt'),
    productId: value(sm, 'Product')?.keys?.[0]?.value, systemId: value(sm, 'ProductionSystem')?.keys?.[0]?.value }
}
