<template>
  <div>
    <p v-if="kept.length === 0" class="text-body-medium mb-4">Keep a line, change it, and keep it again. Each is run {{ SEEDS }} times with the same random numbers, so what differs is the line.</p>

    <template v-else>
      <p class="note mb-3">{{ by }}</p>

      <v-btn
        v-if="keptLack > 0 && engine === 'real'"
        class="mb-4"
        color="primary"
        prepend-icon="mdi-play-speed"
        size="small"
        variant="flat"
        @click="runKept"
      >Run {{ keptLack === 1 ? 'the line' : `the ${keptLack} lines` }} without a result</v-btn>

      <MeasureSelect class="mb-4" />

      <div v-for="(row, i) in rows" :key="row.kept.config.name" class="row">
        <div class="d-flex align-center ga-2">
          <button class="link text-body-medium" title="Put this line on the table" type="button" @click="use(row.kept.config)">{{ row.kept.config.name }}</button>
          <v-spacer />

          <v-btn
            :aria-label="`Remove ${row.kept.config.name}`"
            density="compact"
            icon="mdi-close"
            size="small"
            title="Out of the comparison"
            variant="text"
            @click="unkeep(row.kept)"
          />
        </div>

        <div class="note">{{ placesOf(row.kept.config, kind => KINDS[kind].name) }}; {{ row.kept.config.shuttles }} shuttles; {{ CONTROL[row.kept.config.control].toLowerCase() }}</div>

        <template v-if="row.value">
          <svg :aria-label="plusMinus(row.value, info.digits)" class="dots" role="img" viewBox="0 0 320 18">
            <line
              class="base"
              x1="0"
              x2="320"
              y1="9"
              y2="9"
            />

            <circle
              v-for="run in row.runs"
              :key="run.seed"
              class="one"
              :cx="x(run[measure])"
              cy="9"
              r="2.5"
            />

            <line
              class="interval"
              :x1="x(row.value.mean - (row.value.half ?? 0))"
              :x2="x(row.value.mean + (row.value.half ?? 0))"
              y1="9"
              y2="9"
            />

            <circle class="mean" :cx="x(row.value.mean)" cy="9" r="5" />
          </svg>

          <div class="d-flex text-body-medium number">
            <span>{{ plusMinus(row.value, info.digits) }} {{ info.unit }}</span>
            <v-spacer />
            <span v-if="i > 0 && row.gain">{{ row.gain.sure ? `${signed(row.gain.mean)} %` : 'no difference' }}</span>
            <span v-else-if="i === 0" class="note">the others are held against this one</span>
          </div>
        </template>

        <div v-else class="text-body-medium">{{ row.outcome ? `Stuck: ${row.outcome.why}` : 'Running…' }}</div>
      </div>

      <p class="note my-3">The large dot is the mean and its line the 95 % interval; small dots are single runs. "No difference": the interval of the difference includes zero.</p>
    </template>

    <div class="d-flex ga-2 flex-wrap">
      <v-btn
        :disabled="!outcome?.means"
        prepend-icon="mdi-bookmark-plus-outline"
        size="small"
        variant="tonal"
        @click="keep(line, outcome, quick)"
      >Keep the line on the table</v-btn>

      <v-btn v-if="kept.length > 0" size="small" variant="text" @click="unkeep()">Clear</v-btn>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { CONTROL, KINDS } from '../engine/config'
  import { against, ENGINES, MEASURES, placesOf } from '../engine/experiment'
  import { plusMinus, signed } from '../format'
  import { SEEDS, useSimulation } from '../useSimulation'
  import MeasureSelect from './MeasureSelect.vue'

  /** The lines kept, side by side on one scale. */
  const { line, outcome, quick, kept, keptBy, keptEngines, keptLack, measure, keep, unkeep, runKept, engine, running, use } = useSimulation()
  // Those of the browser's store, and those kept before their runs were done or on the other engine: run at once on the quick model,
  // on the real control when asked for. A line on the table gets its result from there, unless its runs end before they are through.
  watch([() => kept.value.length, () => keptEngines.value.join(' '), line, () => !running.value], () => {
    if (engine.value === 'model') {
      void runKept()
    }
  }, { immediate: true })

  const by = computed(() => keptEngines.value.length > 1
    ? 'Each run under its own real control, on the same table with the same random numbers.'
    : `All run on ${ENGINES[keptEngines.value[0] ?? 'model']}.${keptEngines.value[0] === 'model' && kept.value.some(row => row.config.control === 'scheduler') ? ' It knows the scheduler only as the simplified central controller.' : ''}`)

  const info = computed(() => MEASURES[measure.value])
  const rows = computed(() => kept.value.map(row => {
    const first = kept.value[0]?.outcomes[keptBy(kept.value[0].config)]
    const outcome = row.outcomes[keptBy(row.config)]
    return {
      kept: row,
      outcome,
      value: outcome?.means?.[measure.value],
      runs: outcome?.seeds.filter(run => run.ok) ?? [],
      gain: first && outcome ? against(first, outcome, measure.value) : undefined,
    }
  }))
  const scale = computed(() => {
    const values = rows.value.flatMap(row => row.runs.map(run => run[measure.value]))
    const low = Math.min(...values)
    const high = Math.max(...values)
    return { low, wide: high - low || 1 }
  })
  function x (value: number): number {
    return Math.max(6, Math.min(314, 8 + 304 * (value - scale.value.low) / scale.value.wide))
  }
</script>

<style scoped>
.row { padding: 10px 0; border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.note { font-size: 13px; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
.number { font-variant-numeric: tabular-nums; }
.link { padding: 0; border: 0; background: none; font: inherit; text-align: left; color: rgb(var(--v-theme-primary)); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.dots { display: block; width: 100%; margin: 4px 0; }
.base { stroke: rgba(var(--v-theme-on-surface), .15); }
.one { fill: rgba(var(--v-theme-on-surface), .35); }
.interval { stroke: #2A918B; stroke-width: 2; }
.mean { fill: #2A918B; stroke: rgb(var(--v-theme-surface)); stroke-width: 2; }
</style>
