<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Agents (MAS)</h1>
        <p class="text-body-medium">The agents as they run: each resource's state and bookings, and the journal's entries and the line's events as they come. Step by step shows on a recording how they talk and decide.</p>
      </div>

      <v-spacer />

      <v-btn-toggle
        v-model="view"
        aria-label="View"
        density="compact"
        mandatory
        variant="outlined"
      >
        <v-btn prepend-icon="mdi-access-point" value="live">Live</v-btn>
        <v-btn prepend-icon="mdi-play-circle-outline" value="story">Step by step</v-btn>
      </v-btn-toggle>
    </div>

    <StorySection v-if="view === 'story'" />

    <template v-else>
      <div class="d-flex align-center ga-2 mb-4 text-body-small">
        <v-icon :color="connected ? 'success' : 'error'" icon="mdi-circle" size="x-small" />
        <span v-if="connected">Connected to the agents' Zenoh router through {{ endpoint }}</span>
        <span v-else>No connection to the agents' Zenoh router ({{ endpoint || 'not set' }}){{ error ? `: ${error}` : '' }}</span>
      </div>

      <v-row>
        <v-col cols="12" lg="4">
          <v-card border flat rounded="lg" title="Resources">
            <v-list density="compact">
              <v-list-item v-for="item in resourceList" :key="item.resource" :subtitle="item.subtitle" :title="item.resource">
                <template #prepend><LinePicture class="mr-3" :name="item.resource" /></template>
                <template #append><v-chip :color="item.color" size="small" variant="tonal">{{ item.chip }}</v-chip></template>
              </v-list-item>
            </v-list>

            <v-card-text v-if="resourceList.length === 0">No resource agent has published its state.</v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" lg="8">
          <v-card border flat rounded="lg">
            <v-card-title class="d-flex align-center ga-3">
              <span>Log</span>
              <v-spacer />

              <v-text-field
                v-model="filter"
                clearable
                density="compact"
                hide-details
                label="Filter (agent, kind, unit, text)"
                max-width="320"
                prepend-inner-icon="mdi-magnify"
                variant="outlined"
              />
            </v-card-title>

            <v-table class="log" density="compact" fixed-header height="calc(100vh - 330px)">
              <thead><tr><th>Time</th><th>Agent</th><th>Kind</th><th>What</th></tr></thead>

              <tbody>
                <tr v-for="(line, i) in shown" :key="i">
                  <td class="text-no-wrap">{{ when(line.time) }}</td>
                  <td class="text-no-wrap">{{ line.agent }}</td>
                  <td class="text-no-wrap"><v-chip :color="kindColor(line.kind)" size="x-small" variant="tonal">{{ line.kind }}</v-chip></td>
                  <td>{{ line.text }}<span v-if="line.unit" class="text-medium-emphasis"> · unit {{ line.unit.slice(0, 8) }}</span></td>
                </tr>
              </tbody>
            </v-table>

            <v-card-text v-if="log.length === 0">Nothing yet: the entries appear as the agents trace them.</v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>

<script setup lang="ts">
  import type { ResourceState } from './useAgents'
  import { machineState } from './gateway'
  import { stateColor } from './health'
  import { useAgents } from './useAgents'

  const { log, resources, connected, error, endpoint } = useAgents()
  const StorySection = defineAsyncComponent(() => import('./story/StorySection.vue'))
  const view = ref<'live' | 'story'>('live')
  const filter = ref('')

  const resourceList = computed(() => Object.values(resources.value)
    .map(state => ({
      resource: state.resource,
      chip: chipText(state),
      color: connected.value ? chipColor(state) : 'grey',
      subtitle: `${state.bookings?.length ?? 0} bookings${state.holds?.length ? ` · holds ${state.holds.join(', ')}` : ''}`,
    }))
    .toSorted((a, b) => a.resource.localeCompare(b.resource)))

  function chipText (state: ResourceState): string {
    if (state.module || state.connected === false) {
      return machineState({ ...state, state: state.module })
    }
    if (state.busy) {
      return 'busy'
    }
    return state.available ? 'available' : 'unavailable'
  }

  /** Unplugged red, waiting for a reset amber, else its module's state. */
  function chipColor (state: ResourceState): string {
    if (state.connected === false) {
      return 'error'
    }
    if (state.waits_for_reset) {
      return 'warning'
    }
    return state.module ? stateColor(state.module) : (state.available ? 'success' : 'grey')
  }

  const shown = computed(() => {
    const needle = filter.value?.toLowerCase() ?? ''
    return needle ? log.value.filter(line => `${line.agent} ${line.kind} ${line.unit ?? ''} ${line.text}`.toLowerCase().includes(needle)) : log.value
  })

  function when (time?: number): string {
    return time === undefined ? '' : new Date(time * 1000).toLocaleTimeString()
  }

  function kindColor (kind: string): string {
    return ({ decision: 'primary', error: 'error', sent: 'info', received: 'info', lifecycle: 'grey' } as Record<string, string>)[kind] ?? 'secondary'
  }
</script>

<style scoped>
.log td { vertical-align: top; }
</style>
