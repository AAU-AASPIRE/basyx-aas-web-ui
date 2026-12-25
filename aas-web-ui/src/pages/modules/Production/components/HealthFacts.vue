<template>
  <v-alert
    v-if="reading.error"
    class="mb-3"
    density="compact"
    type="error"
    variant="tonal"
  >No answer from {{ reading.service.url }}: {{ reading.error }}</v-alert>

  <v-alert
    v-else-if="health && health.problems.length > 0 && !quiet"
    class="mb-3"
    density="compact"
    type="warning"
    variant="tonal"
  >
    <div v-for="problem in health.problems" :key="problem">{{ problem }}</div>
  </v-alert>

  <template v-if="health">
    <div class="d-flex flex-wrap ga-2 mb-3">
      <v-chip
        v-if="!quiet"
        :color="stateColor(health.module?.state)"
        prepend-icon="mdi-state-machine"
        size="small"
        variant="tonal"
      >{{ health.module?.state ?? 'state unknown' }}</v-chip>

      <v-chip v-if="health.module?.occupied !== undefined" prepend-icon="mdi-lock-outline" size="small" variant="tonal">{{ health.module.occupied ? 'occupied' : 'free' }}</v-chip>

      <v-chip
        v-for="(homed, axis) in health.module?.homed ?? {}"
        :key="axis"
        :color="homed ? 'success' : 'warning'"
        prepend-icon="mdi-home-outline"
        size="small"
        variant="tonal"
      >{{ axis }} {{ homed ? 'homed' : 'not homed' }}</v-chip>
    </div>

    <v-table class="mb-2" density="compact">
      <tbody>
        <tr><th>Program</th><td>{{ health.program?.application ?? 'none' }}<span v-if="health.program?.blocks" class="text-medium-emphasis"> · {{ health.program.blocks }} blocks · {{ when(health.program.modified) }}</span></td></tr>
        <tr><th>Skills</th><td><span v-for="(state, skill) in health.module?.skills ?? {}" :key="skill" class="mr-3">{{ skill }} <span class="text-medium-emphasis">{{ state }}</span></span></td></tr>
        <tr><th>Ports</th><td>OPC UA {{ health.ports.opcua ? 'open' : 'closed' }} · management {{ health.ports.management ? 'open' : 'closed' }}</td></tr>
        <tr v-if="health.devices"><th>Devices</th><td><div v-for="(device, name) in health.devices" :key="name">{{ name }} <span class="text-medium-emphasis">{{ device.address }}</span> <span v-if="device.connected !== undefined" :class="device.connected ? 'text-success' : 'text-error'">{{ device.connected ? 'connected' : 'no answer' }}</span></div></td></tr>
        <tr v-if="health.containers"><th>Containers</th><td><span v-for="container in health.containers" :key="container.name" class="mr-3">{{ container.name }} <span :class="container.state === 'running' ? 'text-success' : 'text-error'">{{ container.status }}</span></span></td></tr>
        <tr v-if="health.pi"><th>Computer</th><td>{{ pi }}</td></tr>
      </tbody>
    </v-table>
  </template>

  <div class="text-body-small text-medium-emphasis">{{ reading.okAt ? `Last answer ${when(new Date(reading.okAt).toISOString())}` : 'No answer yet' }}</div>
</template>

<script setup lang="ts">
  import type { Reading } from '../useHealth'
  import { duration, stateColor } from '../health'

  /** What a module's own service says of it. ``quiet``: its state and problems are shown elsewhere already. */
  const props = defineProps<{ reading: Reading, quiet?: boolean }>()
  const health = computed(() => props.reading.health)

  const percent = (value: number) => `${Math.round(value * 100)} %`
  const pi = computed(() => {
    const { temperature_c: warm, load, memory_used: memory, disk_used: disk, uptime_s: up } = health.value?.pi ?? {}
    return [
      warm !== undefined && `${warm.toFixed(0)} °C`,
      load?.[0] !== undefined && `load ${load[0].toFixed(2)}`,
      memory !== undefined && `memory ${percent(memory)}`,
      disk !== undefined && `disk ${percent(disk)}`,
      up !== undefined && `up ${duration(up)}`,
    ].filter(Boolean).join(' · ')
  })

  function when (iso: string | undefined): string {
    return iso ? new Date(iso).toLocaleString() : '–'
  }
</script>

<style scoped>
th { width: 104px; font-weight: 500; }
th, td { vertical-align: top; padding-block: 6px !important; height: auto !important; }
td { white-space: normal; }
td span { display: inline-block; }
</style>
