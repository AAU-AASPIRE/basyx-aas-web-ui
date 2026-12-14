<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Health</h1>
        <p class="text-body-medium">Each module as its own service on its Pi reports it: containers, program, state and the Pi, every 3 s.</p>
      </div>

      <v-spacer />

      <v-chip
        v-for="(count, status) in counts"
        :key="status"
        :color="verdictColor[status]"
        size="small"
        variant="tonal"
      >{{ count }} {{ status }}</v-chip>

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="refresh">Read the AAS server again</v-btn>
    </div>

    <v-alert
      v-if="error"
      class="mb-3"
      density="compact"
      type="warning"
      variant="tonal"
    >{{ error }}</v-alert>

    <v-empty-state
      v-if="!loading && list.length === 0"
      icon="mdi-heart-pulse"
      text="No module on the AAS server names an OPC UA endpoint (AssetInterfacesDescription), so there is no module service to ask."
      title="No modules"
    />

    <v-row>
      <v-col
        v-for="reading in list"
        :key="reading.service.host"
        cols="12"
        lg="6"
        xl="4"
      >
        <HealthCard :reading="reading" />
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
  import type { Verdict } from './health'
  import HealthCard from './components/HealthCard.vue'
  import { verdict, verdictColor } from './health'
  import { useHealth } from './useHealth'
  import { useLine } from './useLine'

  const { loading, error, refresh } = useLine()
  const { list } = useHealth()

  const counts = computed(() => {
    const found: Partial<Record<Verdict, number>> = {}
    for (const reading of list.value) {
      const status = verdict(reading.health, reading.error)
      found[status] = (found[status] ?? 0) + 1
    }
    return found
  })
</script>
