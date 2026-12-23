<template>
  <div>
    <template v-if="step.kind === 'ask'">
      <p class="text-body-small mb-2">
        <code>{{ PREFIX }}{{ step.messages[0]!.key }}</code>
      </p>

      <FieldTable class="mb-3" :rows="request" />

      <div class="text-title-small mb-1">The answers</div>

      <v-table density="compact">
        <tbody>
          <tr v-for="(answer, i) in answers" :key="i" :class="{ 'text-medium-emphasis': !answer.can }">
            <td class="text-no-wrap">{{ nameOf(answer.from) }}</td>
            <td><v-chip :color="answer.can ? 'success' : undefined" size="x-small" variant="tonal">{{ answer.kind }}</v-chip></td>
            <td>{{ answer.text }}</td>
          </tr>
        </tbody>
      </v-table>
    </template>

    <template v-else-if="step.kind === 'decision' && options.length > 0">
      <OptionChart :chosen="message!.plan?.[0]?.agent" :options="options" />
      <p class="text-body-small text-medium-emphasis mt-2">Its rule: the sequence of steps that ends first ({{ (message!.criteria ?? '').split(' over ')[0] }}); with equal ends, the shorter way.</p>
    </template>

    <template v-else>
      <template v-for="(one, i) in step.messages" :key="i">
        <p v-if="one.key" class="text-body-small mb-1"><strong>{{ one.type }}</strong> <code>{{ PREFIX }}{{ one.key }}</code></p>

        <FieldTable class="mb-3" :rows="rowsOf(one)" />
      </template>
    </template>

    <p v-if="legend.length > 0" class="text-body-small text-medium-emphasis d-flex flex-wrap ga-3">
      <span v-for="source in legend" :key="source"><v-icon class="mr-1" :icon="sources[source].icon" size="x-small" />{{ sources[source].label }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
  import type { Option, Row, Source, Step } from './story'
  import FieldTable from './FieldTable.vue'
  import OptionChart from './OptionChart.vue'
  import { nameOf, rowsOf, seconds, sources } from './story'

  const props = defineProps<{ step: Step }>()

  const PREFIX = 'aaspire/lab/'

  const message = computed(() => props.step.messages[0])
  const queries = computed(() => props.step.messages.filter(one => one.how === 'query'))
  const options = computed(() => (message.value?.alternatives ?? []).filter((option): option is Option => typeof option?.finish === 'number'))

  /** What is asked: the one request, or the two sent at once. */
  const request = computed<Row[]>(() => props.step.kind === 'ask' ? queries.value.flatMap(query => rowsOf(query)).filter((row, i, all) => all.findIndex(other => other.name === row.name && other.value === row.value) === i) : [])

  const answers = computed(() => props.step.messages.filter(one => one.how === 'reply').map(answer => {
    const quote = answer.elements?.Quote ?? {}
    const can = Boolean(quote.Skill)
    const legs = Object.keys(answer.elements?.Travel ?? {}).length
    return {
      from: answer.from, can, kind: String(quote.Kind),
      text: can
        ? (legs > 0 ? `${legs} ways, each with its time` : `${quote.Skill}: from ${seconds(quote.EarliestStart)}, takes ${seconds(quote.Duration)}`)
        : `offers no ${queries.value.find(query => query.talk === answer.talk)?.elements?.Capability}`,
    }
  }).toSorted((a, b) => Number(b.can) - Number(a.can)))

  const legend = computed<Source[]>(() => {
    const rows = props.step.kind === 'ask' ? request.value : (options.value.length > 0 ? [] : props.step.messages.flatMap(one => rowsOf(one)))
    return [...new Set(rows.flatMap(row => row.source ? [row.source] : []))]
  })
</script>

<style scoped>
code { overflow-wrap: anywhere; }
</style>
