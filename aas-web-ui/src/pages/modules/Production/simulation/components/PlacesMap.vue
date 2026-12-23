<template>
  <svg :aria-label="placesOf(config, kind => KINDS[kind].name)" class="map" role="img" viewBox="0 0 66 54">
    <rect
      class="table"
      height="37"
      rx="1.5"
      width="36"
      x="15"
      y="15"
    />

    <g v-for="spot in spots" :key="spot.place">
      <rect
        :class="spot.kind ? 'taken' : 'free'"
        height="11"
        rx="2"
        width="11"
        :x="spot.x"
        :y="spot.y"
      />

      <text v-if="spot.kind" :x="spot.x + 5.5" :y="spot.y + 8.4">{{ KINDS[spot.kind].name.charAt(0) }}</text>
      <title>{{ spot.kind ? `${KINDS[spot.kind].name} at ${spot.place}` : `${spot.place}: free` }}</title>
    </g>
  </svg>
</template>

<script setup lang="ts">
  import type { LineConfig, Place } from '../engine/config'
  import { KINDS, PLACE_NAMES } from '../engine/config'
  import { placesOf } from '../engine/experiment'

  /** The table from above, small: which module stands at which place. */
  const props = defineProps<{ config: LineConfig }>()
  const AT: Record<Place, [number, number]> = { W2: [2.5, 28], W3: [2.5, 16], N1: [15.5, 2.5], N2: [27.5, 2.5], E2: [52.5, 28], E3: [52.5, 16] }
  const spots = computed(() => PLACE_NAMES.map(place => ({ place, x: AT[place][0], y: AT[place][1], kind: props.config.modules.find(module => module.place === place)?.kind })))
</script>

<style scoped>
.map { width: 74px; }
.table { fill: #3a454b; }
.taken { fill: #2A918B; }
.free { fill: none; stroke: rgba(var(--v-theme-on-surface), .3); }
text { font-size: 8px; font-weight: 600; text-anchor: middle; fill: #fff; }
</style>
