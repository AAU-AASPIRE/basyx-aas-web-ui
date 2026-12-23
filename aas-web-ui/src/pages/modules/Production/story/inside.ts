/** What goes on inside each kind of agent, stage by stage: what it reads and from where, what it works out, and what it
 * sends; the values are the recording's own. */
import type { Message, Option, Recording, Row } from './story'
import { nameOf, rowsOf, seconds } from './story'

export type AgentKind = 'product' | 'resource' | 'transport'

/** A wanted property held against what the module offers. */
export interface Check { name: string, wanted: string, offered: string }

export interface Stage {
  title: string
  reads: Row[]
  does: string
  /** Its sums, line by line. */
  sums?: string[]
  checks?: Check[]
  options?: Option[]
  sends?: Message
}

const PREFER = ['state', 'latest start', 'work left', 'released', 'its name']

function offered (offer: Record<string, any> | undefined): string {
  if (!offer) {
    return 'not offered'
  }
  const unit = offer.unit ? ` ${offer.unit}` : ''
  if (offer.values) {
    return offer.values.join(', ')
  }
  if (offer.min !== undefined) {
    return `${Number(offer.min)} to ${Number(offer.max)}${unit}`
  }
  return offer.value === undefined ? 'any' : `${offer.value}${unit}`
}

function wanted (value: unknown): string {
  return Array.isArray(value) ? value.join(' to ') : String(value)
}

