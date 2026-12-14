<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Live</h1>
        <p class="text-body-medium">The line as it runs: the table, the modules round it and the shuttles with their products.</p>
      </div>

      <v-spacer />

      <v-select
        v-if="lines.length > 1"
        v-model="lineId"
        density="compact"
        hide-details
        item-title="name"
        item-value="id"
        :items="lines.map(item => ({ name: label(item.shell), id: item.shell.id }))"
        label="Production line"
        max-width="320"
        variant="outlined"
      />

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="refresh">Read the AAS server again</v-btn>
    </div>

    <LineControls class="mb-4" :connected="false" />

    <v-alert
      v-if="error"
      class="mb-3"
      density="compact"
      type="warning"
      variant="tonal"
    >{{ error }}</v-alert>

    <v-alert
      v-if="!table"
      class="mb-3"
      density="compact"
      type="info"
      variant="tonal"
    >
      The AAS server has no planar table: the lab's table ({{ LAB_TABLE.columns }} by {{ LAB_TABLE.rows }} flyways of {{ LAB_TABLE.pitch }} mm) is drawn, and the modules where they registered.
    </v-alert>

    <v-row>
      <v-col cols="12" lg="8">
        <v-card border flat rounded="lg">
          <TableBoard
            aria-label="The planar table with the modules round it"
            :geometry="board.geometry"
            :modules="board.modules"
            :selected="selected"
            @select="selected = $event.id"
          />
        </v-card>
      </v-col>

      <v-col cols="12" lg="4">
        <v-card border flat rounded="lg" title="Modules">
          <v-list density="compact">
            <v-list-item
              v-for="item in board.modules"
              :key="item.id"
              :active="selected === item.id"
              :subtitle="`${item.pose.x}, ${item.pose.y} mm · ${item.pose.yaw}°`"
              :title="item.name"
              @click="selected = item.id"
            >
              <template #append><v-chip :color="item.color" size="small" variant="tonal">{{ item.state ?? 'no state' }}</v-chip></template>
            </v-list-item>
          </v-list>

          <v-card-text v-if="board.modules.length === 0">No module is placed on this table yet.</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
  import type { BoardModule } from './components/TableBoard.vue'
  import { label } from '../Configurator/model'
  import LineControls from './components/LineControls.vue'
  import TableBoard from './components/TableBoard.vue'
  import { stateColor } from './health'
  import { useHealth } from './useHealth'
  import { LAB_TABLE, labGeometry, useLine } from './useLine'

  const { loading, error, lineId, lines, table, geometry, modules, refresh } = useLine()
  const { list } = useHealth()

  const selected = ref('')

  /** The table and its modules: from the AAS where it has them, else the lab's table and the modules'
   * registered places (their module services); each module's state from its module service. */
  const board = computed(() => {
    const byId = new Map(list.value.map(reading => [reading.service.id, reading]))
    const state = (id: string) => byId.get(id)?.health?.module?.state
    const placed: BoardModule[] = modules.value.map(item => ({ id: item.id, name: item.name, pose: item.pose, state: state(item.id), color: stateColor(state(item.id)) }))
    if (table.value && geometry.value) {
      return { geometry: geometry.value, modules: placed }
    }
    const registered: BoardModule[] = list.value.flatMap(reading => reading.position?.pose
      ? [{ id: reading.service.id, name: reading.health?.module?.name ?? reading.service.name, pose: reading.position.pose, state: state(reading.service.id), color: stateColor(state(reading.service.id)) }]
      : [])
    return { geometry: labGeometry(), modules: registered }
  })
</script>
