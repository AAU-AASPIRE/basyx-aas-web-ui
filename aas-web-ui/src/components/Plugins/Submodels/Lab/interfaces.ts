import { cell, children, type Element, field, filled, label, type Section, unit, valueOf } from './terms'

/** The AssetInterfacesDescription of an AAS (IDTA 02017), read for its view: per interface where it is, what it reads and what it calls. */
export interface InterfaceView { name: string, protocol: string, base: string, sections: Section[] }

const PROTOCOLS: [RegExp, string][] = [[/opc/i, 'OPC UA'], [/mqtt/i, 'MQTT'], [/modbus/i, 'Modbus'], [/http/i, 'HTTP']]
const address = (node: Element): string => valueOf(field(field(node, 'forms'), 'href'))
const title = (node: Element): string => valueOf(field(node, 'title')) || label(node)
/** A value's title often ends with what its numbers mean ("PackML state: 1 Clearing, 2 Stopped"): its name, and those. */
function parts (node: Element): [string, string] {
  const [, name, codes] = /^(.*?): (\d+ .*)$/.exec(title(node)) ?? []
  return name && codes ? [name, codes] : [title(node), '']
}
/** The members of an object schema (an action's input or output), each with its type. */
function members (schema?: Element): string {
  const inner = children(field(schema, 'properties'))
  return inner.length > 0 ? inner.map(item => `${title(item)}: ${valueOf(field(item, 'type')) || '?'}`).join(', ') : valueOf(field(schema, 'type')).replace(/^object$/, '')
}

export function readInterfaces (submodel: Element): InterfaceView[] {
  return children(submodel).filter(item => field(item, 'EndpointMetadata')).map(item => {
    const endpoint = field(item, 'EndpointMetadata')
    const interaction = field(item, 'InteractionMetadata')
    const base = valueOf(field(endpoint, 'base'))
    const security = children(field(endpoint, 'securityDefinitions')).map(scheme => valueOf(field(scheme, 'scheme'))).filter(Boolean)
    return {
      name: title(item) === item.idShort ? '' : title(item),
      protocol: PROTOCOLS.find(([pattern]) => pattern.test(`${item.idShort} ${base}`))?.[1] ?? item.idShort ?? '',
      base,
      sections: filled([
        {
          title: 'Where it is', facts: [
            { label: 'Address', value: base || 'given when the module registers' },
            { label: 'Security', value: security.map(scheme => scheme === 'nosec' ? 'none' : scheme).join(', ') || 'none' },
            { label: 'Content type', value: valueOf(field(endpoint, 'contentType')) },
          ].filter(fact => fact.value),
        },
        {
          title: 'Values it gives', columns: ['Value', 'Type', 'Unit', 'Access', 'Numbers mean', 'Address'],
          rows: children(field(interaction, 'properties')).map(property => [
            cell(parts(property)[0], { hint: property.idShort }), cell(valueOf(field(property, 'type'))), cell(valueOf(field(property, 'unit')) || unit(property)),
            cell([field(property, 'readOnly')?.value === 'false' ? 'read and write' : 'read', field(property, 'observable')?.value === 'true' ? 'subscribe' : ''].filter(Boolean).join(', ')),
            cell(parts(property)[1]), cell(address(property), { mono: true }),
          ]),
        },
        {
          title: 'Calls it takes', columns: ['Call', 'Input', 'Output', 'Address'],
          rows: children(field(interaction, 'actions')).map(action => [
            cell(title(action), { hint: action.idShort }), cell(members(field(action, 'input')) || '—'), cell(members(field(action, 'output')) || '—'), cell(address(action), { mono: true }),
          ]),
        },
        {
          title: 'Events it sends', columns: ['Event', 'Data', 'Address'],
          rows: children(field(interaction, 'events')).map(event => [cell(title(event), { hint: event.idShort }), cell(members(field(event, 'data')) || '—'), cell(address(event), { mono: true })]),
        },
      ]),
    }
  })
}
