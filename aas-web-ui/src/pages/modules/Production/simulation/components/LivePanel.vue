<template>
  <v-card v-if="run" border flat rounded="lg">
    <v-card-title class="d-flex align-center ga-2">
      <span>Live run</span>
      <v-spacer />
      <v-btn v-if="running" size="small" variant="text" @click="live.close()">End it</v-btn>
    </v-card-title>

    <v-card-text class="pt-0">
      <p v-if="run.state === 'beginning'" class="text-body-medium">The agents start and lay the table out …</p>

      <template v-else>
        <p class="text-body-medium mb-2">
          {{ made }} of {{ run.line.vials }} vials made{{ givenUp > 0 ? `, ${givenUp} given up` : '' }}, {{ digits(run.t) }} s
        </p>

        <p class="text-body-small text-medium-emphasis mb-3">
          {{ run.counts.plans ?? 0 }} plans, {{ run.counts.switched ?? 0 }} changes of module, {{ run.counts.gaveWay ?? 0 }} bookings given up for another vial, {{ run.counts.messages ?? 0 }} messages
        </p>

        <v-alert
          v-if="run.why"
          class="mb-3"
          density="compact"
          type="warning"
          variant="tonal"
        >{{ run.why }}</v-alert>

        <template v-if="running">
          <p class="text-body-small text-medium-emphasis mb-2">Drag a module off the table to unplug it, onto a place to plug it in there. A new one comes from the catalogue.{{ run.tied ? ' The real ones are unplugged where they stand.' : '' }}</p>

          <ul class="modules">
            <li v-for="module in live.now.value" :key="module.id">
              <div class="d-flex align-center flex-wrap ga-2">
                <i :class="markOf(module.state)" />

                <div class="what">
                  <div class="text-body-medium">{{ module.id }}</div>
                  <div class="text-body-small text-medium-emphasis">{{ module.out ? '' : `${module.place}, ` }}{{ STATES[module.state] }}</div>
                  <div v-if="module.source" class="text-body-small">{{ module.source === 'real' ? 'The real one' : 'Follows the real one' }}: {{ about(run.real[module.id]) }}</div>

                  <div v-for="stock in stocksOf(module.id)" :key="stock.stock" class="text-body-small" :class="{ empty: stock.left === 0 }">
                    {{ stock.left === 0 ? `No ${stock.stock.toLowerCase()} left` : `${stock.left} of ${stock.capacity} ${stock.stock.toLowerCase()}` }}{{ stock.coming ? `, ${stock.coming.by} ${stock.coming.at > run.t ? `comes in ${digits(stock.coming.at - run.t)} s` : 'is due'}` : '' }}

                    <button
                      v-if="stock.left < stock.capacity"
                      class="link"
                      title="You refill it now; whoever was coming is told"
                      type="button"
                      @click="live.refill(module.id)"
                    >Refill it</button>
                  </div>

                  <div v-if="canBeShort && module.kind === 'filling' && module.source !== 'real' && !module.out" class="text-body-small">
                    <button
                      class="link"
                      title="The next vial gets too little: it is topped up"
                      type="button"
                      @click="live.short(module.id)"
                    >Make the next fill short</button>
                  </div>
                </div>

                <ResetButton v-if="module.state === 'reset'" :real="module.source === 'real'" @reset="live.reset(module.id)" />

                <v-menu v-if="module.out && !module.source">
                  <template #activator="{ props }">
                    <v-btn v-bind="props" append-icon="mdi-menu-down" size="small" variant="tonal">Plug in</v-btn>
                  </template>

                  <v-list density="compact">
                    <v-list-item
                      v-for="place in live.free.value"
                      :key="place"
                      :title="place === module.place ? `${place}, where it was` : place"
                      @click="live.plug(module, place)"
                    />
                  </v-list>
                </v-menu>

                <v-btn
                  v-else-if="!module.source"
                  :aria-label="`Unplug ${module.id}`"
                  density="comfortable"
                  icon="mdi-power-plug-off-outline"
                  size="small"
                  title="Unplug it"
                  variant="text"
                  @click="live.unplug(module.id)"
                />
              </div>
            </li>
          </ul>
        </template>

        <div v-else class="d-flex flex-wrap ga-2">
          <v-btn color="primary" :disabled="Boolean(liveLacks)" variant="flat" @click="live.start()">Run it again</v-btn>
          <v-btn v-if="moved" variant="tonal" @click="keepLine">Keep this layout</v-btn>
          <v-btn variant="text" @click="live.close()">Close</v-btn>
        </div>
      </template>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import { digits } from '../format'
  import { STATES } from '../live'
  import { about } from '../useField'
  import { markOf } from '../useLive'
  import { useSimulation } from '../useSimulation'
  import ResetButton from './ResetButton.vue'

  /** The run watched as it is computed: how far it is, and its modules to be unplugged, plugged in and reset. */
  const { live, liveLacks, use, services } = useSimulation()
  const { run, running } = live
  const units = computed(() => run.value?.log?.units.filter(Boolean) ?? [])
  const givenUp = computed(() => units.value.filter(unit => unit.givenUp).length)
  const made = computed(() => units.value.filter(unit => unit.t1 !== null && !unit.givenUp).length)
  const moved = computed(() => (run.value?.log?.modules ?? []).some(({ state }) => state === 'unplugged' || state === 'starting'))

  const stocksOf = (id: string) => (run.value?.log?.stocks ?? []).filter(stock => stock.id === id)
  const canBeShort = computed(() => services.value.agents.stocks)

  function keepLine () {
    const line = live.left()
    if (line) {
      use({ ...line, name: `${line.name}, after a live run`.slice(0, 80) })
    }
  }
</script>

<style scoped>
.modules { list-style: none; padding: 0; display: grid; gap: 10px; }
.what { flex: 1; min-width: 120px; }
.empty { color: rgb(var(--v-theme-error)); }
.link { padding: 0; border: 0; background: none; font: inherit; color: rgb(var(--v-theme-primary)); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
i { flex: none; width: 10px; height: 10px; border-radius: 50%; background: #8a979e; }
i.good { background: #2A918B; }
i.asks { background: #F07D2E; }
i.wrong { background: #c23b2e; }
i.out { background: none; border: 2px solid #8a979e; }
</style>
