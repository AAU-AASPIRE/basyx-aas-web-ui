<template>
  <v-select
    v-model="measure"
    density="compact"
    hide-details
    :items="Object.entries(MEASURES).map(([value, { name }]) => ({ value, title: name }))"
    label="Judged by"
    variant="outlined"
  />
</template>

<script setup lang="ts">
  import { MEASURES } from '../engine/experiment'
  import { useSimulation } from '../useSimulation'

  /** What lines are compared and searched by. */
  const { measure } = useSimulation()
</script>