export function inside (recording: Recording): Record<AgentKind, Stage[]> {
  const { facts, one, choice } = recording
  const find = (type: string, from: string, test: (message: Message) => boolean = () => true) =>
    one.messages.find(message => message.type === type && message.from === from && test(message))!
  const ask = find('queryRef', 'vial-1', message => message.elements?.Capability === 'Filling')
  const quote = find('inform', 'filling', message => message.talk === ask.talk)
  const travel = find('inform', 'transport', message => Boolean(message.elements?.Travel))
  const book = find('book', 'vial-1')
  const call = find('callForProposal', 'vial-1', message => message.to === 'filling')
  const offer = find('proposal', 'filling')
  const result = find('informConfirm', 'filling')
  const booking = find('agree', 'filling').elements!.Booking
  const wayCall = find('callForProposal', 'vial-1', message => message.to === 'transport')
  const wayOffer = find('proposal', 'transport')
  const arrived = find('informConfirm', 'transport')
  const weighed = choice.messages.findLast(message => message.type === 'next step' && message.from === 'vial-2' && (message.alternatives?.length ?? 0) > 1)!

  const { filling, table } = facts
  const volume = ask.elements!.Properties.FillVolume as number
  const ways = Object.values(travel.elements!.Travel) as Record<string, any>[]
  const way = ways.find(item => item.FromStation === 'Infeed' && item.ToStation === 'Filling')!
  const best = weighed.alternatives!.find(option => option.agent === weighed.plan![0]!.agent) as Option

  return {
    product: [
      {
        title: 'Reads its recipe and asks who can do it',
        reads: rowsOf({ ...ask, elements: { Capability: ask.elements!.Capability, Properties: ask.elements!.Properties } }),
        does: 'Its process graph says which steps are open: filling now, stoppering after it. Each step is a required capability with the product\'s values. It asks for the open step and those just behind it.',
        sends: ask,
      },
      {
        title: 'Weighs the stations',
        reads: [
          { name: 'Quotes', value: 'Earliest start, duration and bookings of every station that can', source: 'bookings' },
          { name: 'Travel', value: `${ways.length} ways, each with its time`, source: 'table' },
        ],
        does: 'It tries every sequence of stations for the next steps. For each it adds up the way, the wait and the work, and takes the one that ends first.',
        sums: [
          'arrival = now + travel time',
          'start = first gap in the bookings after the arrival',
          'finish = start + duration',
          `${nameOf(best.agent)}: ${seconds(best.arrival)} + ${seconds(best.start - best.arrival)} wait + ${seconds(best.duration)} = ${seconds(best.finish)}`,
        ],
        options: weighed.alternatives as Option[],
      },
      {
        title: 'Books the next step only',
        reads: [{ name: 'Priority', value: PREFER.join(', '), source: 'computed' }],
        does: 'The next step and the way to it are booked, the steps after that are only looked at. If two vials want the same slot, their priorities are compared part by part: a filled, open vial goes before an empty one.',
        sends: book,
      },
      {
        title: 'Calls for the proposal when it is due',
        reads: [{ name: 'Its booking', value: `firm, ${seconds(booking.start)} to ${seconds(booking.end)}`, source: 'bookings' }],
        does: 'First the way, then the step once it stands at the station. The proposal is binding, so the vial\'s agent checks it and accepts. If the agent refuses, it plans again.',
        sends: call,
      },
      {
        title: 'Takes the result in',
        reads: rowsOf(result),
        does: 'It writes the result into the vial\'s own AAS and marks the step as done in the process graph. An outcome out of tolerance leads to another branch. Then it starts over with the next step.',
      },
    ],
    resource: [
      {
        title: 'Holds the call against its capabilities',
        reads: [
          { name: 'Module', value: filling.aas, source: 'module' },
          { name: 'Capability', value: filling.capability, source: 'module' },
        ],
        does: 'Capability and properties are compared by their semantic IDs, not by their names. All of them fit: it is ready. If one did not, it would say which one, and whether a new setup could help.',
        checks: Object.entries(ask.elements!.Properties).map(([name, value]) => ({ name, wanted: wanted(value), offered: offered(filling.offers[name]) })),
      },
      {
        title: 'Finds the skill and its inputs',
        reads: [
          { name: 'Realized by', value: filling.skill, source: 'module' },
          ...Object.entries(filling.inputs as Record<string, string>).map(([input, property]): Row => ({ name: `Input ${input}`, value: `takes the product's ${property}`, source: 'module' })),
        ],
        does: 'The skill\'s input and the product\'s property mean the same, so the value goes from one to the other. Nobody wrote a mapping for it.',
        sums: Object.keys(filling.inputs).map(input => `${input} = ${volume} mL`),
      },
      {
        title: 'Works out how long and from when',
        reads: [
          { name: 'Expected duration', value: filling.expectedDuration, source: 'module' },
          { name: 'Its bookings', value: 'the first gap that is long enough', source: 'bookings' },
        ],
        does: 'The formula in the AAS gives the first estimate. After each run the agent corrects it with the time that it measured.',
        sums: [`${filling.expectedDuration.replace('Volume', String(volume))} = ${seconds(quote.elements!.Quote.Duration)}`],
        sends: quote,
      },
      {
        title: 'Proposes, and holds the module',
        reads: rowsOf({ ...call, elements: { Capability: call.elements!.Capability, Properties: call.elements!.Properties } }),
        does: 'Only a call for proposals binds it. It checks once more, looks at the stock and whether the module is running, and keeps the module for this vial until it hears the decision.',
        sends: offer,
      },
      {
        title: 'Runs the skill and reports',
        reads: rowsOf(result).filter(row => row.source === 'measured'),
        does: 'When it is accepted, it writes the inputs, starts the skill over OPC UA and waits for its state machine to complete. Then it reads the results.',
        sends: result,
      },
    ],
    transport: [
      {
        title: 'Quotes every way at once',
        reads: [
          { name: 'Speed', value: `${table.Speed} mm/s`, source: 'table' },
          { name: 'Acceleration', value: `${table.Acceleration} mm/s²`, source: 'table' },
          { name: 'Travel time', value: table.TravelTime, source: 'table' },
          { name: 'Travel slack', value: String(table.TravelSlack), source: 'table' },
        ],
        does: 'For every two stations it looks for the shortest route on the table and works out its time with the formula in the table\'s AAS. The slack stands for giving way to other shuttles.',
        sums: [`Infeed to Filling: ${Math.round(way.TravelDistance)} mm, ${seconds(way.TravelSeconds)}`],
        sends: travel,
      },
      {
        title: 'Picks the shuttle',
        reads: [{ name: 'Shuttles', value: 'where they are, and which are free', source: 'measured' }],
        does: 'On the first way it takes the free shuttle nearest the Infeed. After that the vial keeps its shuttle until it is unloaded.',
        sends: wayOffer,
      },
      {
        title: 'Routes all shuttles together',
        reads: rowsOf({ ...wayCall, elements: { To: wayCall.elements!.To, Start: wayCall.elements!.Start, Priority: wayCall.elements!.Priority } }),
        does: 'An accepted way becomes a goal. The planner gives every shuttle a route in space and time so that no two meet (SIPP routing), in the order of the priorities, and the table drives them in that order (ADG execution).',
      },
      {
        title: 'Reports the arrival and learns',
        reads: rowsOf(arrived),
        does: `It had quoted ${seconds(way.TravelSeconds)} and the shuttle took ${seconds(arrived.elements!.Result.Seconds)}. The measured time goes into its next quotes.`,
        sends: arrived,
      },
    ],
  }
}
