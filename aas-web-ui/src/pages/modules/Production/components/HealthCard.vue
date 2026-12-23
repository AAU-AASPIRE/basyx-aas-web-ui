<template>
  <v-card border flat rounded="lg">
    <v-card-item>
      <template #prepend><LinePicture :name="health?.module?.name ?? reading.service.name" :size="48" /></template>

      <v-card-title class="d-flex align-center ga-2">
        {{ health?.module?.name ?? reading.service.name }}
        <v-spacer />
        <v-chip :color="color ?? verdictColor[verdict(reading.health, reading.error)]" size="small" variant="flat">{{ shown }}</v-chip>
      </v-card-title>

      <v-card-subtitle>{{ reading.service.host }}<template v-if="reading.position"> · {{ reading.position.port }}, {{ reading.position.side }} {{ reading.position.flyway }}</template></v-card-subtitle>
    </v-card-item>

    <v-card-text>
      <v-alert
        v-if="reading.error"
        class="mb-3"
        density="compact"
        type="error"
        variant="tonal"
      >No answer from {{ reading.service.url }}: {{ reading.error }}</v-alert>

      <v-alert
        v-else-if="health && health.problems.length > 0"
        class="mb-3"
        density="compact"
        type="warning"
        variant="tonal"
      >
        <div v-for="problem in health.problems" :key="problem">{{ problem }}</div>
      </v-alert>

      <template v-if="health">
        <div class="d-flex flex-wrap ga-2 mb-3">
          <v-chip :color="stateColor(health.module?.state)" prepend-icon="mdi-state-machine" size="small" variant="tonal">{{ health.module?.state ?? 'state unknown' }}</v-chip>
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
            <tr><th>Containers</th><td><span v-for="container in health.containers ?? []" :key="container.name" class="mr-3">{{ container.name }} <span :class="container.state === 'running' ? 'text-success' : 'text-error'">{{ container.status }}</span></span></td></tr>
            <tr v-if="health.pi"><th>Pi</th><td>{{ health.pi.temperature_c?.toFixed(0) }} °C · load {{ health.pi.load?.[0]?.toFixed(2) }} · memory {{ percent(health.pi.memory_used) }} · disk {{ percent(health.pi.disk_used) }} · up {{ duration(health.pi.uptime_s) }}</td></tr>
          </tbody>
        </v-table>
      </template>

      <div class="text-body-small text-medium-emphasis">{{ reading.okAt ? `Last answer ${when(new Date(reading.okAt).toISOString())}` : 'No answer yet' }}</div>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { Reading } from '../useHealth'
  import { duration, stateColor, verdict, verdictColor } from '../health'

  /** ``status`` and ``color``: as the overview judges the module (stale when it stopped answering), else its service's own. */
  const props = defineProps<{ reading: Reading, status?: string, color?: string }>()

  const health = computed(() => props.reading.health)
  const shown = computed(() => props.status ?? verdict(props.reading.health, props.reading.error))

  function percent (value: number | undefined): string {
    return value === undefined ? '–' : `${Math.round(value * 100)} %`
  }

  function when (iso: string | undefined): string {
    return iso ? new Date(iso).toLocaleString() : '–'
  }
</script>

<style scoped>
th { width: 110px; font-weight: 500; vertical-align: top; }
td span { white-space: nowrap; }
</style>
