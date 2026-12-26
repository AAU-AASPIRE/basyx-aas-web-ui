<template>
  <div>
    <div class="tasks">
      <button
        v-for="card in cards"
        :key="card.unit.task"
        :aria-pressed="card.unit.task === chosen"
        class="task"
        :class="{ 'task--chosen': card.unit.task === chosen }"
        type="button"
        @click="emit('choose', card.unit.task)"
      >
        <span class="d-flex align-center ga-2 w-100">
          <VialDot :look="card.look" :number="card.unit.ordinal" />

          <span class="task__name">
            <span class="text-body-medium font-weight-medium">{{ card.name }}</span>
            <span v-if="card.on" class="text-body-small text-medium-emphasis">on {{ card.on }}</span>
          </span>

          <v-spacer />
          <span v-if="card.lasts" class="text-body-small text-medium-emphasis text-no-wrap">{{ card.lasts }}</span>
        </span>

        <span v-if="card.where" class="text-body-medium">{{ card.where }}</span>

        <span
          v-for="line in card.lines"
          :key="line.key"
          class="task__line text-body-small"
          :class="{ 'task__line--waits': line.waits }"
        ><v-icon :icon="line.waits ? 'mdi-timer-sand' : 'mdi-play'" size="14" /><span class="flex-grow-1">{{ line.text }}</span><span v-if="line.since" class="text-no-wrap">{{ lasting(view.at - line.since) }}</span></span>

        <span v-if="card.more > 0" class="text-body-small text-medium-emphasis">and {{ card.more }} more</span>
      </button>

      <div v-if="next" class="task task--next text-body-small text-medium-emphasis">{{ next.text }}</div>
    </div>

    <div v-if="ended.length > 0" class="d-flex flex-wrap align-center ga-2 mt-3">
      <span class="text-body-small text-medium-emphasis">Ended:</span>

      <button
        v-for="unit in ended"
        :key="unit.task"
        :aria-pressed="unit.task === chosen"
        class="ended"
        :class="{ 'ended--chosen': unit.task === chosen }"
        type="button"
        @click="emit('choose', unit.task)"
      ><VialDot :look="unit.state === 'failed' ? 'failed' : 'plain'" :number="unit.ordinal" :title="`${named(unit)} ${unit.state}`" /></button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import type { Route, Unit, UnitsView } from '../units'
  import { labelOf, lasting, lookOf, placeOf, short, unitName, waiting } from '../units'
  import VialDot from './VialDot.vue'

  /** The batch's tasks: those that run, each with where it is and what its open steps do or wait for, then those that have ended. */
  const props = defineProps<{ view: UnitsView, process: Route, chosen?: string }>()
  const emit = defineEmits<{ choose: [task: string] }>()

  const SHOWN = 3
  const running = (unit: Unit) => ['running', 'releasing', 'halted'].includes(unit.state)
  function named (unit: Unit): string {
    const name = unitName(props.view, unit.task)
    return name.charAt(0).toUpperCase() + name.slice(1)
  }

  const waits = computed(() => waiting(props.view, props.process))
  const next = computed(() => waits.value.find(line => !line.unit))
  const ended = computed(() => props.view.units.filter(unit => !running(unit)))

  const cards = computed(() => props.view.units.filter(unit => running(unit)).map(unit => {
    const place = placeOf(unit, props.process)
    const said = waits.value.filter(line => line.unit === unit)
    const steps = unit.open.map(({ step, since }) => {
      const wait = said.find(line => line.key === `${unit.task} ${step}`)
      return wait
        ? { key: step, text: wait.text.charAt(0).toUpperCase() + wait.text.slice(1), since: wait.since, waits: true }
        : { key: step, text: labelOf(props.process, step), since, waits: false }
    })
    const lines = [...said.filter(line => line.key === `${unit.task} release`).map(line => ({ key: line.key, text: `It ${line.text}`, since: undefined, waits: true })), ...steps]
    const carrier = [...props.process.carriers].map(role => unit.assigned[role]).find(Boolean)
    const label = place.stop?.label
    let where = ''
    if (place.stop && unit.state === 'running') {
      where = place.kind === 'at' ? `In ${label}` : `On the way to ${label}`
    }
    return {
      unit,
      name: named(unit),
      on: short(carrier) || undefined,
      look: lookOf(unit, place),
      where,
      lines: lines.slice(0, SHOWN),
      more: Math.max(0, lines.length - SHOWN),
      lasts: unit.began === undefined ? '' : lasting(props.view.at - unit.began),
    }
  }))
</script>

<style scoped>
.tasks { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
.task {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));
  text-align: left;
}
button.task { cursor: pointer; }
button.task:hover { border-color: rgb(var(--v-theme-primary)); }
.task--chosen { border-color: rgb(var(--v-theme-primary)); box-shadow: 0 0 0 1px rgb(var(--v-theme-primary)); }
.task--next { justify-content: center; border-style: dashed; }
.task__name { display: flex; flex-direction: column; line-height: 1.25; }
.task__line { display: flex; align-items: flex-start; gap: 6px; width: 100%; opacity: 0.8; }
.task__line--waits { opacity: 1; }
.task__line--waits :deep(.v-icon) { color: rgb(var(--v-theme-warning)); }
.ended { padding: 2px; background: none; border: 1px solid transparent; border-radius: 16px; cursor: pointer; }
.ended:hover, .ended--chosen { border-color: rgb(var(--v-theme-primary)); }
</style>
