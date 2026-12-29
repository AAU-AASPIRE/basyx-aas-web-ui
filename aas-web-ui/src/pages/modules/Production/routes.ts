const line = () => import('@/pages/modules/Production/simulation/LineSection.vue')

export default {
  children: [
    // One page: the same picture of the line, with the tools to watch the real one round it or those to simulate one.
    { path: 'live', name: 'Live', component: line, meta: { title: 'Live' } },
    { path: 'live/simulation', name: 'Simulation', component: line, meta: { title: 'Simulation' } },
    { path: 'present', name: 'Present', component: () => import('@/pages/modules/Production/present/PresentSection.vue'), meta: { title: 'For an audience' } },
    { path: 'orders', name: 'ProductionOrders', component: () => import('@/pages/modules/Production/orders/OrdersSection.vue'), meta: { title: 'Orders' } },
    { path: 'new-order', name: 'ProductionNewOrder', component: () => import('@/pages/modules/Production/orders/NewOrderSection.vue'), meta: { title: 'New order' } },
    { path: 'operator', name: 'ProductionOperator', component: () => import('@/pages/modules/Production/operator/OperatorSection.vue'), meta: { title: 'Operator' } },
    { path: 'mas', name: 'Mas', component: () => import('@/pages/modules/Production/MasSection.vue'), meta: { title: 'Agents (MAS)' } },
    { path: 'bt', name: 'Bt', component: () => import('@/pages/modules/Production/BtSection.vue'), meta: { title: 'BT orchestrator' } },
    { path: 'health', name: 'Health', component: () => import('@/pages/modules/Production/HealthSection.vue'), meta: { title: 'Health' } },
    // One route for the configurator's sections, so that its drafts are kept when moving between them.
    { path: 'configure/:section', name: 'Configure', component: () => import('@/pages/modules/Production/configure/ConfigureSection.vue'), meta: { title: 'Configure' } },
    { path: 'trace', name: 'ProductionTrace', component: () => import('@/pages/modules/Production/trace/TraceSection.vue'), meta: { title: 'Execution trace' } },
    { path: 'process', name: 'Process', component: () => import('@/pages/modules/Production/process/ProcessSection.vue'), meta: { title: 'Process sequence' } },
  ],
}
