<template>
  <v-card border flat rounded="lg" title="Line">
    <v-card-text class="fields pt-0">
      <AmountField
        label="Shuttles"
        :max="MOST_SHUTTLES"
        :min="1"
        :value="line.shuttles"
        @change="set({ shuttles: $event })"
      />

      <AmountField
        label="Vials in the batch"
        :max="200"
        :min="1"
        :value="line.vials"
        @change="set({ vials: $event })"
      />

      <v-select
        density="compact"
        :hint="HINTS[line.control]"
        :items="items(CONTROL)"
        label="Run by"
        :model-value="line.control"
        persistent-hint
        variant="outlined"
        @update:model-value="set({ control: $event })"
      />

      <v-select
        density="compact"
        :disabled="ownWay"
        :hint="ownWay ? 'The calls to the modules take as long as measured in the lab on 24 Dec 2026' : NETWORKS[line.network].note"
        :items="networks"
        label="Messages"
        :model-value="line.network"
        persistent-hint
        variant="outlined"
        @update:model-value="set({ network: $event })"
      />

      <AmountField
        label="Rejected by inspection"
        :max="100"
        :min="0"
        :places="1"
        unit="%"
        :value="100 * line.reject"
        @change="set({ reject: $event / 100 })"
      />
    </v-card-text>

    <v-expansion-panels flat>
      <v-expansion-panel title="More">
        <v-expansion-panel-text>
          <div class="fields">
            <p v-if="ownWay" class="note">The scheduler plans the whole batch: how a station is chosen, who goes first and how far a vial looks ahead are the agents' ways.</p>

            <v-select
              density="compact"
              :disabled="ownWay"
              hide-details
              :items="items(POLICIES)"
              label="Station chosen by"
              :model-value="line.policy"
              variant="outlined"
              @update:model-value="set({ policy: $event })"
            />

            <v-select
              density="compact"
              :disabled="ownWay"
              hide-details
              :items="items(RULES)"
              label="Who goes first"
              :model-value="line.rule"
              variant="outlined"
              @update:model-value="set({ rule: $event })"
            />

            <AmountField
              v-for="field in more"
              :key="field.label"
              v-bind="field"
              @change="field.set($event)"
            />

            <v-select
              density="compact"
              hide-details
              :items="RECIPE.map(kind => ({ value: kind, title: KINDS[kind].name }))"
              label="The vial's steps"
              :model-value="line.recipe"
              multiple
              variant="outlined"
              @update:model-value="setRecipe"
            />
          </div>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
  </v-card>
</template>

<script setup lang="ts">
  import type { Control, Kind, LineConfig } from '../engine/config'
  import { CONTROL, KINDS, MOST_SHUTTLES, NETWORKS, POLICIES, RECIPE, RULES } from '../engine/config'
  import { MOTION } from '../engine/table'
  import { useSimulation } from '../useSimulation'
  import AmountField from './AmountField.vue'

  /** What the line is made of beside its modules, and how it is run. */
  const { line, change } = useSimulation()

  const HINTS: Record<Control, string> = {
    agents: 'Each vial asks, books and orders for itself',
    scheduler: 'The lab\'s own: bt-controller plans the batch, plans again when something changes and sends the calls',
    central: 'Knows everything and only sends orders. In the quick model only; not the lab\'s scheduler and behaviour trees',
  }
  /** Whether the line is run by the lab's scheduler, which takes nothing from the agents' settings. */
  const ownWay = computed(() => line.value.control === 'scheduler')

  function items<T extends string> (of: Record<T, string>) {
    return (Object.entries(of) as [T, string][]).map(([value, title]) => ({ value, title }))
  }
  const networks = Object.entries(NETWORKS).map(([value, { name }]) => ({ value, title: name }))

  function set (values: Partial<LineConfig>) {
    change(line => Object.assign(line, values))
  }
  const motion = computed(() => ({ ...MOTION, ...line.value.motion }))
  const more = computed(() => [
    { label: 'Looks ahead', disabled: ownWay.value, value: line.value.lookAhead, min: 0, max: 3, unit: 'steps', set: (lookAhead: number) => set({ lookAhead }) },
    { label: 'Loading', value: line.value.load, min: 0, max: 60, places: 1, unit: 's', set: (load: number) => set({ load }) },
    { label: 'Unloading', value: line.value.unload, min: 0, max: 60, places: 1, unit: 's', set: (unload: number) => set({ unload }) },
    { label: 'Shuttle speed', value: motion.value.speed / 1000, min: 0.05, max: 2, step: 0.05, places: 2, unit: 'm/s', set: (speed: number) => set({ motion: { ...line.value.motion, speed: 1000 * speed } }) },
    { label: 'Each move adds', value: motion.value.overhead, min: 0, max: 3, step: 0.05, places: 2, unit: 's', set: (overhead: number) => set({ motion: { ...line.value.motion, overhead } }) },
  ])

  /** The steps in the order of the process, however they were ticked. */
  function setRecipe (kinds: Kind[]) {
    set({ recipe: RECIPE.filter(kind => kinds.includes(kind)) })
  }
</script>

<style scoped>
.fields { display: grid; gap: 12px; }
.note { font-size: 13px; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
</style>
