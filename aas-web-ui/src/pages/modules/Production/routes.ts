export default {
  children: [
    { path: 'live', name: 'Live', component: () => import('@/pages/modules/Production/LiveSection.vue'), meta: { title: 'Live' } },
    { path: 'present', name: 'Present', component: () => import('@/pages/modules/Production/present/PresentSection.vue'), meta: { title: 'For an audience' } },
    { path: 'orders', name: 'ProductionOrders', component: () => import('@/pages/modules/Orders/index.vue'), meta: { title: 'Orders' } },
    { path: 'operator', name: 'ProductionOperator', component: () => import('@/pages/modules/Operator/index.vue'), meta: { title: 'Operator' } },
    { path: 'mas', name: 'Mas', component: () => import('@/pages/modules/Production/MasSection.vue'), meta: { title: 'Agents (MAS)' } },
    { path: 'bt', name: 'Bt', component: () => import('@/pages/modules/Production/BtSection.vue'), meta: { title: 'BT orchestrator' } },
    { path: 'health', name: 'Health', component: () => import('@/pages/modules/Production/HealthSection.vue'), meta: { title: 'Health' } },
    // One route for the configurator's sections, so that its drafts are kept when moving between them.
    { path: 'configure/:section', name: 'Configure', component: () => import('@/pages/modules/Production/ConfigureSection.vue'), meta: { title: 'Configure' } },
    { path: 'trace', name: 'ProductionTrace', component: () => import('@/pages/modules/ExecutionTrace/index.vue'), meta: { title: 'Execution trace' } },
    { path: 'process', name: 'Process', component: () => import('@/pages/modules/Production/ProcessSection.vue'), meta: { title: 'Process sequence' } },
    { path: 'simulation', name: 'Simulation', component: () => import('@/pages/modules/Production/simulation/SimulationSection.vue'), meta: { title: 'Simulation' } },
  ],
}
