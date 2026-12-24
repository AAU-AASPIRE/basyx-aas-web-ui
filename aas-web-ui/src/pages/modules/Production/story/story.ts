import { nearestTurn } from '../frames'

/** The agents' story: a recording of the real agents (aaspire-mas, ``python -m aaspire_mas.line.story``) cut into
 * steps to be shown one by one: who asks whom under which key, what the message carries, what an agent decides, and
 * the time that passes while a shuttle moves or a station works. */

export type Fields = Record<string, any>

export interface StoryAgent {
  id: string
  kind: 'product' | 'resource' | 'transport'
  shuttle?: number
  /** Its station on the table, by name, and its pose (x, y in mm, rz in degrees). */
  at?: string
  station?: number[]
  resource?: string
  keys?: string[]
}

export interface Message {
  t: number
  how: 'query' | 'reply' | 'message' | 'event' | 'decision'
  type: string
  from: string
  to?: string
  key?: string
  protocol?: string
  talk?: number
  step?: string
  elements?: Fields
  chosen?: string | number
  criteria?: string
  alternatives?: any[]
  plan?: Option[]
}

/** A station weighed for a step: seconds from the decision. */
export interface Option { agent: string, step: string, kind: string, arrival: number, start: number, finish: number, duration: number, distance: number }

export interface StoryCase { agents: StoryAgent[], docks: Record<string, number[]>, end: number, messages: Message[], shuttles: Record<string, number[][]> }

export interface Recording {
  facts: Record<string, any>
  one: StoryCase
  choice: StoryCase
}

/** A message on its way: from one agent to the others. */
export interface Flight { from: string, to: string[], message: Message }

export type StepKind = 'ask' | 'book' | 'message' | 'event' | 'decision' | 'pass'

export interface Step {
  kind: StepKind
  /** When it happens in the recording; ``until``: when what goes on during it ends. */
  t: number
  until: number
  title: string
  text: string
  /** What flies, one group after the other. */
  flights: Flight[][]
  messages: Message[]
}

const STATIONS = new Set(['Filling', 'Stoppering'])

/** Zenoh's key expressions, as far as the recording uses them: ``*`` one chunk, ``**`` any number of them. */
export function meets (expression: string, key: string): boolean {
  const pattern = expression.split('/').map(chunk => chunk === '**' ? '.*' : (chunk === '*' ? '[^/]*' : chunk.replaceAll(/[.+?^${}()|[\]\\]/g, String.raw`\$&`))).join('/')
  return new RegExp(`^${pattern.replaceAll('/.*', '(/.*)?')}$`).test(key)
}

