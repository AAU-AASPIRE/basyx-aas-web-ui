<template>
  <ModulePage
    :text="shadowing ? 'The line as it runs, by its own data. Click a module or a shuttle for how it is.' : 'Let a batch run over the table: simulated, or together with the real modules. Only a module set to be the real one is ever moved from here.'"
    :title="shadowing ? 'Live' : 'Simulation'"
  >
    <template #actions>
      <v-btn-toggle
        v-model="shadowing"
        aria-label="What is shown"
        color="primary"
        density="compact"
        mandatory
        variant="outlined"
      >
        <v-btn prepend-icon="mdi-access-point" title="The real line, by its own data" :value="true">Live</v-btn>
        <v-btn prepend-icon="mdi-chart-timeline" title="A line of your own, simulated or together with real modules" :value="false">Simulation</v-btn>
      </v-btn-toggle>

      <template v-if="shadowing">
        <v-select
          v-if="lines.length > 1"
          density="compact"
          hide-details
          item-title="name"
          item-value="id"
          :items="lines.map(item => ({ name: label(item.shell), id: item.shell.id }))"
          label="Production line"
          max-width="320"
          :model-value="lineId || chosen?.shell.id"
          variant="outlined"
          @update:model-value="lineId = $event"
        />

        <v-btn :loading="reading" prepend-icon="mdi-refresh" variant="text" @click="refresh">Read the AAS server again</v-btn>
      </template>

      <template v-else>
        <v-btn :disabled="past.length === 0 || live.running.value" prepend-icon="mdi-undo" variant="text" @click="undo">Undo</v-btn>
        <v-btn :disabled="live.running.value" prepend-icon="mdi-flask-outline" variant="text" @click="use({ ...labLine(), ...making() })">The lab's line</v-btn>

        <v-btn
          :disabled="live.running.value"
          :loading="reading"
          prepend-icon="mdi-database-arrow-down-outline"
          variant="text"
          @click="readAas"
        >From the AASs</v-btn>
      </template>
    </template>

    <template v-if="shadowing">
      <v-alert
        v-if="error"
        class="mb-3"
        density="compact"
        type="warning"
        variant="tonal"
      >{{ error }}</v-alert>

      <LiveHead />
    </template>

    <ControlBar v-else />

    <div class="page" :class="{ watched: shadowing }">
      <div v-if="!shadowing" class="left">
        <CatalogueCard />
        <LivePanel />
      </div>

      <div class="middle">
        <SimulationView />

        <v-card
          v-if="realLine"
          border
          class="mt-4"
          flat
          rounded="lg"
        >
          <v-tabs v-model="under" color="primary" density="compact">
            <v-tab value="timeline">Timeline</v-tab>
            <v-tab value="frames">Coordinates</v-tab>
          </v-tabs>

          <v-divider />

          <v-card-text>
            <LiveTimeline v-if="under === 'timeline'" />
            <LiveFrames v-else />
          </v-card-text>
        </v-card>

        <v-card
          v-else-if="!shadowing"
          border
          class="mt-4"
          flat
          rounded="lg"
        >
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

      <LiveTools v-if="realLine" class="right" />

      <v-card
        v-else-if="!shadowing"
        border
        class="right"
        flat
        rounded="lg"
      >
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
            aria-label="Keep as a line configuration"
            :disabled="line.modules.length === 0"
            icon="mdi-content-save-cog-outline"
            :loading="keeping"
            size="small"
            title="Keep as a line configuration: orders can ask for it, and the changeover to it is planned"
            variant="text"
            @click="keep"
          />

          <v-btn
            v-if="keptLayout"
            aria-label="Order on this layout"
            icon="mdi-clipboard-plus-outline"
            size="small"
            title="Order on this layout"
            :to="{ path: `${BASE}/new-order`, query: { ...route.query, configuration: keptLayout, ...(line.product && { product: line.product.id }) } }"
            variant="text"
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
  </ModulePage>
</template>

