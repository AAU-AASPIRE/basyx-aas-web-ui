<template>
  <div>
    <p class="note mb-4">
      {{ source }}
      <button v-if="engine === 'real' && line.control !== 'central' && service.state === 'away'" class="link" type="button" @click="findService(line.control)">Try again</button>
      <button v-else-if="running" class="link" type="button" @click="rest">Stop</button>
      <button v-else-if="outcome?.by === 'model' && engineFor(line) !== 'model'" class="link" type="button" @click="simulate">Run it on {{ ENGINES[engineFor(line)] }}</button>
    </p>

    <v-alert
      v-if="trouble"
      class="mb-4"
      density="compact"
      type="warning"
      variant="tonal"
    >{{ line.control === 'scheduler' ? 'The scheduler' : 'The agents' }} did not run this line: {{ trouble }}.</v-alert>

    <v-progress-linear
      v-if="running"
      class="mb-4"
      color="primary"
      height="6"
      :indeterminate="running.done === 0"
      :model-value="100 * running.done / running.of"
      rounded
    />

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

    <v-btn
      v-else-if="!ran"
      class="mb-4"
      color="primary"
      prepend-icon="mdi-play-speed"
      variant="flat"
      @click="simulate"
    >Run {{ SEEDS }} batches</v-btn>

    <v-progress-linear v-else-if="!outcome" class="mb-4" color="primary" indeterminate />

    <v-alert
      v-else-if="outcome.failed > 0"
      class="mb-4"
      density="compact"
      type="error"
      variant="tonal"
    >{{ outcome.failed }} of {{ outcome.runs }} runs did not come to their end: {{ outcome.why }}.</v-alert>

    <v-alert
      v-if="outcome && outcome.givenUp > 0"
      class="mb-4"
      density="compact"
      type="warning"
      variant="tonal"
    >{{ digits(outcome.givenUp, 1) }} vials of a batch are given up. In one run: {{ outcome.gaveUp || outcome.why }}.</v-alert>

    <template v-if="outcome && means">
      <div class="text-display-small font-weight-medium">{{ digits(means.rate.mean) }}</div>
      <div class="text-body-medium">good vials an hour (± {{ digits(means.rate.half ?? 0, 1) }})</div>
      <p class="note mt-1">{{ line.vials }} vials, run {{ outcome.runs }} times on {{ ENGINES[outcome.by] }}. {{ beside }}A line that keeps going makes {{ digits(means.steady.mean) }} an hour: a batch loses time on its first and last vials.</p>

      <dl class="figures my-4">
        <div v-for="[value, what] in figures" :key="what"><dt class="note">{{ what }}</dt><dd class="text-title-medium">{{ value }}</dd></div>
      </dl>

      <h3 class="text-title-small mb-2">How busy the modules are</h3>

      <div class="bars">
        <template v-for="module in modules" :key="module.id">
          <span>{{ module.id }}</span>

          <div class="track">
            <div class="busy" :style="{ width: `${100 * module.used}%` }" />
            <div v-if="module.down > 0" class="down" :style="{ width: `${100 * module.down}%` }" />

            <v-tooltip activator="parent" location="top">
              {{ module.id }} at {{ module.place }}: {{ digits(module.done, 1) }} vials, busy {{ digits(100 * module.used, 1) }} %{{ module.down > 0 ? `, stopped ${digits(100 * module.down, 1)} %` : '' }}
            </v-tooltip>
          </div>

          <span class="number">{{ digits(100 * module.used) }} %</span>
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

      <template v-if="did.length > 0">
        <h3 class="text-title-small mt-5 mb-2">What the agents did in a batch</h3>

        <div class="did text-body-medium">
          <template v-for="[value, what] in did" :key="what"><span>{{ what }}</span><span class="number">{{ value }}</span></template>
        </div>
      </template>

      <h3 class="text-title-small mt-5 mb-2">What would help</h3>
      <p v-if="outcome.by !== 'model'" class="note mb-2">Estimated on the quick model{{ outcome.by === 'scheduler' ? ', which knows the scheduler only as a simplified central controller' : '' }}. Click one to run it on {{ ENGINES[outcome.by] }}.</p>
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
        @click="keep(line, outcome, quick)"
      >Keep for comparison</v-btn>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useTheme } from 'vuetify'
  import { RECIPE } from '../engine/config'
  import { ENGINES } from '../engine/experiment'
  import { digits, plusMinus, signed, upperFirst } from '../format'
  import { SEEDS, useSimulation } from '../useSimulation'

  /** What came of the line on the table. */
  const { line, engine, engineFor, service, findService, running, trouble, ran, simulate, rest, played, problems, outcome, quick, ideas, useIdea, keep } = useSimulation()
  const theme = useTheme()

  const means = computed(() => outcome.value?.means)
  /** What the result comes from, or why it is not from the line's own control. */
  const source = computed(() => {
    const { control } = line.value
    const model = control === 'scheduler' ? 'a rough estimate: the quick model with its simplified central controller' : 'the quick model'
    const { short, pieces } = line.value
    if ((short > 0 || pieces > 0) && (engine.value === 'model' || control !== 'agents')) {
      return 'Short fills and stocks are left out here: only the real agents have them.'
    }
    if (engine.value === 'model') {
      return control === 'scheduler' ? `This is ${model}. It answers at once.` : 'A simplified model of the agents in this page. It answers at once.'
    }
    if (control === 'central') {
      return 'The central controller is simplified and only in the quick model.'
    }
    if (service.value.state === 'away') {
      return `The simulation service (${service.value.url}) does not answer, so this is ${model}.`
    }
    if (!ran.value) {
      return `Runs ${SEEDS} batches of ${line.value.vials} vials on ${ENGINES[control]}${control === 'scheduler' ? ', each over a minute of computing' : ''}.`
    }
    if (running.value) {
      return `${running.value.done} of ${running.value.of} runs on ${ENGINES[control]} are done${control === 'scheduler' ? ', each over a minute of computing' : ''}.${outcome.value?.by === control ? '' : ` Until then this is ${model}.`}`
    }
    if (outcome.value?.by === 'scheduler') {
      return 'The lab\'s own scheduler and behaviour trees (bt-controller) on the lab\'s AASs, on the same simulated table and step times as the agents.' + (line.value.reject > 0 ? ' Rejected vials leave at the unloading module, as in the lab.' : '')
    }
    return outcome.value?.by === 'agents' ? 'The line\'s own agents and the table\'s own planner, on a simulated table with simulated modules.' : `${upperFirst(model)}.`
  })
  /** The model's word beside the real control's. */
  const beside = computed(() => {
    const rate = outcome.value?.by !== 'model' && quick.value?.means?.rate.mean
    return rate ? `The quick model says ${digits(rate)}. ` : ''
  })
  const did = computed(() => {
    const { agents, computing, refills } = means.value ?? {}
    return agents
      ? [
        [digits(agents.plans), 'Plans made'],
        [digits(agents.gaveWay, 1), 'Bookings given up for a vial that goes first'],
        [digits(agents.switched, 1), 'Modules changed on the way'],
        [digits(agents.late, 1), 'Bookings missed'],
        [digits(agents.heldUp, 1), 'Shuttles held up by another'],
        [`${digits(computing ?? 0, 1)} s`, 'Computing for one batch'],
        ...(refills ? [[digits(refills.trips, 1), 'Trips to refill the modules'] as const, [`${digits(refills.empty)} s`, 'Modules without stoppers or caps, together'] as const] : []),
        ...(agents.collisions > 0 ? [[digits(agents.collisions, 1), 'Shuttles that would have touched'] as const] : []),
      ] as const
      : []
  })
  const layoutProblems = computed(() => played.value?.log?.problems ?? [])
  const figures = computed(() => means.value
    ? [
      [`${plusMinus(means.value.span)} s`, 'for the batch'],
      [`${plusMinus(means.value.flow)} s`, 'on the line per vial'],
      [`${plusMinus(means.value.exposed, 1)} s`, 'filled and still open'],
      [digits(means.value.messages.mean / line.value.vials), 'messages per vial'],
    ] as const
    : [])
  const modules = computed(() => (means.value?.modules ?? []).toSorted((a, b) => RECIPE.indexOf(a.kind) - RECIPE.indexOf(b.kind)))
  const pace = computed(() => {
    const top = modules.value.toSorted((a, b) => b.used - a.used)[0]
    if (!top) {
      return ''
    }
    const several = modules.value.filter(module => module.kind === top.kind).length > 1
    return top.used > 0.75
      ? `${top.id} is busy ${digits(100 * top.used)} % of the time: ${several ? 'the modules of its kind set' : 'it sets'} the pace.`
      : `No module is busy more than ${digits(100 * top.used)} % of the time: the line waits for shuttles, not for modules.`
  })

  // The categorical colours in their order, each mode its own steps.
  const COLORS = { light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'] }
  const PARTS = [['work', 'Worked on'], ['handling', 'Loaded and unloaded'], ['move', 'Under way'], ['wait', 'Waiting for a place or a way'], ['talk', 'Agents talking']] as const
  const parts = computed(() => PARTS.map(([part, name], i) => ({ name: part === 'talk' && line.value.control === 'scheduler' ? 'Calls on their way' : name, seconds: means.value?.parts[part] ?? 0, color: COLORS[theme.current.value.dark ? 'dark' : 'light'][i] })))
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
.did { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; }
.ideas { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; }
.link { padding: 0; border: 0; background: none; font: inherit; text-align: left; color: rgb(var(--v-theme-primary)); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
</style>
