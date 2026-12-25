<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-2 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Simulation</h1>
        <p class="text-body-medium">Let a batch run over the table: simulated, or together with the real modules. Only a station set to be the real one is ever moved from here.</p>
      </div>

      <v-spacer />
      <v-btn :disabled="past.length === 0 || live.running.value" prepend-icon="mdi-undo" variant="text" @click="undo">Undo</v-btn>
      <v-btn :disabled="live.running.value" prepend-icon="mdi-flask-outline" variant="text" @click="use(labLine())">The lab's line</v-btn>

      <v-btn
        :disabled="live.running.value"
        :loading="reading"
        prepend-icon="mdi-database-arrow-down-outline"
        variant="text"
        @click="readAas"
      >From the AASs</v-btn>
    </div>

    <ControlBar />

    <div class="page">
      <div class="left">
        <ShadowPanel v-if="shadowing" />
        <CatalogueCard v-else />
        <LivePanel />
      </div>

      <div class="middle">
        <SimulationView />

        <v-card border class="mt-4" flat rounded="lg">
          <v-tabs v-model="below" color="primary" density="compact">
            <v-tab value="parameters">Parameters</v-tab>
            <v-tab value="timeline">Timeline</v-tab>
            <v-tab value="messages">Messages</v-tab>
          </v-tabs>

          <v-divider />

          <v-card-text v-if="below === 'parameters'"><ParametersPanel /></v-card-text>
          <v-card-text v-else-if="below === 'timeline'"><RunTimeline /></v-card-text>
          <RunMessages v-else />
        </v-card>
      </div>

      <v-card border class="right" flat rounded="lg">
        <div class="d-flex align-center ga-1 px-4 pt-3">
          <v-text-field
            aria-label="The line's name"
            density="compact"
            hide-details
            :model-value="line.name"
            variant="plain"
            @change="rename($event.target.value)"
          />

          <v-btn
            aria-label="Save as a file"
            icon="mdi-download-outline"
            size="small"
            title="Save as a file"
            variant="text"
            @click="save"
          />

          <v-btn
            aria-label="Open a file"
            icon="mdi-folder-open-outline"
            size="small"
            title="Open a file"
            variant="text"
            @click="file?.click()"
          />

          <input
            ref="file"
            accept=".json,application/json"
            aria-label="A line's file"
            hidden
            type="file"
            @change="open"
          >
        </div>

        <v-tabs v-model="tab" color="primary" density="compact" grow>
          <v-tab value="result">Result</v-tab>
          <v-tab value="compare">Compare{{ kept.length > 0 ? ` (${kept.length})` : '' }}</v-tab>
          <v-tab value="search">Find the best</v-tab>
        </v-tabs>

        <v-divider />

        <v-card-text>
          <ResultPanel v-if="tab === 'result'" />
          <ComparePanel v-else-if="tab === 'compare'" />
          <SearchPanel v-else />
        </v-card-text>
      </v-card>
    </div>

    <v-snackbar v-model="said.shown" :color="said.wrong ? 'error' : undefined" :timeout="said.wrong ? 8000 : Math.max(3000, 60 * said.text.length)">{{ said.text }}</v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
  import CatalogueCard from './components/CatalogueCard.vue'
  import ComparePanel from './components/ComparePanel.vue'
  import ControlBar from './components/ControlBar.vue'
  import LivePanel from './components/LivePanel.vue'
  import ParametersPanel from './components/ParametersPanel.vue'
  import ResultPanel from './components/ResultPanel.vue'
  import RunMessages from './components/RunMessages.vue'
  import RunTimeline from './components/RunTimeline.vue'
  import SearchPanel from './components/SearchPanel.vue'
  import ShadowPanel from './components/ShadowPanel.vue'
  import SimulationView from './components/SimulationView.vue'
  import { labLine, parseLine } from './engine/config'
  import { provideSimulation } from './useSimulation'

  const { line, live, past, said, kept, reading, selected, say, use, undo, rename, removeModule, readAas, shadowing } = provideSimulation()
  const tab = ref<'result' | 'compare' | 'search'>('result')
  const below = ref<'parameters' | 'timeline' | 'messages'>('parameters')
  watch(selected, place => { // its own are among the parameters
    if (place && !live.running.value) {
      below.value = 'parameters'
    }
  })
  const file = useTemplateRef<HTMLInputElement>('file')

  function save () {
    const url = URL.createObjectURL(new Blob([JSON.stringify(line.value, null, 1)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${line.value.name.replaceAll(/[^\p{L}\p{N} _-]+/gu, '')}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  async function open (event: Event) {
    const input = event.target as HTMLInputElement
    const chosen = input.files?.[0]
    input.value = '' // the same file can be opened again
    if (!chosen) {
      return
    }
    const found = await chosen.text().then(text => parseLine(JSON.parse(text))).catch(() => undefined)
    if (found) {
      use(found)
    } else {
      say(`${chosen.name} is not a line saved here`, true)
    }
  }

  function onKey (event: KeyboardEvent) {
    if (shadowing.value || (event.target as HTMLElement).closest('input, textarea, [contenteditable], [role=listbox], [role=combobox]')) {
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
      event.preventDefault()
      undo()
    } else if (event.key === 'Delete' && selected.value) {
      const module = live.running.value ? live.at(selected.value) : undefined
      if (module) {
        live.unplug(module.id)
      } else {
        removeModule(selected.value)
      }
    }
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.page { display: grid; grid-template-columns: 264px minmax(0, 1fr) 380px; gap: 16px; align-items: start; }
.left { display: grid; gap: 16px; }
.middle { min-width: 0; position: sticky; top: 16px; }
@media (max-width: 1500px) {
  .page { grid-template-columns: 264px minmax(0, 1fr); }
  .right { grid-column: 2; }
  .middle { position: static; }
}
@media (max-width: 1000px) {
  .page { grid-template-columns: minmax(0, 1fr); }
  .right { grid-column: 1; }
  .middle { order: -1; }
}
</style>
