<template>
  <v-card border class="mb-4" flat rounded="lg">
    <v-card-text class="bar">
      <div>
        <div class="text-body-small text-medium-emphasis mb-1">The line is</div>

        <v-btn-toggle
          aria-label="The line is"
          color="primary"
          density="compact"
          mandatory
          :model-value="mode"
          variant="outlined"
          @update:model-value="setMode"
        >
          <v-btn v-for="(name, value) in MODES" :key="value" size="small" :value="value">{{ name }}</v-btn>
        </v-btn-toggle>

        <p class="note mt-2">{{ says }}</p>
      </div>

      <div>
        <div class="text-body-small text-medium-emphasis mb-1">Run by</div>

        <v-select
          aria-label="Run by"
          density="compact"
          :disabled="shadowing || live.running.value"
          hide-details
          :items="controls"
          :model-value="line.control"
          variant="outlined"
          @update:model-value="change(line => { line.control = $event })"
        />

        <p class="note mt-2">{{ shadowing ? 'Whoever runs the real line: it is only watched here' : CONTROL_NOTES[line.control] }}</p>
      </div>

      <div>
        <div class="text-body-small text-medium-emphasis mb-1">Computed by</div>

        <v-btn-toggle
          v-model="engine"
          aria-label="Computed by"
          color="primary"
          density="compact"
          :disabled="shadowing || live.running.value"
          mandatory
          variant="outlined"
        >
          <v-btn size="small" value="real">The real code</v-btn>
          <v-btn size="small" value="model">Quick model</v-btn>
        </v-btn-toggle>

        <p class="note mt-2">{{ computes }}</p>
      </div>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { Control } from '../engine/config'
  import { CONTROL } from '../engine/config'
  import { MODES, useSimulation } from '../useSimulation'

  /** What the line of this page is, who runs it and what computes that: the same choices for every run and result below. */
  const { line, change, engine, service, mode, setMode, shadowing, live } = useSimulation()

  const CONTROL_NOTES: Record<Control, string> = {
    agents: 'Each vial asks, books and orders for itself',
    scheduler: 'The lab\'s own: bt-controller plans the batch, plans again when something changes and sends the calls',
    central: 'Knows everything and only sends orders; not the lab\'s scheduler',
  }
  const controls = Object.entries(CONTROL).map(([value, title]) => ({ value, title }))

  const says = computed(() => {
    const { modules } = line.value
    const [follow, real] = [modules.filter(({ source }) => source === 'shadow').length, modules.filter(({ source }) => source === 'real').length]
    if (mode.value === 'shadow') {
      return 'A digital shadow: the real line as its own data has it. Nothing is sent to it'
    }
    if (mode.value === 'simulation') {
      return 'A digital model: nothing here comes from the real modules or goes to them'
    }
    const parts = [follow > 0 && `${follow} ${follow === 1 ? 'follows its real one' : 'follow their real ones'}`, real > 0 && `${real} ${real === 1 ? 'is the real one and moves' : 'are the real ones and move'}`].filter(Boolean).join(', ')
    return `Of ${modules.length} stations ${parts}, in a live run${real > 0 ? ': a digital twin where they are' : ''}`
  })
  const computes = computed(() => {
    if (shadowing.value) {
      return 'Nothing is computed: it is measured'
    }
    if (line.value.control === 'central') {
      return 'This controller is only in the quick model'
    }
    if (engine.value === 'model') {
      return 'Answers at once, simplified. No live runs'
    }
    return service.value.state === 'away' ? 'Its service does not answer: the quick model stands in' : 'The lab\'s own programs on a simulated table'
  })
</script>

<style scoped>
.bar { display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 12px 32px; }
.note { margin-bottom: 0; font-size: 13px; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
@media (max-width: 1000px) { .bar { grid-template-columns: minmax(0, 1fr); } }
</style>
