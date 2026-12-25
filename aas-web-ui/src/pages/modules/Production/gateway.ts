/** The line's gateway (aaspire-mas ``aaspire_mas.gateway``): the line's PackML state and unit mode, its
 * commands, and the state and mode of each machine below it (a module's agent, the table's). */

/** PackML's unit modes (ISA-TR88.00.02), as the line and every module take them. */
export const UNIT_MODES = ['Production', 'Maintenance', 'Manual'] as const
export type UnitMode = typeof UNIT_MODES[number]

/** A machine below the line, as its agent publishes it (``resource/<agent>/state``). */
export interface Machine {
  agent: string
  kind: string
  state?: string | null
  mode?: string | null
  /** It takes work: not taken out, in Execute, the line in Production. */
  available?: boolean
  /** Taken out of the line by a person's order: the operator's, not followed by the line. */
  taken_out?: boolean
  /** As the registration found it: false once it was unplugged (absent: nobody registers it). */
  connected?: boolean
  /** Back on the line (or new to it): brought up by a person's reset. */
  waits_for_reset?: boolean
  /** What its skills use up or fill, by name (aaspire-mas ``protocols/stock.py``). */
  stock?: Record<string, Stock>
  /** The table's (its transport agent's): how many shuttles it has, those out of service (a fault, lifted off:
   * a person clears them and says so) and those just back in service (still, the person's hands off the table). */
  shuttles?: number
  out?: number[]
  resting?: number[]
  /** The table has a place where a person takes a shuttle off and puts it back; the shuttles ordered there (each goes
   * once it carries no unit) and those standing there, out of service. */
  service?: boolean
  to_service?: number[]
  at_service?: number[]
}

/** A shuttle as the operator sees it: from the planar controller's stream and the table's agent. */
export interface ShuttleRow {
  id: number
  name: string
  /** The controller's state (or "Out of service", "At service", "To service", "Hands off" from the table's agent). */
  state: string
  where: string
  out: boolean
  resting: boolean
  /** Ordered to the place for service, not there yet. */
  toService: boolean
}

/** The table's machine: the one that says how many shuttles it has. */
export function tableMachine (machines: Machine[]): Machine | undefined {
  return machines.find(machine => machine.kind === 'transport' || machine.shuttles !== undefined)
}

/** The inspection's agent, by its name: the one that can be told to reject a vial. */
export function inspectionMachine (machines: Machine[]): Machine | undefined {
  return machines.find(machine => /inspection/i.test(machine.agent))
}

const tenths = (value?: number) => value === undefined ? '–' : Math.round(value * 10) / 10
/** Every shuttle, by id: those the controller streams, and those the table's agent has out of service though
 * the stream does not show them (lifted off the table). */
export function shuttleRows (streamed: { id: number, name: string, state: string, x?: number, y?: number, rz?: number, xbot?: string }[],
  table?: Machine): ShuttleRow[] {
  const out = new Set(table?.out)
  const resting = new Set(table?.resting)
  const toService = new Set(table?.to_service)
  const atService = new Set(table?.at_service)
  const named = (id: number, state: string) => {
    if (out.has(id)) {
      return atService.has(id) ? 'At service' : 'Out of service'
    }
    return toService.has(id) ? 'To service' : (resting.has(id) ? 'Hands off' : state)
  }
  const rows: ShuttleRow[] = streamed.map(item => ({
    id: item.id,
    name: item.name,
    state: named(item.id, item.state),
    where: item.x === undefined ? 'no position yet' : `${tenths(item.x)}, ${tenths(item.y)} mm · ${tenths(item.rz)}° · ${item.xbot}`,
    out: out.has(item.id),
    resting: resting.has(item.id),
    toService: toService.has(item.id),
  }))
  const shown = new Set(rows.map(row => row.id))
  for (const id of [...out].filter(id => !shown.has(id))) {
    rows.push({ id, name: `Shuttle ${id}`, state: named(id, ''), where: 'not on the table', out: true, resting: false, toService: false })
  }
  return rows.toSorted((a, b) => a.id - b.id)
}

/** A module's stock: a supply that runs out (stoppers, the infeed nest) or a collection that fills up (the
 * outfeed nest). Capacity 0: off, never runs out. */
export interface Stock {
  name: string
  capacity: number
  level: number
  low: number
  collect: boolean
  nest?: string | null
  /** Units left in a supply, slots free in a collection. */
  left: number
  empty: boolean
  /** The call to refill or empty it is out. */
  calling: boolean
  call: 'Replenish' | 'TakeAway'
  slot?: number
  nest_name?: string
}

/** The nests the robots pick from and place in, by the name a stock gives (``NESTS``). */
export const NESTS: Record<string, string> = {
  'vial-18': '12 vials, 18 mm',
  'vial-10': '21 vials, 10 mm',
  'syringe': '21 prefilled syringes',
  'cartridge': '21 cartridges',
}

