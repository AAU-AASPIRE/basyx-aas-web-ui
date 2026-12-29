<template>
  <v-card border flat rounded="lg">
    <v-card-item>
      <template #prepend><LinePicture :name="name" :size="48" /></template>

      <v-card-title class="d-flex align-center ga-2">
        {{ name }}
        <v-spacer />
        <v-chip :color="color ?? verdictColor[verdict(reading.health, reading.error)]" size="small" variant="tonal">{{ shown }}</v-chip>
      </v-card-title>

      <v-card-subtitle>{{ reading.service.host }}<template v-if="reading.position"> · {{ reading.position.port }}, {{ reading.position.side }} {{ reading.position.flyway }}</template></v-card-subtitle>
    </v-card-item>

    <v-card-text><HealthFacts :reading="reading" /></v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { Reading } from '../useHealth'
  import { verdict, verdictColor } from '../health'
  import HealthFacts from './HealthFacts.vue'

  /** ``status`` and ``color``: as the overview judges the module (stale when it stopped answering), else its service's own. */
  const props = defineProps<{ reading: Reading, status?: string, color?: string }>()

  const name = computed(() => props.reading.health?.module?.name ?? props.reading.service.name)
  const shown = computed(() => props.status ?? verdict(props.reading.health, props.reading.error))
</script>
