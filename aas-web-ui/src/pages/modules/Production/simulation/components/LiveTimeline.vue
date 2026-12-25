<template>
  <div class="d-flex align-center ga-3 mb-2">
    <span class="text-body-small text-medium-emphasis">What each station did, as it was seen while somebody watched</span>
    <v-spacer />

    <v-btn-toggle
      v-model="minutes"
      aria-label="So far back"
      density="compact"
      mandatory
      variant="outlined"
    >
      <v-btn v-for="value in [2, 5, 15, 60]" :key="value" size="small" :value="value">{{ value }} min</v-btn>
    </v-btn-toggle>
  </div>

  <div ref="host" class="timeline">
    <svg aria-label="What each station did lately" :height="rows.length * ROW + 20" role="img" :width="width">
      <g v-for="tick in ticks" :key="tick">
        <line
          class="grid"
          :x1="x(tick)"
          :x2="x(tick)"
          y1="0"
          :y2="rows.length * ROW"
        />

        <text class="soft" :text-anchor="tick === 0 ? 'end' : 'middle'" :x="x(tick)" :y="rows.length * ROW + 14">{{ tick === 0 ? 'now' : `−${tick} min` }}</text>
      </g>

      <g v-for="(row, i) in rows" :key="row.id" :transform="`translate(0 ${i * ROW})`">
        <text class="name" x="0" y="14" @click="openWindow(row.id)">{{ row.name }}</text>

        <rect
          v-for="step in row.steps"
          :key="step.from"
          :class="step.done === undefined ? 'step open' : (step.done ? 'step' : 'fault')"
          :height="ROW - 5"
          rx="2"
          :width="Math.max(1.5, x(ago(step.to)) - x(ago(step.from)) - 1)"
          :x="x(ago(step.from))"
          y="2"
        >
          <title>{{ row.name }}: {{ digits(step.to - step.from, 1) }} s{{ step.done === undefined ? ' so far' : (step.done ? '' : ', failed') }}, {{ clock(step.from) }}</title>
        </rect>
      </g>
    </svg>
  </div>
</template>

<script setup lang="ts">
  import { digits } from '../format'
  import { useSimulation } from '../useSimulation'

  /** The last minutes of the real line: a row for each station, a bar for each step. */
  const { realLine, openWindow, field } = useSimulation()
  const { stations, now } = realLine.value!
  const LEFT = 110
  const ROW = 20
  const minutes = ref(5)

  const host = useTemplateRef<HTMLElement>('host')
  const width = ref(600)
  let watcher: ResizeObserver | undefined
  onMounted(() => {
    watcher = new ResizeObserver(() => {
      width.value = Math.max(420, host.value?.clientWidth ?? 0)
    })
    watcher.observe(host.value!)
  })
  onBeforeUnmount(() => watcher?.disconnect())

  /** Minutes ago. */
  const ago = (at: number) => (now.value - at) / 60
  const x = (back: number) => width.value - 10 - Math.min(1, Math.max(0, back / minutes.value)) * (width.value - LEFT - 10)
  const clock = (at: number) => new Date((at - field.ahead.value) * 1000).toLocaleTimeString()
  const ticks = computed(() => Array.from({ length: 6 }, (_, i) => i * minutes.value / 5).filter(tick => minutes.value !== 2 || Number.isInteger(tick * 5)))

  const rows = computed(() => stations.value.map(({ aas, name, real }) => ({
    id: aas,
    name,
    steps: [
      ...(real?.steps ?? []).filter(([, to]) => ago(to) < minutes.value).map(([from, to, done]) => ({ from, to, done: done as boolean | undefined })),
      ...(real?.doing && real.began ? [{ from: real.began, to: Math.max(now.value, real.began), done: undefined }] : []),
    ],
  })))
</script>

<style scoped>
.timeline { overflow-x: auto; }
svg { display: block; }
text { font-size: 12px; fill: rgb(var(--v-theme-on-surface)); }
.name { cursor: pointer; }
.name:hover { text-decoration: underline; }
.soft { font-size: 11px; fill: rgba(var(--v-theme-on-surface), .7); }
.grid { stroke: rgba(var(--v-theme-on-surface), .12); }
.step { fill: #2A918B; }
.open { opacity: .55; }
.fault { fill: #c23b2e; }
</style>
