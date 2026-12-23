<template>
  <v-card v-if="module" border flat rounded="lg">
    <v-card-title class="d-flex align-center ga-2">
      <span>{{ KINDS[module.kind].name }} at {{ module.place }}</span>
      <v-spacer />

      <v-btn
        aria-label="Take away"
        icon="mdi-delete-outline"
        size="small"
        title="Take away"
        variant="text"
        @click="removeModule(module.place)"
      />
    </v-card-title>

    <v-card-text class="fields pt-0">
      <v-select
        density="compact"
        hide-details
        :items="places"
        label="Place"
        :model-value="module.place"
        variant="outlined"
        @update:model-value="moveModule(module.place, $event)"
      />

      <AmountField
        label="Time per vial"
        :max="600"
        :min="0.1"
        :places="2"
        unit="s"
        :value="time.mean"
        @change="set({ time: { ...time, mean: $event } })"
      />

      <AmountField
        label="Its spread (standard deviation)"
        :max="100"
        :min="0"
        :places="2"
        :step="0.1"
        unit="s"
        :value="time.spread"
        @change="set({ time: { ...time, spread: $event } })"
      />

      <AmountField
        label="A fault every (0: none)"
        :max="10000"
        :min="0"
        unit="vials"
        :value="module.faultEvery ?? 0"
        @change="set({ faultEvery: $event })"
      />

      <AmountField
        v-if="module.faultEvery"
        label="Back after"
        :max="3600"
        :min="1"
        :step="10"
        unit="s"
        :value="module.repair ?? 60"
        @change="set({ repair: $event })"
      />
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { LineModule } from '../engine/config'
  import { KINDS, PLACE_NAMES } from '../engine/config'
  import { useSimulation } from '../useSimulation'
  import AmountField from './AmountField.vue'

  /** The selected module's own settings. */
  const { line, selected, freePlaces, changeModule, moveModule, removeModule } = useSimulation()

  const module = computed(() => line.value.modules.find(module => module.place === selected.value))
  const time = computed(() => module.value?.time ?? KINDS[module.value?.kind ?? 'filling'].time)
  const places = computed(() => PLACE_NAMES.filter(place => place === selected.value || freePlaces.value.includes(place)))

  function set (values: Partial<LineModule>) {
    if (module.value) {
      changeModule(module.value.place, module => Object.assign(module, values))
    }
  }
</script>

<style scoped>
.fields { display: grid; gap: 12px; }
</style>
