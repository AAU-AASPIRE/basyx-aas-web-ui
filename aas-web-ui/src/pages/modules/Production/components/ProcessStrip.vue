<template>
  <div>
    <div class="strip" :style="{ gridTemplateColumns: `repeat(${columns.length}, minmax(64px, 1fr) minmax(112px, auto)) minmax(64px, 1fr)` }">
      <template v-for="(stops, column) in columns" :key="column">
        <div class="way">
          <VialDot v-for="vial in onTheWay(column)" :key="vial.unit.task" v-bind="dot(vial)" />
        </div>

        <div class="d-flex flex-column ga-2">
          <button
            v-for="stop in stops"
            :key="stop.name"
            :aria-expanded="chosen === stop.name"
            class="stop"
            :class="{ 'stop--chosen': chosen === stop.name }"
            :title="`The claims and moves around ${stop.label}`"
            type="button"
            @click="chosen = chosen === stop.name ? undefined : stop.name"
          >
            <LinePicture :name="picture(stop)" :size="40" />
            <span class="text-body-medium font-weight-medium">{{ stop.label }}</span>
            <span class="stop__dots"><VialDot v-for="vial in inStep(stop)" :key="vial.unit.task" v-bind="dot(vial)" /></span>
            <span class="text-body-small text-medium-emphasis">{{ doneAt(stop) }} done</span>
          </button>
        </div>
      </template>

      <div class="way">
        <VialDot v-for="vial in past" :key="vial.unit.task" v-bind="dot(vial)" />
      </div>
    </div>

    <div class="d-flex flex-wrap ga-4 mt-3 text-body-small text-medium-emphasis">
      <span v-for="item in legend" :key="item.text" class="d-inline-flex align-center ga-1"><VialDot :look="item.look" :number="item.number" />{{ item.text }}</span>
    </div>

    <v-table v-if="around.length > 0" class="mt-3" density="compact">
      <thead><tr><th>Around {{ labelOf(process, chosen!) }}</th><th>Vials in it</th><th>Done by</th></tr></thead>

      <tbody>
        <tr v-for="row in around" :key="row.name">
          <td :class="{ 'font-weight-medium': row.name === chosen }">{{ labelOf(process, row.name) }}</td>
          <td><div class="d-flex ga-1"><VialDot v-for="vial in row.vials" :key="vial.unit.task" v-bind="dot(vial, row.name)" /></div></td>
          <td>{{ row.done }} of {{ view.units.length }}</td>
        </tr>
      </tbody>
    </v-table>
  </div>
</template>

<script setup lang="ts">
  import type { Place, Route, Stop, Unit, UnitsView } from '../units'
  import { labelOf, lasting, placeOf, short, stepsAround } from '../units'
  import VialDot from './VialDot.vue'

  const props = defineProps<{ view: UnitsView, process: Route }>()

  interface Vial { unit: Unit, place: Place }

  const chosen = ref<string>()
  const columns = computed(() => {
    const found: Stop[][] = []
    for (const stop of props.process.stops) {
      (found[stop.column] ??= []).push(stop)
    }
    return found
  })
  // Those that have ended are counted at the steps they had, not drawn.
  const vials = computed<Vial[]>(() => props.view.units.filter(unit => ['running', 'releasing', 'halted'].includes(unit.state))
    .map(unit => ({ unit, place: placeOf(unit, props.process) })))
  const onTheWay = (column: number) => vials.value.filter(({ place }) => place.kind === 'to' && place.stop?.column === column)
  const inStep = (stop: Stop) => vials.value.filter(({ place }) => place.kind === 'at' && place.stop?.name === stop.name)
  const past = computed(() => vials.value.filter(({ place }) => place.kind === 'past'))
  const doneAt = (stop: Stop) => props.view.units.filter(unit => unit.done.includes(stop.name)).length

  const around = computed(() => {
    const stop = props.process.stops.find(stop => stop.name === chosen.value)
    return stop
      ? stepsAround(props.process, stop).map(({ name }) => ({
        name,
        vials: vials.value.filter(({ unit }) => unit.open.some(step => step.step === name)),
        done: props.view.units.filter(unit => unit.done.includes(name)).length,
      }))
      : []
  })

  function dot ({ unit, place }: Vial, step?: string) {
    const open = step ? unit.open.filter(item => item.step === step) : unit.open
    const waits = open.some(item => item.waits) && (step !== undefined || place.kind !== 'at')
    let look: 'failed' | 'plain' | 'waits' | 'step' | 'way' = place.kind === 'at' ? 'step' : 'way'
    if (unit.state !== 'running') {
      look = unit.state === 'releasing' ? 'failed' : 'plain'
    } else if (waits) {
      look = 'waits'
    }
    const doing = open.map(item => `${labelOf(props.process, item.step)} ${item.waits ? 'waits' : 'runs'} for ${lasting(props.view.at - (item.waits?.since ?? item.since))}`)
    return {
      number: unit.ordinal,
      look,
      title: [`Vial ${unit.ordinal}`, ...doing].join('\n'),
    }
  }

  /** The module that does the step for the vials there, else any that does. */
  function picture (stop: Stop): string {
    const unit = props.view.units.find(unit => stop.role !== undefined && unit.assigned[stop.role])
    return short(unit?.assigned[stop.role ?? '']) || stop.name
  }

  const legend = [
    { look: 'step' as const, number: 1, text: 'in the step' },
    { look: 'way' as const, number: 2, text: 'on its way' },
    { look: 'waits' as const, number: 3, text: 'waits' },
    { look: 'failed' as const, number: 4, text: 'failed, what it holds is let go' },
  ]
</script>

<style scoped>
.strip { display: grid; align-items: stretch; overflow-x: auto; padding-bottom: 4px; }
.way {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  align-content: center;
  justify-content: center;
  padding: 0 6px;
  background: linear-gradient(rgba(var(--v-border-color), 0.24), rgba(var(--v-border-color), 0.24)) center / 100% 2px no-repeat;
}
.way > * { background-color: rgb(var(--v-theme-surface)); }
.way > .vial-dot--waits { background-color: rgb(var(--v-theme-warning)); }
.way > .vial-dot--failed { background-color: rgb(var(--v-theme-error)); }
.stop {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));
  cursor: pointer;
}
.stop:hover, .stop--chosen { border-color: rgb(var(--v-theme-primary)); }
.stop__dots { display: flex; gap: 4px; min-height: 26px; }
</style>