/** One stock of one machine, as the stock card lists it. */
export interface StockRow { agent: string, stock: Stock }

/** Every machine's stocks: the ones calling first (empty before low), then by machine and name. */
export function stockRows (machines: Machine[]): StockRow[] {
  const rank = (stock: Stock) => stock.empty ? 0 : (stock.calling ? 1 : 2)
  return machines.flatMap(machine => Object.values(machine.stock ?? {}).map(stock => ({ agent: machine.agent, stock })))
    .toSorted((a, b) => rank(a.stock) - rank(b.stock) || a.agent.localeCompare(b.agent) || a.stock.name.localeCompare(b.stock.name))
}

/** How much is left or free: "3 of 7 left", "4 of 21 slots free", "off". */
export function stockLabel (stock: Stock): string {
  if (stock.capacity === 0) {
    return 'off: never runs out'
  }
  return stock.collect ? `${stock.left} of ${stock.capacity} ${stock.nest ? 'slots ' : ''}free` : `${stock.left} of ${stock.capacity} left`
}

/** Its call, for an operator or a robot: what to do and where. */
export function stockCall (row: StockRow): string {
  const { agent, stock } = row
  const what = stock.collect ? `take the full ${stock.nest_name ?? stock.name} away from ${agent}` : `refill ${agent}'s ${stock.name}`
  return `${stock.empty ? (stock.collect ? 'Full' : 'Empty') : 'Low'}: ${what}`
}

export interface CommandEntry {
  command: string
  by: string
  why: string
  time: number
  accepted: boolean
  state: string
  mode?: string
  refused?: string
  not_followed?: string[]
}

/** What ``GET /line`` answers. */
export interface LineView {
  state: string
  mode?: UnitMode
  since: number
  orchestrator: 'mas' | 'bt'
  /** Each command: whether the line takes it now. */
  commands: Record<string, boolean>
  machines?: Machine[]
  last?: CommandEntry[]
}

/** Who gives the commands from here (the gateway journals it with each). */
export const BY = 'operator (web UI)'

/** The machines by state, for a line of chips: "3 Stopped, 1 Execute" (and the modes when not all the line's). */
export function machinesSummary (machines: Machine[], mode?: string): string {
  if (machines.length === 0) {
    return 'no machine has reported'
  }
  const counts = new Map<string, number>()
  for (const machine of machines) {
    const state = machine.state ?? 'no state'
    counts.set(state, (counts.get(state) ?? 0) + 1)
  }
  const states = [...counts].map(([state, count]) => `${count} ${state}`).join(', ')
  const astray = machines.filter(machine => machine.mode && mode && machine.mode !== mode)
  return astray.length > 0 ? `${states}; not in ${mode}: ${astray.map(machine => `${machine.agent} (${machine.mode})`).join(', ')}` : states
}

/** The state a machine is shown in: that of its module, but unplugged or back and not yet reset says so. */
export function machineState (machine: Pick<Machine, 'state' | 'connected' | 'waits_for_reset' | 'taken_out'>): string {
  if (machine.connected === false) {
    return 'disconnected'
  }
  if (machine.taken_out) {
    return `${machine.state ?? 'no state'}, taken out`
  }
  return machine.waits_for_reset ? 'waits for a reset' : (machine.state ?? 'no state')
}

/** The machines that have not followed the line: not in its state's resting counterpart, or not in its mode. While
 * the line is Stopping or Resetting, those that are not there yet. Not the ones the line does not wait for: taken
 * out (their operator's) or unplugged. */
export function notFollowed (view: LineView): Machine[] {
  const resting: Record<string, string[]> = { Stopping: ['Stopped'], Stopped: ['Stopped'], Aborted: ['Aborted', 'Stopped'], Resetting: ['Execute'], Execute: ['Execute'], Idle: ['Execute'], Held: ['Execute'] }
  const wanted = resting[view.state]
  return (view.machines ?? []).filter(machine => !machine.taken_out && machine.connected !== false
    && ((wanted && machine.state && !wanted.includes(machine.state)) || (machine.mode && view.mode && machine.mode !== view.mode)))
}

/** Whether every machine has followed the line. */
export function followed (view: LineView): boolean {
  return notFollowed(view).length === 0
}

/** Why the line is as it is: the last command taken (the gateway's own, too: "stopped", "aborted" by a machine that
 * did not stop), who gave it, why, and who did not follow it. Empty when the gateway kept none. */
export function lastReason (view: LineView): string {
  const entry = view.last?.findLast(item => item.accepted)
  if (!entry) {
    return ''
  }
  const missed = entry.not_followed?.length ? `. Not followed by ${entry.not_followed.join('; ')}` : ''
  return `${entry.command} by ${entry.by}: ${entry.why}${missed}`
}
