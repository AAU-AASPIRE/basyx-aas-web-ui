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

/** Whether every machine has followed the line: in its state's resting counterpart and its mode. */
export function followed (view: LineView): boolean {
  const resting: Record<string, string[]> = { Stopped: ['Stopped'], Aborted: ['Aborted', 'Stopped'], Execute: ['Execute'], Idle: ['Execute'], Held: ['Execute'] } // (Stopping, Resetting: under way)
  const wanted = resting[view.state]
  return (view.machines ?? []).every(machine => {
    if (machine.taken_out) {
      return true // its operator's: the line does not wait for it
    }
    return (!wanted || !machine.state || wanted.includes(machine.state)) && (!machine.mode || !view.mode || machine.mode === view.mode)
  })
}
