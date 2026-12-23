<template>
  <div>
    <p v-if="text" class="text-body-medium mb-2" role="status">{{ text }}</p>

    <v-btn
      :disabled="busy && !check?.busy"
      :loading="check?.busy"
      prepend-icon="mdi-account-network-outline"
      size="small"
      variant="tonal"
      @click="start"
    >{{ check ? 'Check again' : 'Check with the agents' }}</v-btn>
  </div>
</template>

<script setup lang="ts">
  import type { LineConfig } from '../engine/config'
  import type { Outcome } from '../engine/experiment'
  import { stat } from '../engine/experiment'
  import { digits, signed } from '../format'
  import { useAgentsCheck } from '../useAgentsCheck'

  /** A line tried on the agents' own code, beside what the simulation says of it. */
  const props = defineProps<{ config: LineConfig, outcome?: Outcome }>()
  const { busy, of, run } = useAgentsCheck()
  const check = computed(() => of(props.config))

  function start () {
    void run(props.config)
  }

  const text = computed(() => {
    const now = check.value
    if (!now) {
      return ''
    }
    if (now.error) {
      return `Could not check: ${now.error}.`
    }
    const spans = now.runs.flatMap(run => run.ok && run.span ? [run.span] : [])
    const stuck = now.runs.filter(run => !run.ok)
    const simulated = props.outcome?.means?.span.mean
    const says: string[] = []
    if (spans.length > 0) {
      const span = stat(spans).mean
      says.push(`The agents take ${digits(span)} s for the batch${simulated ? `; the simulation says ${digits(simulated)} s (${signed(100 * (simulated / span - 1))} %)` : ''}.`)
    }
    if (stuck.length > 0) {
      says.push(`${stuck.length} of ${now.runs.length} runs did not finish: ${stuck[0]!.why}.`)
    }
    if (now.busy) {
      says.push('Running, ten seconds to a minute…')
    }
    return says.join(' ')
  })
</script>
