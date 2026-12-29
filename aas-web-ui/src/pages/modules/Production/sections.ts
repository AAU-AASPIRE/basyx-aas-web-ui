/** The Production module's sections, as the sidebar lists them: to operate the line, to configure it, and to analyse
 * what it did. */
export interface Section { path: string, title: string, icon: string, group: 'operate' | 'configure' | 'analyze' }

export const sections: Section[] = [
  // The real line, or a simulated one: the page has a switch between them.
  { path: 'live', title: 'Live and simulation', icon: 'mdi-play-circle-outline', group: 'operate' },
  // One screen for people who look on: the table, the vials and what the agents decide, in plain words.
  { path: 'present', title: 'For an audience', icon: 'mdi-presentation', group: 'operate' },
  // The order manager's orders (modorder): the history, and the chosen one with all that is done to it. New ones: New order.
  { path: 'orders', title: 'Orders', icon: 'mdi-clipboard-play-outline', group: 'operate' },
  // What the line asks of a person, answered by them (the work list, plan D63).
  { path: 'operator', title: 'Operator', icon: 'mdi-account-hard-hat-outline', group: 'operate' },
  { path: 'mas', title: 'Agents (MAS)', icon: 'mdi-account-network-outline', group: 'operate' },
  { path: 'bt', title: 'BT orchestrator', icon: 'mdi-file-tree-outline', group: 'operate' },
  { path: 'health', title: 'Health', icon: 'mdi-heart-pulse', group: 'operate' },
  { path: 'configure/products', title: 'Products', icon: 'mdi-package-variant-closed', group: 'configure' },
  { path: 'process', title: 'Process sequence', icon: 'mdi-source-branch', group: 'configure' },
  { path: 'configure/lines', title: 'Production line', icon: 'mdi-floor-plan', group: 'configure' },
  { path: 'configure/processes', title: 'Process AASs', icon: 'mdi-link-variant', group: 'configure' },
  { path: 'new-order', title: 'New order', icon: 'mdi-clipboard-plus-outline', group: 'configure' },
  // The agents' orders, until the order manager hands them theirs too.
  { path: 'configure/orders', title: 'Order AASs', icon: 'mdi-clipboard-text-outline', group: 'configure' },
  // What the executors did to each unit and why, against the scheduler's plan (the execution trace, plan 4.15).
  { path: 'trace', title: 'Execution trace', icon: 'mdi-chart-timeline-variant', group: 'analyze' },
]

export const groups: { id: Section['group'], title: string }[] = [
  { id: 'operate', title: 'Operate' },
  { id: 'configure', title: 'Configure' },
  { id: 'analyze', title: 'Analyze' },
]

/** The module's own path, below which every section lies. */
export const BASE = '/modules/production'
