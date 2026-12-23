<template>
  <svg :aria-label="`The stations weighed for ${options[0]?.step}`" class="option-chart" role="img" :viewBox="`0 0 ${WIDTH} ${top + rows.length * ROW + 30}`">
    <g v-for="tick in ticks" :key="tick">
      <line
        class="grid"
        :x1="x(tick)"
        :x2="x(tick)"
        :y1="top - 8"
        :y2="top + rows.length * ROW"
      />

      <text class="tick" :x="x(tick)" :y="top + rows.length * ROW + 18">{{ tick }} s</text>
    </g>

    <g v-for="(row, i) in rows" :key="row.option.agent" :transform="`translate(0 ${top + i * ROW})`">
      <text class="name" :class="{ chosen: row.chosen }" x="0" y="14">{{ nameOf(row.option.agent) }}</text>
      <text class="note" x="0" y="31">{{ row.option.kind === 'Busy' ? 'busy' : 'free' }}, {{ Math.round(row.option.distance) }} mm</text>

      <rect
        class="way"
        height="18"
        :width="width(0, row.option.arrival)"
        :x="x(0)"
        y="6"
      />

      <rect
        class="wait"
        height="18"
        :width="width(row.option.arrival, row.option.start)"
        :x="x(row.option.arrival)"
        y="6"
      />

      <rect
        class="step"
        :class="{ chosen: row.chosen }"
        height="18"
        :width="width(row.option.start, row.option.finish)"
        :x="x(row.option.start)"
        y="6"
      />

      <text class="finish" :class="{ chosen: row.chosen }" :x="x(row.option.finish) + 6" y="20">{{ seconds(row.option.finish) }}</text>
    </g>

    <g class="legend" transform="translate(0 12)">
      <template v-for="(item, i) in legend" :key="item.text">
        <rect
          :class="item.of"
          height="11"
          width="16"
          :x="i * 118"
          y="-9"
        />

        <text class="note" :x="i * 118 + 22" y="0.5">{{ item.text }}</text>
      </template>
    </g>
  </svg>
</template>

<script setup lang="ts">
  import type { Option } from './story'
  import { nameOf, seconds } from './story'

  const props = defineProps<{ options: Option[], chosen?: string }>()

  const WIDTH = 420
  const ROW = 44
  const LEFT = 118
  const top = 34
  const legend = [{ of: 'way', text: 'on its way' }, { of: 'wait', text: 'waits' }, { of: 'step chosen', text: 'the step' }]

  const rows = computed(() => props.options.toSorted((a, b) => a.finish - b.finish).map(option => ({ option, chosen: option.agent === props.chosen })))
  const last = computed(() => Math.max(...props.options.map(option => option.finish)))
  const ticks = computed(() => [0, 5, 10, 15, 20].filter(tick => tick <= last.value + 1))

  function x (value: number): number {
    return LEFT + value / (last.value * 1.02) * (WIDTH - LEFT - 48)
  }

  function width (a: number, b: number): number {
    return Math.max(0, x(b) - x(a))
  }
</script>

<style scoped>
.option-chart { width: 100%; display: block; font-size: 13px; }
text { fill: rgb(var(--v-theme-on-surface)); }
.name { font-weight: 500; }
.note, .tick { font-size: 11.5px; opacity: .7; }
.tick { text-anchor: middle; }
.finish { opacity: .75; }
.name.chosen, .finish.chosen { font-weight: 700; opacity: 1; }
.grid { stroke: rgba(var(--v-border-color), var(--v-border-opacity)); }
.way { fill: #A9BFD3; }
.wait { fill: #E3C878; }
.step { fill: #B9C2C7; }
.step.chosen { fill: #F07D2E; }
</style>
