<template>
  <div>
    <p class="note">{{ info.name }}{{ info.unit === 's' ? ', s' : '' }}, by number of shuttles</p>

    <svg
      ref="chart"
      aria-label="Every line tried, a dot each"
      class="cloud"
      role="img"
      :viewBox="`0 0 ${WIDE} ${rows.length * ROW + 18}`"
      @click="near && emit('pick', near.config)"
      @pointerleave="near = undefined"
      @pointermove="look"
    >
      <g v-for="tick in ticks" :key="tick">
        <line
          class="grid"
          :x1="x(tick)"
          :x2="x(tick)"
          y1="0"
          :y2="rows.length * ROW"
        />

        <text text-anchor="middle" :x="x(tick)" :y="rows.length * ROW + 13">{{ tick }}</text>
      </g>

      <text v-for="(count, i) in rows" :key="count" x="2" :y="(i + 0.5) * ROW + 4">{{ count }}</text>

      <circle
        v-for="dot in dots"
        :key="dot.key"
        :class="{ best: dot.best }"
        :cx="dot.x"
        :cy="dot.y"
        :r="dot.best ? 4 : 2.2"
      />

      <line
        v-if="now !== undefined"
        class="now"
        :x1="x(now)"
        :x2="x(now)"
        y1="0"
        :y2="rows.length * ROW"
      />

      <circle
        v-if="near"
        class="near"
        :cx="near.x"
        :cy="near.y"
        r="6"
      />
    </svg>

    <p class="note mb-3" role="status">{{ near ? `${near.name}: ${digits(near.value, 1)} ${info.unit}` : 'Teal: the best. Dashed: the line on the table. Click a dot to put its line on the table.' }}</p>
  </div>
</template>

<script setup lang="ts">
  import type { LineConfig } from '../engine/config'
  import type { SearchResult } from '../useSimulation'
  import { KINDS } from '../engine/config'
  import { MEASURES, placesOf } from '../engine/experiment'
  import { digits } from '../format'

  /** Every line the search tried: its result along x, a row for each number of shuttles. */
  const props = defineProps<{ found: SearchResult }>()
  const emit = defineEmits<{ pick: [config: LineConfig] }>()
  const WIDE = 340
  const ROW = 24

  interface Dot { key: number, x: number, y: number, value: number, best: boolean, config: LineConfig, name: string }
  const chart = useTemplateRef<SVGSVGElement>('chart')
  const near = shallowRef<Dot>()
  const info = computed(() => MEASURES[props.found.measure])
  const now = computed(() => props.found.now.means?.[props.found.measure].mean)
  const values = computed(() => props.found.all.flatMap(({ config, means }) => means ? [{ config, value: means[props.found.measure].mean }] : []))
  const rows = computed(() => [...new Set(values.value.map(({ config }) => config.shuttles))].toSorted((a, b) => a - b))
  const range = computed(() => {
    const all = [...values.value.map(({ value }) => value), ...(now.value === undefined ? [] : [now.value])]
    const low = all.reduce((a, b) => Math.min(a, b), Infinity)
    const high = all.reduce((a, b) => Math.max(a, b), -Infinity)
    return { low, high }
  })
  function x (value: number): number {
    const { low, high } = range.value
    return 24 + (value - low) / (high - low || 1) * (WIDE - 34)
  }
  const ticks = computed(() => {
    const { low, high } = range.value
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(step => (high - low) / step <= 6) ?? 1000
    const first = Math.ceil(low / step) * step
    return Array.from({ length: Math.max(0, Math.floor((high - first) / step) + 1) }, (_, i) => first + i * step)
  })
  const dots = computed<Dot[]>(() => {
    const best = new Set(props.found.best.map(outcome => outcome.config))
    return values.value.map(({ config, value }, i) => ({
      key: i,
      x: x(value),
      y: rows.value.indexOf(config.shuttles) * ROW + ROW / 2 + (i * 7919 % 13 - 6), // spread out, so that they do not cover each other
      value,
      best: best.has(config),
      config,
      name: `${placesOf(config, kind => KINDS[kind].name)}; ${config.shuttles} shuttles`,
    })).toSorted((a, b) => Number(a.best) - Number(b.best))
  })

  function look (event: PointerEvent) {
    const { left, top, width } = chart.value!.getBoundingClientRect()
    const scale = WIDE / width
    const atX = (event.clientX - left) * scale
    const atY = (event.clientY - top) * scale
    let nearest = 12
    let found: Dot | undefined
    for (const dot of dots.value) {
      const far = Math.hypot(dot.x - atX, dot.y - atY)
      if (far < nearest) {
        nearest = far
        found = dot
      }
    }
    near.value = found
  }
</script>

<style scoped>
.note { font-size: 13px; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
.cloud { display: block; width: 100%; cursor: pointer; }
.cloud text { font-size: 11px; fill: rgba(var(--v-theme-on-surface), .7); }
.grid { stroke: rgba(var(--v-theme-on-surface), .12); }
circle { fill: rgba(var(--v-theme-on-surface), .25); }
circle.best { fill: #2A918B; stroke: rgb(var(--v-theme-surface)); }
circle.near { fill: none; stroke: rgb(var(--v-theme-on-surface)); stroke-width: 1.5; }
.now { stroke: rgb(var(--v-theme-on-surface)); stroke-width: 1.5; stroke-dasharray: 3 3; }
</style>
