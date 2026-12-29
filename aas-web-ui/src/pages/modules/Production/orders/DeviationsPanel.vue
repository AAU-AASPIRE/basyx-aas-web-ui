<template>
  <div v-if="deviations.length > 0" class="mb-4">
    <div class="text-title-small mb-2">Deviations</div>

    <v-alert
      v-if="error"
      class="mb-2"
      closable
      density="compact"
      type="warning"
      variant="tonal"
      @click:close="error = ''"
    >{{ error }}</v-alert>

    <v-card v-for="d in deviations" :key="d.id" class="pa-3 mb-2" variant="outlined">
      <div class="d-flex align-center ga-2 flex-wrap">
        <v-chip :color="deviationColor[d.state]" size="small" variant="tonal">{{ d.state }}</v-chip>
        <strong>{{ causeText(d) }}</strong>
        <v-spacer />
        <span class="text-body-small text-medium-emphasis">{{ when(d.raisedAt) }}</span>
      </div>

      <div v-if="reasonText(d)" class="reason text-body-small mt-1">{{ reasonText(d) }}</div>
      <div class="text-body-small mt-1">Concerns {{ concernsText(d) || 'nothing the store names' }}</div>

      <template v-if="d.state === 'Closed'">
        <div v-if="closureText(d, order, when)" class="closure text-body-small mt-1">{{ closureText(d, order, when) }}</div>
        <div v-if="d.closure?.stillOpen?.length" class="text-body-small mt-1">Not in order then: {{ d.closure.stillOpen.join('; ') }}</div>
      </template>

      <template v-if="d.state === 'Open'">
        <v-btn
          v-if="closing?.id !== d.id"
          class="mt-2"
          :disabled="busy !== undefined"
          size="small"
          variant="text"
          @click="error = ''; ask(d)"
        >Close without recovery</v-btn>

        <v-card v-else class="pa-3 mt-2" variant="tonal">
          <v-alert
            v-if="closing.unresolved.length > 0"
            class="mb-3"
            density="compact"
            type="warning"
            variant="tonal"
          >Still not in order: {{ closing.unresolved.join('; ') }}. Closing changes nothing of this.</v-alert>

          <div v-else class="text-body-medium mb-3">The state store shows nothing left to put right.</div>

          <v-textarea
            v-model="closing.reason"
            auto-grow
            density="compact"
            hide-details
            label="Why it is closed without a recovery"
            rows="1"
            variant="outlined"
          />

          <div class="d-flex ga-2 mt-2">
            <v-btn
              color="primary"
              :disabled="closing.reason.trim() === ''"
              :loading="busy === d.id"
              size="small"
              variant="tonal"
              @click="close(d)"
            >Close it</v-btn>

            <v-btn :disabled="busy !== undefined" size="small" variant="text" @click="closing = undefined">Cancel</v-btn>
          </div>
        </v-card>
      </template>
    </v-card>
  </div>
</template>

<script setup lang="ts">
  import type { Deviation } from './deviations'
  import type { Order } from './orders'
  import { causeText, closureText, concernsText, deviationColor, reasonText } from './deviations'
  import * as api from './orders'
  import { when } from './orders'

  const props = defineProps<{ order: Order }>()
  const emit = defineEmits<{ changed: [] }>()

  const busy = ref<string>()
  const error = ref('')
  /** The one being closed without a recovery: what is not in order, as shown, and the person's reason. */
  const closing = ref<{ id: string, unresolved: string[], reason: string }>()
  const deviations = computed(() => props.order.deviations ?? [])

  async function ask (d: Deviation, reason = '') {
    busy.value = d.id
    try {
      closing.value = { id: d.id, unresolved: (await api.unresolved(props.order.number, d.id)).unresolved, reason }
    } catch (error_) {
      closing.value = undefined
      error.value ||= (error_ as Error).message
    } finally {
      busy.value = undefined
    }
  }

  async function close (d: Deviation) {
    const { reason, unresolved } = closing.value!
    await act(d, () => api.close(props.order.number, d.id, reason, unresolved))
    await (error.value ? ask(d, reason) : closing.value = undefined) // refused: shown as it is now
  }

  async function act (d: Deviation, call: () => Promise<unknown>) {
    busy.value = d.id
    error.value = ''
    try {
      await call()
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      busy.value = undefined
      emit('changed')
    }
  }
</script>

<style scoped>
.closure { overflow-wrap: anywhere; }
.reason { overflow-wrap: anywhere; max-height: 5em; overflow-y: auto; }
</style>
