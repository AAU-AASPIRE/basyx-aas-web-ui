/** The Production module's sections, as the sidebar lists them: to operate the line, and to configure it. */
export interface Section { path: string, title: string, icon: string, group: 'operate' | 'configure' }

export const sections: Section[] = [
  { path: 'live', title: 'Live', icon: 'mdi-play-circle-outline', group: 'operate' },
  // The order manager's orders (modorder): planned against the line, checked, released to the BT orchestrator.
  { path: 'orders', title: 'Orders', icon: 'mdi-clipboard-play-outline', group: 'operate' },
  { path: 'mas', title: 'Agents (MAS)', icon: 'mdi-account-network-outline', group: 'operate' },
  { path: 'bt', title: 'BT orchestrator', icon: 'mdi-file-tree-outline', group: 'operate' },
  { path: 'health', title: 'Health', icon: 'mdi-heart-pulse', group: 'operate' },
  { path: 'configure/products', title: 'Products', icon: 'mdi-package-variant-closed', group: 'configure' },
  { path: 'process', title: 'Process sequence', icon: 'mdi-source-branch', group: 'configure' },
  { path: 'configure/lines', title: 'Production line', icon: 'mdi-floor-plan', group: 'configure' },
  { path: 'configure/processes', title: 'Process AASs', icon: 'mdi-link-variant', group: 'configure' },
  { path: 'configure/orders', title: 'Orders', icon: 'mdi-clipboard-text-outline', group: 'configure' },
]

export const groups: { id: Section['group'], title: string }[] = [
  { id: 'operate', title: 'Operate' },
  { id: 'configure', title: 'Configure' },
]

/** The module's own path, below which every section lies. */
export const BASE = '/modules/production'
