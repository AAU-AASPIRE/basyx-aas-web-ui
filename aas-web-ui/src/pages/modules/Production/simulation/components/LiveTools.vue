<template>
  <v-card border flat rounded="lg">
    <v-tabs v-model="tab" color="primary" density="compact" grow>
      <v-tab value="stations">Stations</v-tab>
      <v-tab value="stock">Stock</v-tab>
      <v-tab value="shuttles">Shuttles</v-tab>
    </v-tabs>

    <v-divider />

    <template v-if="tab === 'stations'">
      <v-list density="compact">
        <v-list-item
          v-for="station in stations"
          :key="station.aas"
          :active="windows.some(({ id }) => id === station.aas)"
          @click="openWindow(station.aas)"
        >
          <template #prepend><LinePicture class="mr-3" :name="station.name" /></template>
          <v-list-item-title>{{ station.name }}</v-list-item-title>
          <v-list-item-subtitle>{{ station.where }}</v-list-item-subtitle>
          <div v-if="station.troubles.length > 0" class="text-body-small trouble">{{ station.troubles[0] }}{{ station.troubles.length > 1 ? ` (and ${station.troubles.length - 1} more)` : '' }}</div>
          <div v-else-if="station.real?.doing || station.real?.took" class="text-body-small text-medium-emphasis">{{ [station.real.doing && `${station.real.doing} runs`, station.real.took && `${digits(station.real.took.mean, 1)} s a vial`].filter(Boolean).join(', ') }}</div>

          <template #append>
            <v-chip :color="station.real?.connected ? stateColor(station.state) : 'error'" size="small" variant="tonal">{{ station.state }}</v-chip>
          </template>
        </v-list-item>
      </v-list>

      <v-card-text v-if="stations.length === 0">No module is placed on this table yet.</v-card-text>

      <v-divider />

      <v-card-text>
        <p v-if="fieldLacks" class="text-body-small text-medium-emphasis mb-3">{{ fieldLacks }}: the states come from the modules' own services every 3 s, without the times of the steps.</p>

        <v-btn
          :disabled="field.reals.value.length === 0"
          prepend-icon="mdi-chart-timeline"
          size="small"
          title="Makes this line the simulated one: in a live run its stations then follow the real ones"
          variant="tonal"
          @click="useReal"
        >Simulate this line</v-btn>
      </v-card-text>
    </template>

    <div v-else-if="tab === 'stock'" class="cards">
      <StockCard />
      <RejectCard />
    </div>

    <ShuttlesCard
      v-else
      class="plain"
      :selected="shuttle"
      :shuttles="message?.shuttles ?? []"
      @select="pickShuttle"
    />
  </v-card>
</template>

<script setup lang="ts">
  import RejectCard from '../../components/RejectCard.vue'
  import ShuttlesCard from '../../components/ShuttlesCard.vue'
  import StockCard from '../../components/StockCard.vue'
  import { stateColor } from '../../health'
  import { digits } from '../format'
  import { useSimulation } from '../useSimulation'

  /** Beside the real line's picture: its stations, what they use up and its shuttles. A click opens the window of one over the picture. */
  const { realLine, windows, openWindow, field, fieldLacks, useReal } = useSimulation()
  const { stations, table: { message } } = realLine.value!
  const tab = ref<'stations' | 'stock' | 'shuttles'>('stations')

  const shuttle = computed(() => message.value?.shuttles.find(({ id }) => windows.value.at(-1)?.id === id)?.name)
  function pickShuttle (name: string) {
    const id = message.value?.shuttles.find(shuttle => shuttle.name === name)?.id
    if (id !== undefined) {
      openWindow(id)
    }
  }
</script>

<style scoped>
.trouble { color: rgb(var(--v-theme-error)); white-space: normal; }
.cards { display: grid; gap: 12px; padding: 12px; }
.plain { border: 0 !important; }
</style>
