<template>
  <v-alert
    v-if="station.troubles.length > 0"
    class="mb-3"
    density="compact"
    :type="station.real?.connected ? 'warning' : 'error'"
    variant="tonal"
  >
    <div v-for="trouble in station.troubles" :key="trouble">{{ trouble }}</div>
  </v-alert>

  <div class="now mb-3">
    <v-chip :color="station.real?.connected ? stateColor(station.state) : 'error'" prepend-icon="mdi-state-machine" size="small" variant="flat">{{ station.state }}</v-chip>
    <v-chip v-if="station.machine?.mode" size="small" variant="tonal">{{ station.machine.mode }}</v-chip>
    <span class="text-body-medium">{{ doing }}</span>
  </div>

  <dl v-if="figures.length > 0" class="figures mb-3">
    <div v-for="[what, value] in figures" :key="what">
      <dt>{{ what }}</dt>
      <dd>{{ value }}</dd>
    </div>
  </dl>

  <template v-if="bars.length > 1">
    <div class="text-body-small text-medium-emphasis mb-1">Its last {{ bars.length }} steps, up to {{ digits(longest, 1) }} s</div>

    <div class="bars mb-3" role="img">
      <i
        v-for="bar in bars"
        :key="bar.at"
        :class="{ failed: !bar.done }"
        :style="{ height: `${Math.max(4, 100 * bar.seconds / longest)}%` }"
        :title="`${digits(bar.seconds, 1)} s${bar.done ? '' : ', failed'}, ${ago(now - bar.at)}`"
      />
    </div>
  </template>

  <div v-for="stock in Object.values(station.machine?.stock ?? {})" :key="stock.name" class="mb-3">
    <div class="text-body-small">{{ stock.name }}: {{ stockLabel(stock) }}</div>

    <v-progress-linear
      v-if="stock.capacity > 0"
      :color="stock.empty ? 'error' : (stock.calling ? 'warning' : 'primary')"
      height="6"
      :model-value="100 * stock.left / stock.capacity"
      rounded
    />
  </div>

  <HealthFacts v-if="station.reading" quiet :reading="station.reading" />
  <p v-else class="text-body-small text-medium-emphasis">Its AAS names no service that tells of its health.</p>
</template>

<script setup lang="ts">
  import type { Station } from '../realLine'
  import HealthFacts from '../../components/HealthFacts.vue'
  import { stockLabel } from '../../gateway'
  import { stateColor } from '../../health'
  import { digits } from '../format'
  import { ago, cycleOf } from '../realLine'
  import { readings } from '../useField'
  import { useSimulation } from '../useSimulation'

  /** One of the real line's stations: what it does, how long its steps take, what it uses up and how it is. */
  const props = defineProps<{ station: Station }>()
  const { now } = useSimulation().realLine.value!

  const doing = computed(() => {
    const { real } = props.station
    if (!real?.connected) {
      return ''
    }
    return real.doing ? `${real.doing} runs${real.began ? ` for ${digits(Math.max(0, now.value - real.began))} s` : ''}` : 'No step runs'
  })
  const figures = computed(() => {
    const { real } = props.station
    const found: [string, string][] = []
    if (real?.took) {
      found.push(['A step takes', `${digits(real.took.mean, 1)} ± ${digits(real.took.spread, 1)} s`])
    }
    const { every, last } = real ? cycleOf([real]) : {}
    if (every !== undefined) {
      found.push(['One every', `${digits(every, 1)} s`])
    }
    if (last !== undefined) {
      found.push(['The last one', ago(now.value - last)])
    }
    const measured = real?.connected ? readings(real) : ''
    if (measured) {
      found.push(['Measured', measured])
    }
    return found
  })
  const bars = computed(() => (props.station.real?.steps ?? []).slice(-24).map(([from, to, done]) => ({ at: to, seconds: to - from, done })))
  const longest = computed(() => Math.max(...bars.value.map(({ seconds }) => seconds)))
</script>

<style scoped>
.now { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.figures { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; }
dt { font-size: 12px; color: rgba(var(--v-theme-on-surface), .7); }
dd { margin: 0; font-size: 14px; }
.bars { display: flex; align-items: flex-end; gap: 2px; height: 44px; }
.bars i { flex: 1; max-width: 14px; border-radius: 2px 2px 0 0; background: #2A918B; }
.bars i.failed { background: #c23b2e; }
</style>