<script setup lang="ts">
  import { useRoute, useRouter } from 'vue-router'
  import * as orderManager from '@/composables/OrderManager'
  import { label } from '../configure/model'
  import { BASE } from '../sections'
  import { useLine } from '../useLine'
  import CatalogueCard from './components/CatalogueCard.vue'
  import ComparePanel from './components/ComparePanel.vue'
  import ControlBar from './components/ControlBar.vue'
  import LiveFrames from './components/LiveFrames.vue'
  import LiveHead from './components/LiveHead.vue'
  import LivePanel from './components/LivePanel.vue'
  import LiveTimeline from './components/LiveTimeline.vue'
  import LiveTools from './components/LiveTools.vue'
  import ParametersPanel from './components/ParametersPanel.vue'
  import ResultPanel from './components/ResultPanel.vue'
  import RunMessages from './components/RunMessages.vue'
  import RunTimeline from './components/RunTimeline.vue'
  import SearchPanel from './components/SearchPanel.vue'
  import SimulationView from './components/SimulationView.vue'
  import { modulesAt } from './configuration'
  import { labLine, parseLine } from './engine/config'
  import { provideSimulation } from './useSimulation'

  const { line, live, past, said, kept, reading, selected, say, use, undo, rename, removeModule, readAas, makes, making, shadowing, realLine } = provideSimulation()
  const { lines, line: chosen, lineId, error, refresh } = useLine()

  // The live view and the simulation are one page with a switch, and an address each: the picture, and a run in it, stay through the change.
  const route = useRoute()
  const router = useRouter()
  const SIMULATION = `${BASE}/live/simulation`
  watch(() => route.path, path => {
    shadowing.value = !path.startsWith(SIMULATION)
  }, { immediate: true, flush: 'sync' })
  watch(shadowing, on => {
    if (on === route.path.startsWith(SIMULATION)) {
      void router.push({ path: on ? `${BASE}/live` : SIMULATION, query: route.query })
    }
  })
  const under = ref<'timeline' | 'frames'>('timeline')
  const tab = ref<'result' | 'compare' | 'search'>('result')
  const below = ref<'parameters' | 'timeline' | 'messages'>('parameters')
  watch(selected, place => { // its own are among the parameters
    if (place && !live.running.value) {
      below.value = 'parameters'
    }
  })
  const file = useTemplateRef<HTMLInputElement>('file')

  // The layout with the lab's own modules in it, kept by the order manager; the line itself is changed by an order that asks for it.
  const keeping = ref(false)
  const keptLayout = ref('') // its AAS id, until the layout is changed
  watch(() => JSON.stringify(line.value.modules), () => {
    keptLayout.value = ''
  })
  async function keep () {
    keeping.value = true
    try {
      const { modules, missing } = modulesAt(line.value.modules, (await orderManager.modules()).modules)
      if (missing.length > 0) {
        say(`The lab has no module left for ${missing.join(', ')}`, true)
      } else {
        const kept = await orderManager.configure(line.value.name, modules)
        keptLayout.value = kept.id
        say(`Kept as ${kept.name}: an order can ask for it`)
      }
    } catch (error_) {
      say(`Not kept: ${(error_ as Error).message}`, true)
    } finally {
      keeping.value = false
    }
  }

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
  onMounted(() => {
    window.addEventListener('keydown', onKey)
    const { product, ...rest } = route.query // from the product's page: a layout is looked for it
    if (product) {
      void router.replace({ path: route.path, query: rest })
      void makes(String(product))
    }
  })
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.page { display: grid; grid-template-columns: 264px minmax(0, 1fr) 380px; gap: 16px; align-items: start; }
.page.watched { grid-template-columns: minmax(0, 1fr) 380px; }
.left { display: grid; gap: 16px; }
.middle { min-width: 0; position: sticky; top: 16px; }
@media (max-width: 1500px) {
  .page { grid-template-columns: 264px minmax(0, 1fr); }
  .right { grid-column: 2; }
  .page.watched { grid-template-columns: minmax(0, 1fr) 340px; }
  .middle { position: static; }
}
@media (max-width: 1000px) {
  .page, .page.watched { grid-template-columns: minmax(0, 1fr); }
  .right { grid-column: 1; }
  .middle { order: -1; }
}
</style>
