<template>
  <v-card
    v-if="inspection"
    border
    flat
    rounded="lg"
    title="Rejects"
  >
    <v-card-text>
      <p class="text-body-medium mb-3">The inspection's verdict is simulated: every vial passes but those told to fail here. A failed vial is discarded, and its record says it was forced.</p>

      <div class="d-flex align-center ga-3 flex-wrap">
        <v-btn
          color="primary"
          :disabled="!connected || !!sending"
          :loading="sending === `FailNext ${inspection.agent}`"
          prepend-icon="mdi-close-octagon-outline"
          variant="tonal"
          @click="send('FailNext')"
        >Reject the next vial</v-btn>

        <v-text-field
          v-model.number="every"
          density="compact"
          hide-details
          label="Or every so many (0: none)"
          max-width="220"
          min="0"
          type="number"
          variant="outlined"
        />

        <v-btn
          :disabled="!connected || !!sending || !valid"
          :loading="sending === `FailEvery ${inspection.agent}`"
          variant="text"
          @click="send('FailEvery')"
        >Set</v-btn>
      </div>
    </v-card-text>

    <v-alert
      v-if="answer"
      class="ma-2"
      closable
      density="compact"
      :type="answer.accepted ? 'success' : 'error'"
      variant="tonal"
      @click:close="answer = undefined"
    >{{ answer.accepted ? done : answer.refused }}</v-alert>
  </v-card>
</template>

<script setup lang="ts">
  import type { CommandEntry } from '../gateway'
  import { inspectionMachine } from '../gateway'
  import { useGateway } from '../useGateway'

  const WHY = 'to show how a rejected vial is handled'

  const { view, connected, sending, skill } = useGateway()
  // An order to its agent: under the behaviour tree there is none to take it.
  const inspection = computed(() => view.value?.orchestrator === 'bt' ? undefined : inspectionMachine(view.value?.machines ?? []))

  const every = ref<number | ''>(0)
  const valid = computed(() => Number.isInteger(every.value) && Number(every.value) >= 0)
  const answer = ref<CommandEntry>()
  const done = ref('')

  async function send (name: 'FailNext' | 'FailEvery') {
    const agent = inspection.value?.agent
    if (!agent) {
      return
    }
    done.value = name === 'FailNext'
      ? 'The next vial inspected is rejected'
      : (every.value === 0 ? 'No vial is rejected any more' : `Every ${every.value}. vial is rejected`)
    try {
      answer.value = await skill(agent, name, WHY, name === 'FailEvery' ? { Vials: every.value } : {})
    } catch (error_) {
      answer.value = { command: name, by: '', why: WHY, time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    }
  }
</script>