export function nameOf (agent: string): string {
  const text = agent.replaceAll('-', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** An agent in a sentence: a module's agent by its module. */
export function whoIs (agent: string): string {
  if (agent === 'transport') {
    return 'the transport agent'
  }
  if (agent.startsWith('vial')) {
    return nameOf(agent)
  }
  const [kind, number] = agent.split('-')
  return number ? `${kind} module ${number}` : `the ${kind} module`
}

function opening (text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function seconds (value: number): string {
  return `${(Math.round(value * 10) / 10).toString()} s`
}

/** A step's leg is booked and asked for as ``to:Filling`` or ``to filling``. */
function stepName (step = ''): string {
  return step.replace(/^to[: ]/, '')
}

function agentsFor (story: StoryCase, key: string, but: string): string[] {
  return story.agents.filter(agent => agent.id !== but && agent.keys?.some(own => meets(key, own))).map(agent => agent.id)
}

/** What an agent is doing at time ``t``: the stations between an accepted proposal and its result, the legs under way. */
export function working (story: StoryCase, t: number): { agent: string, by: string, step: string, from: number, until: number }[] {
  return story.messages.filter(message => message.type === 'acceptProposal' && message.t <= t + 1e-6).flatMap(accept => {
    const result = story.messages.find(message => message.talk === accept.talk && ['informConfirm', 'failure'].includes(message.type))
    return !result || result.t > t + 1e-6 ? [{ agent: accept.to!, by: accept.from, step: accept.step ?? '', from: accept.t, until: result?.t ?? story.end }] : []
  })
}

/** Where a shuttle is at time ``t``: x, y (mm) and rz (degrees) between two looks of the recording. */
export function poseAt (path: number[][] | undefined, t: number): [number, number, number] {
  if (!path || path.length === 0) {
    return [0, 0, 0]
  }
  const next = path.findIndex(look => look[0]! >= t)
  if (next <= 0) {
    const [, x, y, rz] = next === 0 ? path[0]! : path.at(-1)!
    return [x!, y!, rz!]
  }
  const [t0, x0, y0, r0] = path[next - 1]!
  const [t1, x1, y1, r1] = path[next]!
  const share = t1! > t0! ? (t - t0!) / (t1! - t0!) : 1
  return [x0! + share * (x1! - x0!), y0! + share * (y1! - y0!), r0! + share * (nearestTurn(r0!, r1!) - r0!)]
}

export type VialState = 'none' | 'empty' | 'filled' | 'stoppered'

/** What a vial's shuttle carries at time ``t``: nothing before it is loaded at the Infeed and after it is unloaded. */
export function vialAt (story: StoryCase, vial: string, t: number): VialState {
  let state: VialState = 'none'
  for (const message of story.messages) {
    if (message.t > t + 1e-6) {
      break
    }
    if (message.type === 'acceptProposal' && message.from === vial && message.to === 'transport' && state === 'none') {
      state = 'empty'
    }
    if (message.type !== 'informConfirm' || message.to !== vial) {
      continue
    }
    if (message.step === 'Filling') {
      state = 'filled'
    }
    if (message.step === 'Stoppering') {
      state = 'stoppered'
    }
    if (message.elements?.Result?.Station === 'Outfeed') {
      return 'none'
    }
  }
  return state
}

// The steps -------------------------------------------------------------------------------------------------------

const ASKED: Record<string, [string, string]> = {
  carrier: ['Who can carry me?', 'The vial\'s agent knows no names. It asks under the key that every resource agent serves, and the one that offers Transporting says so.'],
  travel: ['How long are the ways?', 'The transport agent quotes the time between every two stations, by the formula in the table\'s AAS. The vial plans with these.'],
  pickup: ['When is a shuttle at the Infeed?', 'Its first step can start no sooner than a shuttle is there to take it.'],
}

function asked (queries: Message[]): [string, string] {
  const first = queries[0]!.elements ?? {}
  if (first.Capability === 'Transporting') {
    return ASKED[first.To === '*' ? 'travel' : (first.To ? 'pickup' : 'carrier')]!
  }
  const wanted = queries.map(query => query.elements?.Capability).join(' and ')
  return [`Who can do ${wanted}, and when?`, queries.length > 1
    ? `It looks ahead: both steps of its recipe are asked for at once. Every module's agent answers from its own AAS, also the ones that cannot. A quote binds nobody.`
    : `Every module's agent answers from its own AAS, also the ones that cannot. A quote binds nobody.`]
}

function booked (request: Message, answer: Message | undefined): [string, string] {
  const booking = answer?.elements?.Booking ?? {}
  const step = stepName(booking.step)
  const what = request.to === 'transport' ? `the way to ${step}` : step
  switch (request.type) {
    case 'book': {
      return [request.to === 'transport' ? `Books ${what}` : `Books ${what} at ${whoIs(request.to!)}`, `${seconds(booking.start ?? 0)} to ${seconds(booking.end ?? 0)}, with its priority. The agent agrees, and says which bookings of others it overlaps.`]
    }
    case 'makeFirm': {
      return [`Makes ${what} firm`, 'Just before it sets off: is the slot still its own? A vial above it may have taken it meanwhile.']
    }
    default: {
      return [`Gives ${what} back`, 'The booking is not needed any more.']
    }
  }
}

function said (message: Message): [string, string] {
  const [from, to] = [opening(whoIs(message.from)), whoIs(message.to ?? '')]
  const e = message.elements ?? {}
  const legs = message.from === 'transport' || message.to === 'transport'
  switch (message.type) {
    case 'callForProposal': {
      return legs
        ? [`Calls for a way to ${nameOf(String(e.To))}`, 'Now it counts: a call for proposals to the agent it booked with. An answer to it is binding.']
        : [`Calls ${to} for ${e.Capability}`, 'The vial stands at the station. It asks for the step with the values from its product\'s AAS.']
    }
    case 'proposal': {
      return legs
        ? [`Proposes shuttle ${e.Offer?.Shuttle}`, 'A free shuttle on the first way, the vial\'s own after that. The proposal is kept for it until it decides.']
        : [`${from} proposes its skill ${e.Offer?.Skill}`, 'The skill that realizes the capability, with the product\'s value on the skill\'s own input. Binding: it holds the module for this vial.']
    }
    case 'acceptProposal': {
      return [`Accepts ${to}`, legs ? 'The shuttle sets off, routed among the others.' : 'The module\'s agent starts the skill over OPC UA.']
    }
    case 'rejectProposal': {
      return [`Rejects ${to}`, 'It took another proposal: the agent is free again.']
    }
    case 'informConfirm': {
      return legs
        ? [`Arrived at ${e.Result?.Station}`, e.Result?.Station === 'Outfeed' ? 'The vial is taken off, its shuttle is free.' : 'The shuttle holds the vial there until its next way is accepted.']
        : [`${from} reports: done`, 'With what the skill measured. The vial\'s agent decides its next step with it and writes it into the vial\'s own AAS.']
    }
    case 'refuseProposal': {
      return [`${from} refuses`, String(e.Reason ?? 'It cannot.')]
    }
    case 'failure': {
      return [`${from} reports a failure`, String(e.Reason ?? '')]
    }
    default: {
      return [message.type, '']
    }
  }
}

function event (message: Message): [string, string] {
  if (message.type === 'PlanChanged') {
    return ['Tells the line its plan', 'An event anybody may listen to, such as the web UI. Nobody has to answer.']
  }
  if (message.type === 'Released') {
    return ['Tells the line it is finished', 'Every agent that still has a booking of this vial drops it.']
  }
  return [message.type, 'An event anybody on the line may listen to.']
}

function decided (message: Message): [string, string] {
  if (message.type === 'carrier') {
    return ['Takes the transport agent as its carrier', 'The only one that quoted Transporting.']
  }
  if (message.type === 'shuttle') {
    return [`Takes shuttle ${message.chosen}`, 'Free, and nearest the Infeed.']
  }
  const best = message.alternatives?.find(option => option.agent === message.plan?.[0]?.agent) as Option | undefined
  const others = (message.alternatives ?? []).filter(option => option.agent !== best?.agent) as Option[]
  const step = best?.step ?? ''
  if (!best) {
    return [String(message.type), '']
  }
  if (others.length === 0) {
    const wait = best.start - best.arrival
    return [`Plans ${step} at ${whoIs(best.agent)}`, wait > 0.05
      ? `One station can do it, and it is booked: the vial would be there in ${seconds(best.arrival)} and starts in ${seconds(best.start)}.`
      : `One station can do it: there in ${seconds(best.arrival)}, done in ${seconds(best.finish)}.`]
  }
  const other = others[0]!
  return [`Chooses ${whoIs(best.agent)} for ${step}`, best.kind === 'Busy'
    ? `${opening(whoIs(best.agent))} is busy and the vial waits ${seconds(best.start - best.arrival)} for it. It is still done first: ${seconds(best.finish)} against ${seconds(other.finish)} at ${whoIs(other.agent)}, which is free but farther off.`
    : `Both can do it in the same time. ${opening(whoIs(best.agent))} is nearer, so it is done first: ${seconds(best.finish)} against ${seconds(other.finish)}.`]
}

function passing (story: StoryCase, t: number, until: number): Step {
  const busy = working(story, t)
  const parts = busy.map(work => work.agent === 'transport'
    ? `${nameOf(work.by)} is carried to ${nameOf(stepName(work.step))}`
    : `${opening(whoIs(work.agent))} works on ${nameOf(work.by)}`)
  return { kind: 'pass', t, until, title: parts[0] ?? 'Time passes', text: `${parts.length > 1 ? `${parts.slice(1).join('. ')}. ` : ''}Takes ${seconds(until - t)}; no message is needed meanwhile.`, flights: [], messages: [] }
}

/** The recording in steps: a query with its answers is one, a booking with its answer too, every other message its own;
 * between two that happen at different times the time passes. ``keep``: only these messages. */
export function stepsOf (story: StoryCase, keep: (message: Message) => boolean = () => true): Step[] {
  const messages = story.messages.filter(message => keep(message))
  const steps: Step[] = []
  const used = new Set<Message>()
  for (const [i, message] of messages.entries()) {
    if (used.has(message)) {
      continue
    }
    const last = steps.at(-1)
    if (last && message.t - last.until > 0.05) {
      steps.push(passing(story, last.until, message.t))
    }
    const at = { t: message.t, until: message.t }
    if (message.how === 'query') {
      // the queries it sends at once, and their answers
      const queries = [message]
      for (const next of messages.slice(i + 1)) {
        if (next.how !== 'query' || next.from !== message.from || next.t !== message.t) {
          break
        }
        queries.push(next)
      }
      const answers = messages.filter(other => other.how === 'reply' && queries.some(query => query.talk === other.talk))
      for (const one of [...queries, ...answers]) {
        used.add(one)
      }
      const [title, text] = asked(queries)
      steps.push({ ...at, kind: 'ask', title, text, messages: [...queries, ...answers], flights: [
        queries.map(query => ({ from: query.from, to: agentsFor(story, query.key ?? '', query.from), message: query })),
        answers.map(answer => ({ from: answer.from, to: [answer.to!], message: answer })),
      ] })
    } else if (['book', 'makeFirm', 'renew', 'cancel'].includes(message.type)) {
      const answer = messages.find(other => other !== message && other.talk === message.talk && other.to === message.from)
      if (answer) {
        used.add(answer)
      }
      const [title, text] = booked(message, answer)
      steps.push({ ...at, kind: 'book', title, text, messages: answer ? [message, answer] : [message], flights: [
        [{ from: message.from, to: [message.to!], message }],
        ...(answer ? [[{ from: answer.from, to: [answer.to!], message: answer }]] : []),
      ] })
    } else if (message.how === 'decision') {
      const [title, text] = decided(message)
      steps.push({ ...at, kind: 'decision', title, text, messages: [message], flights: [] })
    } else if (message.how === 'event') {
      const [title, text] = event(message)
      steps.push({ ...at, kind: 'event', title, text, messages: [message], flights: [[{ from: message.from, to: [], message }]] })
    } else {
      const [title, text] = said(message)
      steps.push({ ...at, kind: 'message', title, text, messages: [message], flights: [[{ from: message.from, to: [message.to!], message }]] })
    }
    used.add(message)
  }
  return steps
}

/** The second part: only how a station is found, for the steps where there is something to weigh. */
export function negotiation (story: StoryCase): Step[] {
  const decides = (from: string, t: number) => story.messages.some(message => message.type === 'next step' && message.from === from && message.t === t)
  const talks = new Set(story.messages.filter(message =>
    (message.how === 'query' && decides(message.from, message.t) && message.elements?.Timing && STATIONS.has(message.elements.Capability) && (message.from !== 'vial-1' || message.t > 0))
    || (message.type === 'book' && STATIONS.has(message.elements?.Step) && (message.from !== 'vial-1' || message.t > 0))).map(message => message.talk))
  return stepsOf(story, message => message.how === 'decision'
    ? message.type === 'next step' && (message.from !== 'vial-1' || message.t > 0)
    : talks.has(message.talk))
}

// What a message carries ------------------------------------------------------------------------------------------

export type Source = 'product' | 'module' | 'table' | 'computed' | 'bookings' | 'measured'

export const sources: Record<Source, { label: string, icon: string }> = {
  product: { label: 'the product\'s AAS', icon: 'mdi-bottle-tonic-outline' },
  module: { label: 'the module\'s AAS', icon: 'mdi-cube-outline' },
  table: { label: 'the table\'s AAS', icon: 'mdi-grid' },
  computed: { label: 'worked out by the agent', icon: 'mdi-calculator-variant-outline' },
  bookings: { label: 'its bookings', icon: 'mdi-calendar-clock-outline' },
  measured: { label: 'measured by the skill', icon: 'mdi-gauge' },
}

export interface Row { name: string, value: string, source?: Source }

const AT_TIME = new Set(['Start', 'EarliestStart', 'EarliestArrival', 'ValidUntil', 'start', 'end'])
const LONG = new Set(['Duration', 'Setup', 'Seconds', 'Renew'])
const LEFT_OUT = new Set(['Agent', 'expires', 'ttl', 'agent', 'Reconfigured'])

function sourceOf (message: Message, name: string, parent: string): Source | undefined {
  const transport = message.from === 'transport' || message.to === 'transport'
  if (name === 'Priority' || name === 'priority') {
    return 'computed'
  }
  if (parent === 'Properties' || (name === 'Capability' && parent === '')) {
    return transport ? undefined : 'product'
  }
  if (parent === 'Results') {
    return 'measured'
  }
  if (parent === 'Quote') {
    if (name === 'EarliestStart') {
      return transport ? 'computed' : 'bookings'
    }
    return (name === 'Duration') || (name === 'Skill') ? (transport ? 'table' : 'module') : undefined
  }
  if (parent === 'Offer') {
    return name === 'Shuttle' ? 'computed' : (transport ? undefined : 'module')
  }
  if (parent === 'Arguments') {
    return 'product'
  }
  if (parent === 'Station') {
    return 'module'
  }
  return name === 'Start' || name === 'EarliestArrival' ? 'computed' : undefined
}

function shown (name: string, value: any): string {
  if (Array.isArray(value)) {
    if (name === 'Priority' || name === 'priority') {
      return `state ${value[0]} · released ${seconds(value[3])}`
    }
    return value.join(' to ')
  }
  if (typeof value === 'number' && AT_TIME.has(name)) {
    return `at ${seconds(value)}`
  }
  if (typeof value === 'number' && LONG.has(name)) {
    return seconds(value)
  }
  const text = String(value)
  return text.startsWith('http') ? text.split('/').at(-1)! : text.replaceAll(/https?:\/\/\S*\//g, '')
}

/** A message's elements as rows, each with where its value comes from. */
export function rowsOf (message: Message): Row[] {
  const rows: Row[] = []
  const walk = (fields: Fields, parent: string) => {
    for (const [name, value] of Object.entries(fields)) {
      if (LEFT_OUT.has(name) || value === '' || (value === 0 && (name === 'Setup' || (name === 'Duration' && parent === 'Timing')))) {
        continue
      }
      if (name === 'Travel') {
        rows.push({ name: 'Travel', value: `${Object.keys(value).length} ways, each with its time`, source: 'table' })
      } else if (name === 'Station' && typeof value === 'object') {
        rows.push({ name: 'Station', value: `x ${value.X}, y ${value.Y}, turned ${value.Rz}°`, source: sourceOf(message, name, 'Station') })
      } else if (name === 'Busy' && typeof value === 'object') {
        const windows = Object.values(value) as [number, number][]
        if (windows.length > 0) {
          rows.push({ name: 'Busy', value: windows.map(([a, b]) => `${seconds(a)} to ${seconds(b)}`).join(', '), source: 'bookings' })
        }
      } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        walk(value, name)
      } else {
        rows.push({ name: name.replace(/\d+$/, ''), value: shown(name, value), source: sourceOf(message, name, parent) })
      }
    }
  }
  walk(message.elements ?? {}, '')
  return rows
}
