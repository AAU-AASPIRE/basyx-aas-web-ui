<template>
  <div>
    <v-alert
      v-if="problems.length > 0"
      class="mb-4"
      density="compact"
      type="error"
      variant="tonal"
    >
      {{ problems.join('; ') }}.
      <template v-if="line.modules.length < 6"> Drag a module from the catalogue to the table.</template>
    </v-alert>

    <v-progress-linear v-else-if="!outcome" class="mb-4" color="primary" indeterminate />

    <v-alert
      v-else-if="outcome.failed > 0"
      class="mb-4"
      density="compact"
      type="error"
      variant="tonal"
    >{{ outcome.failed }} of {{ outcome.runs }} runs did not come to their end: {{ outcome.why }}.</v-alert>

    <template v-if="outcome && means">
      <div class="text-display-small font-weight-medium">{{ digits(means.rate.mean) }}</div>
      <div class="text-body-medium">good vials an hour (± {{ digits(means.rate.half ?? 0, 1) }})</div>
      <p class="note mt-1">{{ line.vials }} vials, run {{ SEEDS }} times. A line that keeps going makes {{ digits(means.steady.mean) }} an hour: a batch loses time on its first and last vials.</p>

      <dl class="figures my-4">
        <div v-for="[value, what] in figures" :key="what"><dt class="note">{{ what }}</dt><dd class="text-title-medium">{{ value }}</dd></div>
      </dl>

      <h3 class="text-title-small mb-2">How busy the modules are</h3>

      <div class="bars">
        <template v-for="station in stations" :key="station.id">
          <span>{{ station.id }}</span>

          <div class="track">
            <div class="busy" :style="{ width: `${100 * station.used}%` }" />
            <div v-if="station.down > 0" class="down" :style="{ width: `${100 * station.down}%` }" />

            <v-tooltip activator="parent" location="top">
              {{ station.id }} at {{ station.place }}: {{ digits(station.done, 1) }} vials, busy {{ digits(100 * station.used, 1) }} %{{ station.down > 0 ? `, stopped ${digits(100 * station.down, 1)} %` : '' }}
            </v-tooltip>
          </div>

          <span class="number">{{ digits(100 * station.used) }} %</span>
        </template>
      </div>

      <p class="note mt-2">{{ pace }}</p>

      <h3 class="text-title-small mt-5 mb-2">Where a vial's time goes</h3>

      <div class="parts-bar">
        <div v-for="part in parts" :key="part.name" :style="{ background: part.color, flexGrow: Math.max(0.001, part.seconds) }">
          <v-tooltip activator="parent" location="top">{{ part.name }}: {{ digits(part.seconds, 1) }} s, {{ digits(100 * part.seconds / means.flow.mean) }} %</v-tooltip>
        </div>
      </div>

      <div class="parts text-body-medium">
        <template v-for="part in parts" :key="part.name">
          <i :style="{ background: part.color }" /><span>{{ part.name }}</span><span class="number">{{ digits(part.seconds, 1) }} s</span>
        </template>
      </div>

      <h3 class="text-title-small mt-5 mb-2">What would help</h3>
      <p v-if="!ideas" class="note">Trying changes one at a time…</p>

      <div v-else class="ideas">
        <template v-for="idea in ideas" :key="idea.text">
          <button v-if="idea.use" class="link" type="button" @click="useIdea(idea)">{{ idea.text }}</button>
          <span v-else>{{ idea.text }}</span>

          <span class="number">
            {{ idea.gain.sure ? `${signed(idea.gain.mean)} %` : 'no difference' }}
            <v-tooltip activator="parent" location="left">{{ digits(idea.outcome.means?.rate.mean ?? 0) }} vials an hour ({{ signed(idea.gain.mean) }} ± {{ digits(idea.gain.half ?? 0, 1) }} %)</v-tooltip>
          </span>
        </template>
      </div>

      <v-alert
        v-if="layoutProblems.length > 0"
        class="mt-4"
        density="compact"
        type="warning"
        variant="tonal"
      >{{ upperFirst(layoutProblems.join('; ')) }}.</v-alert>

      <v-btn
        class="mt-4"
        prepend-icon="mdi-bookmark-plus-outline"
        size="small"
        variant="tonal"
        @click="keep(line, outcome)"
      >Keep for comparison</v-btn>

      <v-divider class="my-5" />
      <h3 class="text-title-small">Check with the agents</h3>
      <p class="note mb-2">Runs this line three times on the agents' own code and the planar controller's simulated table, without faults or rejects. Nothing real moves.</p>
      <AgentsCheck :config="line" :outcome="outcome" />
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useTheme } from 'vuetify'
  import { RECIPE } from '../engine/config'
  import { digits, plusMinus, signed, upperFirst } from '../format'
  import { SEEDS, useSimulation } from '../useSimulation'
  import AgentsCheck from './AgentsCheck.vue'

  /** What came of the line on the table. */
  const { line, played, problems, outcome, ideas, useIdea, keep } = useSimulation()
  const theme = useTheme()

  const means = computed(() => outcome.value?.means)
  const layoutProblems = computed(() => played.value?.log?.problems ?? [])
  const figures = computed(() => means.value
    ? [
      [`${plusMinus(means.value.span)} s`, 'for the batch'],
      [`${plusMinus(means.value.flow)} s`, 'on the line per vial'],
      [`${plusMinus(means.value.exposed, 1)} s`, 'filled and still open'],
      [digits(means.value.messages.mean / line.value.vials), 'messages per vial'],
    ] as const
    : [])
  const stations = computed(() => (means.value?.stations ?? []).toSorted((a, b) => RECIPE.indexOf(a.kind) - RECIPE.indexOf(b.kind)))
  const pace = computed(() => {
    const top = stations.value.toSorted((a, b) => b.used - a.used)[0]
    if (!top) {
      return ''
    }
    const several = stations.value.filter(station => station.kind === top.kind).length > 1
    return top.used > 0.75
      ? `${top.id} is busy ${digits(100 * top.used)} % of the time: ${several ? 'the modules of its kind set' : 'it sets'} the pace.`
      : `No module is busy more than ${digits(100 * top.used)} % of the time: the line waits for shuttles, not for modules.`
  })

  // The categorical colours in their order, each mode its own steps.
  const COLORS = { light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'] }
  const PARTS = [['work', 'Worked on'], ['handling', 'Loaded and unloaded'], ['move', 'Under way'], ['wait', 'Waiting for a place or a way'], ['talk', 'Agents talking']] as const
  const parts = computed(() => PARTS.map(([part, name], i) => ({ name, seconds: means.value?.parts[part] ?? 0, color: COLORS[theme.current.value.dark ? 'dark' : 'light'][i] })))
</script>

<style scoped>
.note { font-size: 13px; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
.number { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.figures { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; }
.figures > div { display: flex; flex-direction: column-reverse; }
.figures dd { margin: 0; }
.bars { display: grid; grid-template-columns: auto 1fr auto; gap: 6px 10px; align-items: center; }
.track { display: flex; gap: 2px; height: 12px; border-radius: 0 4px 4px 0; overflow: hidden; background: rgba(var(--v-theme-on-surface), .1); }
.busy, .down { height: 100%; border-radius: 0 4px 4px 0; background: #2A918B; }
.down { background: #c23b2e; }
.parts-bar { display: flex; gap: 2px; height: 12px; margin-bottom: 10px; }
.parts-bar > div { flex-basis: 0; min-width: 2px; border-radius: 3px; }
.parts { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 8px; align-items: center; }
.parts i { width: 10px; height: 10px; border-radius: 3px; }
.ideas { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; }
.link { padding: 0; border: 0; background: none; font: inherit; text-align: left; color: rgb(var(--v-theme-primary)); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
</style>
