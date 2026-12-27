<template>
  <v-card border flat rounded="lg">
    <v-tabs v-model="tab" color="primary" density="compact" grow>
      <v-tab value="modules">Modules</v-tab>
      <v-tab value="stock">Stock</v-tab>
      <v-tab value="shuttles">Shuttles</v-tab>
    </v-tabs>

    <v-divider />

    <template v-if="tab === 'modules'">
      <v-list density="compact">
        <v-list-item
          v-for="module in modules"
          :key="module.aas"
          :active="windows.some(({ id }) => id === module.aas)"
          @click="openWindow(module.aas)"
        >
          <template #prepend><LinePicture class="mr-3" :name="module.name" /></template>
          <v-list-item-title>{{ module.name }}</v-list-item-title>
          <v-list-item-subtitle>{{ module.where }}</v-list-item-subtitle>
          <div v-if="module.troubles.length > 0" class="text-body-small trouble">{{ module.troubles[0] }}{{ module.troubles.length > 1 ? ` (and ${module.troubles.length - 1} more)` : '' }}</div>
          <div v-else-if="module.real?.doing || module.real?.took" class="text-body-small text-medium-emphasis">{{ [module.real.doing && `${module.real.doing} runs`, module.real.took && `${digits(module.real.took.mean, 1)} s a vial`].filter(Boolean).join(', ') }}</div>

          <template #append>
            <v-chip :color="module.real?.connected ? stateColor(module.state) : 'error'" size="small" variant="tonal">{{ module.state }}</v-chip>
          </template>
        </v-list-item>
      </v-list>

      <v-card-text v-if="modules.length === 0">No module is placed on this table yet.</v-card-text>

      <ModulesCard />

      <v-divider />

      <v-card-text>
        <p v-if="fieldLacks" class="text-body-small text-medium-emphasis mb-3">{{ fieldLacks }}: the states come from the modules' own services every 3 s, without the times of the steps.</p>

        <v-btn
          :disabled="field.reals.value.length === 0"
          prepend-icon="mdi-chart-timeline"
          size="small"
          title="Makes this line the simulated one: in a live run its modules then follow the real ones"
          variant="tonal"
          @click="useReal"
        >Simulate this line</v-btn>
      </v-card-text>
    </template>

    <div v-else-if="tab === 'stock'" class="cards">
      <StockCard />
      <RejectCard />
    </div>

    <ShuttlesCard
      v-else
      class="plain"
      :selected="shuttle"
      :shuttles="message?.shuttles ?? []"
      @select="pickShuttle"
    />
  </v-card>
</template>

<script setup lang="ts">
  import ModulesCard from '../../components/ModulesCard.vue'
  import RejectCard from '../../components/RejectCard.vue'
  import ShuttlesCard from '../../components/ShuttlesCard.vue'
  import StockCard from '../../components/StockCard.vue'
  import { stateColor } from '../../health'
  import { digits } from '../format'
  import { useSimulation } from '../useSimulation'

  /** Beside the real line's picture: its modules, what they use up and its shuttles. A click opens the window of one over the picture. */
  const { realLine, windows, openWindow, field, fieldLacks, useReal } = useSimulation()
  const { modules, table: { message } } = realLine.value!
  const tab = ref<'modules' | 'stock' | 'shuttles'>('modules')

  const shuttle = computed(() => message.value?.shuttles.find(({ id }) => windows.value.at(-1)?.id === id)?.name)
  function pickShuttle (name: string) {
    const id = message.value?.shuttles.find(shuttle => shuttle.name === name)?.id
    if (id !== undefined) {
      openWindow(id)
    }
  }
</script>

<style scoped>
.trouble { color: rgb(var(--v-theme-error)); white-space: normal; }
.cards { display: grid; gap: 12px; padding: 12px; }
.plain { border: 0 !important; }
</style>
