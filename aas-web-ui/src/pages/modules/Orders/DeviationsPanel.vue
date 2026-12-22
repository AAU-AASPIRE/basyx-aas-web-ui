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

      <template v-if="d.recovery?.result === 'Planned' && d.state !== 'Closed'">
        <v-alert
          v-if="d.recovery.inPlace"
          class="mt-2"
          density="compact"
          type="warning"
          variant="tonal"
        >Someone has to reach over the table. It is planned only with the table stopped: keep it stopped until the unit is off.</v-alert>

        <v-list v-if="d.recovery.steps.length > 0" class="mt-1" density="compact">
          <v-list-item v-for="(s, i) in d.recovery.steps.map(step)" :key="i" :prepend-icon="icons[s.kind]">
            {{ i + 1 }}. <strong>{{ s.resource }}</strong>: {{ s.text }}
          </v-list-item>
        </v-list>

        <div v-else class="text-body-medium mt-2">Nothing is left to put right: approving closes it.</div>

        <div class="d-flex ga-2 mt-2">
          <v-btn
            color="primary"
            :loading="busy === d.id"
            size="small"
            variant="tonal"
            @click="act(d, () => api.approve(order.number, d.id, d.recovery!.plannedAt!))"
          >{{ d.recovery.steps.length > 0 ? 'Approve and run' : 'Approve and close' }}</v-btn>

          <v-btn
            :disabled="busy !== undefined"
            size="small"
            variant="text"
            @click="act(d, () => api.decline(order.number, d.id))"
          >Decline</v-btn>
        </div>
      </template>

      <div v-else-if="d.recovery?.result === 'Running'" class="text-body-medium mt-2">
        <v-progress-linear class="mb-2" indeterminate />
        The recovery runs, approved {{ when(d.recovery.approvedAt) }}. What a person has to do shows on the Operator page.
      </div>

      <template v-else-if="d.state !== 'Closed'">
        <div v-if="d.recovery" class="text-body-medium mt-2">{{ d.recovery.result === 'Failed' ? `The last recovery failed ${when(d.recovery.endedAt)}.` : 'The last plan was declined.' }}</div>

        <div class="d-flex ga-2 mt-2 flex-wrap">
          <v-btn
            :disabled="!allowed"
            :loading="busy === d.id"
            size="small"
            variant="tonal"
            @click="act(d, () => api.recover(order.number, d.id))"
          >Plan recovery</v-btn>

          <v-btn
            v-if="d.unit"
            :disabled="!allowed || busy !== undefined"
            size="small"
            variant="text"
            @click="act(d, () => api.recover(order.number, d.id, true))"
          >The shuttle cannot move: remove the unit in place</v-btn>
        </div>
      </template>

      <template v-else>
        <div v-if="closureText(d, order, when)" class="closure text-body-small mt-1">{{ closureText(d, order, when) }}</div>
        <div v-if="d.closure?.stillOpen?.length" class="text-body-small mt-1">Not in order then: {{ d.closure.stillOpen.join('; ') }}</div>
      </template>

      <template v-if="d.state !== 'Closed' && d.recovery?.result !== 'Running'">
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
  import { causeText, closureText, concernsText, deviationColor, reasonText, step } from './deviations'
  import * as api from './orders'
  import { when } from './orders'

  /** `allowed`: no order runs and no recovery does; one is planned from the line as it stands. */
  const props = defineProps<{ order: Order, allowed: boolean }>()
  const emit = defineEmits<{ changed: [] }>()

  const icons = { person: 'mdi-account-hard-hat', motion: 'mdi-arrow-right-bold', command: 'mdi-cog-outline' }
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
      emit('changed') // a refused approval may have planned it again
    }
  }
</script>

<style scoped>
.closure { overflow-wrap: anywhere; }
.reason { overflow-wrap: anywhere; max-height: 5em; overflow-y: auto; }
</style>
