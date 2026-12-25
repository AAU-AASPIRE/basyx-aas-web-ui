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

      <v-select
        density="compact"
        :hint="hint"
        :items="ways"
        :label="'In a live run'"
        :model-value="way"
        persistent-hint
        variant="outlined"
        @update:model-value="choose"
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

      <v-btn
        v-if="measured"
        class="justify-start"
        size="small"
        variant="tonal"
        @click="set({ time: { mean: measured.mean, spread: measured.spread } })"
      >
        Take the {{ digits(measured.mean, 1) }} s measured on {{ measured.n }} vials
      </v-btn>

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
  import type { LineModule, Source } from '../engine/config'
  import { KINDS, PLACE_NAMES } from '../engine/config'
  import { digits } from '../format'
  import { about, candidates } from '../useField'
  import { useSimulation } from '../useSimulation'
  import AmountField from './AmountField.vue'

  /** The selected module's own settings. */
  const { line, selected, freePlaces, changeModule, moveModule, removeModule, field, followed, fieldLacks, services } = useSimulation()

  const module = computed(() => line.value.modules.find(module => module.place === selected.value))
  const time = computed(() => module.value?.time ?? KINDS[module.value?.kind ?? 'filling'].time)
  const places = computed(() => PLACE_NAMES.filter(place => place === selected.value || freePlaces.value.includes(place)))

  // Which real module it is, and what it does in a live run: simulated only, simulated as the real one goes, or the real one itself.
  watch(module, found => {
    followed.value ||= found !== undefined
  }, { immediate: true })
  const reals = computed(() => module.value ? candidates(module.value, line.value.modules, field.reals.value) : [])
  const way = computed(() => module.value?.source ? `${module.value.source} ${module.value.aas}` : '')
  const ways = computed(() => {
    const found = [{ value: '', title: 'Simulated', props: {} }]
    for (const { aas, name } of reals.value) {
      found.push(
        { value: `shadow ${aas}`, title: `Simulated, follows ${name}`, props: {} },
        { value: `real ${aas}`, title: `${name} itself`, props: { disabled: !services.value.agents.commands, subtitle: services.value.agents.commands ? 'Its axis moves' : 'The service was started without --commands' } },
      )
    }
    if (found.every(({ value }) => value !== way.value)) { // not told of now
      found.push({ value: way.value, title: module.value?.source === 'real' ? 'The real one' : 'Simulated, follows the real one', props: {} })
    }
    return found
  })
  const real = computed(() => module.value?.source ? field.of(module.value.aas) : undefined)
  const measured = computed(() => real.value?.took && real.value.took.n >= 3 ? real.value.took : undefined)
  const hint = computed(() => {
    if (real.value) {
      return `Now: ${about(real.value)}`
    }
    return fieldLacks.value || (reals.value.length > 0 ? 'Runs computed ahead only ever simulate it' : 'No real module of this kind is known')
  })
  function choose (value: string) {
    const [source, aas] = value.split(' ')
    set(aas ? { source: source as Source, aas } : { source: undefined })
  }

  function set (values: Partial<LineModule>) {
    if (module.value) {
      changeModule(module.value.place, module => Object.assign(module, values))
    }
  }
</script>

<style scoped>
.fields { display: grid; gap: 12px; }
</style>
