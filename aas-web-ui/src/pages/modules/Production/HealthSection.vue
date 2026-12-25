<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Health</h1>
        <p class="text-body-medium">The lab's network, for whoever looks after it: addresses, switch ports and what answers. How the stations do while the line runs is in <router-link :to="{ path: `${BASE}/live`, query: $route.query }">Live</router-link>, where a click on one opens the same facts.</p>
      </div>

      <v-spacer />

      <div class="d-flex ga-2">
        <v-chip
          v-for="(count, status) in counts"
          :key="status"
          :color="colors[status]"
          size="small"
          variant="tonal"
        >{{ count }} {{ status }}</v-chip>
      </div>

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="refresh">Read the AAS server again</v-btn>
    </div>

    <v-alert
      v-if="error"
      class="mb-3"
      density="compact"
      type="warning"
      variant="tonal"
    >{{ error }}</v-alert>

    <v-card border class="pa-4 mb-4" flat rounded="lg">
      <NetworkTree :branches="branches" :selected="selected" :trunk="trunk" @select="selected = selected === $event ? '' : $event" />
    </v-card>

    <HealthCard v-if="chosen?.reading" :color="chosen.color" :reading="chosen.reading" :status="chosen.status" />

    <v-card
      v-else-if="chosen"
      border
      flat
      rounded="lg"
    >
      <v-card-item>
        <v-card-title class="d-flex align-center ga-2">
          <v-icon :icon="ICONS[chosen.device.kind]" />
          {{ chosen.device.name }}
          <v-spacer />
          <v-chip :color="chosen.color" size="small" variant="flat">{{ chosen.status }}</v-chip>
        </v-card-title>

        <v-card-subtitle>{{ chosen.device.model }}</v-card-subtitle>
      </v-card-item>

      <v-card-text>
        <v-table density="compact">
          <tbody>
            <tr><th>Address</th><td>{{ chosen.device.ip ?? 'not known yet' }}</td></tr>
            <tr v-if="chosen.device.port"><th>Switch port</th><td>{{ chosen.device.port }}</td></tr>
            <tr v-for="fact in chosen.facts" :key="fact"><th /><td>{{ fact }}</td></tr>
            <tr v-if="chosen.device.web"><th>Web page</th><td><a :href="chosen.device.web" rel="noopener" target="_blank">{{ chosen.device.web }}</a></td></tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>
  </v-container>
</template>

<script setup lang="ts">
  import type { Node } from './network'
  import HealthCard from './components/HealthCard.vue'
  import NetworkTree from './components/NetworkTree.vue'
  import { stateColor } from './health'
  import { byPort, deviceNode, ICONS, LAB_NETWORK, moduleNode } from './network'
  import { BASE } from './sections'
  import { useHealth } from './useHealth'
  import { useLine } from './useLine'
  import { useNetwork } from './useNetwork'
  import { useTable } from './useTable'

  const { loading, error, refresh } = useLine()
  const { list } = useHealth()
  const { probes, now } = useNetwork()
  const { message, connected, age, fresh } = useTable()
  const selected = ref('')

  const device = (id: string) => LAB_NETWORK.find(item => item.id === id)!
  const trunk = computed(() => ['router', 'switch'].map(id => deviceNode(device(id), probes.value[id], now.value)))

  /** The planar table, as its controller publishes it (the PMC itself is not asked). */
  const table = computed<Node>(() => {
    const base = deviceNode(device('table'), probes.value.table, now.value)
    if (!message.value || age.value === undefined) {
      return { ...base, status: connected.value ? 'no data' : base.status, facts: [...(device('table').ip ? [] : ['PMC address to come']), connected.value ? 'the controller has not published' : 'no MQTT connection'] }
    }
    const live = fresh.value
    return {
      ...base,
      status: live ? message.value.table.state : 'quiet',
      color: live ? stateColor(message.value.table.state) : 'warning',
      facts: [`${message.value.shuttles.length} shuttles`, `published ${Math.round(age.value)} s ago`, ...(device('table').ip ? [device('table').ip!] : ['PMC address to come'])],
    }
  })

  const modules = computed(() => byPort(list.value.map(reading => moduleNode(reading, now.value))))
  const branches = computed<Node[]>(() => [
    deviceNode(device('server'), probes.value.server, now.value, [`MQTT ${connected.value ? 'connected' : 'not connected'}`]),
    table.value,
    ...LAB_NETWORK.filter(item => item.kind === 'robot').map(item => deviceNode(item, probes.value[item.id], now.value)),
    ...modules.value,
  ])
  const chosen = computed(() => [...trunk.value, ...branches.value].find(node => node.device.id === selected.value))

  const counts = computed(() => {
    const found: Record<string, number> = {}
    for (const node of modules.value) {
      found[node.status] = (found[node.status] ?? 0) + 1
    }
    return found
  })
  const colors = computed(() => Object.fromEntries(modules.value.map(node => [node.status, node.color])))
</script>

<style scoped>
th { width: 120px; font-weight: 500; }
</style>
