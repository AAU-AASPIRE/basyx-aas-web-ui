<template>
  <figure class="lab-plan">
    <svg :aria-label="`Places seen from above, from ${plan.from}`" role="img" :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`">
      <line
        class="lab-plan__axis"
        :x1="box.x"
        :x2="box.x + box.w"
        y1="0"
        y2="0"
      />

      <line
        class="lab-plan__axis"
        x1="0"
        x2="0"
        :y1="box.y"
        :y2="box.y + box.h"
      />

      <g v-for="place in spots" :key="place.name" class="lab-plan__place">
        <title>{{ place.names.join(', ') }}: x {{ Math.round(place.x) }}, y {{ Math.round(place.y) }} mm, turned {{ Math.round(place.yaw) }}°</title>
        <line :x1="place.x" :x2="place.x + arm * Math.cos(place.yaw * Math.PI / 180)" :y1="-place.y" :y2="-place.y - arm * Math.sin(place.yaw * Math.PI / 180)" />
        <circle :cx="place.x" :cy="-place.y" :r="size / 90" />
        <text :font-size="size / 34" text-anchor="middle" :x="place.x" :y="-place.y - size / 45">{{ words(place.name) }}{{ place.names.length > 1 ? ` +${place.names.length - 1}` : '' }}</text>
      </g>
    </svg>

    <figcaption class="text-body-small text-medium-emphasis">Seen from above, from {{ plan.from ? words(plan.from) : 'its own origin' }}; a line points the way a place is turned.</figcaption>
  </figure>
</template>

<script lang="ts" setup>
  import type { Placed, Plan } from './variables'
  import { words } from './terms'

  const props = defineProps<{ plan: Plan }>()

  // Places on the same spot (one above the other, seen from above) share a mark.
  const spots = computed(() => {
    const found: (Placed & { names: string[] })[] = []
    for (const place of props.plan.places) {
      const same = found.find(item => Math.hypot(item.x - place.x, item.y - place.y) < 1)
      if (same) {
        same.names.push(place.name)
      } else {
        found.push({ ...place, names: [place.name] })
      }
    }
    return found
  })
  const xs = computed(() => [0, ...spots.value.map(item => item.x)])
  const ys = computed(() => [0, ...spots.value.map(item => -item.y)])
  const width = computed(() => Math.max(...xs.value) - Math.min(...xs.value))
  const height = computed(() => Math.max(...ys.value) - Math.min(...ys.value))
  const size = computed(() => Math.max(width.value, height.value, 100)) // what the marks and letters are drawn to
  const arm = computed(() => size.value / 16)
  const box = computed(() => {
    const margin = size.value / 8
    return { x: Math.min(...xs.value) - margin, y: Math.min(...ys.value) - margin, w: width.value + 2 * margin, h: height.value + 2 * margin }
  })
</script>

<style scoped>
  .lab-plan {
    margin: 0 16px 16px;
    max-width: 560px;
  }

  .lab-plan svg {
    display: block;
    width: 100%;
    max-height: 380px;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 4px;
  }

  .lab-plan__axis {
    stroke: rgba(var(--v-theme-on-surface), 0.2);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  .lab-plan__place circle {
    fill: rgb(var(--v-theme-primary));
  }

  .lab-plan__place line {
    stroke: rgb(var(--v-theme-primary));
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }

  .lab-plan__place text {
    fill: rgb(var(--v-theme-on-surface));
  }
</style>
