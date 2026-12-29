<template>
  <div v-if="offered" class="mb-4">
    <div class="text-title-small mb-2">Recovery of the line</div>

    <v-alert
      v-if="error"
      class="mb-2"
      closable
      density="compact"
      type="warning"
      variant="tonal"
      @click:close="error = ''"
    >{{ error }}</v-alert>

    <v-card class="pa-3" variant="outlined">
      <template v-if="r?.result === 'Waiting'">
        <v-progress-linear class="mb-2" indeterminate />
        <div class="text-body-medium">No more units begin. {{ running ? `${running} still on the line may end; if what failed stands in their way, stop them too.` : 'The last ones end.' }} Then you say where the others are.</div>

        <v-btn
          class="mt-2"
          color="error"
          :loading="busy"
          size="small"
          variant="tonal"
          @click="act(() => api.recover(order.number, true))"
        >Stop these too</v-btn>
      </template>

      <template v-else-if="r && asking">
        <v-alert
          v-for="reason in r.result === 'Impossible' ? r.reasons : []"
          :key="reason"
          class="mb-2"
          density="compact"
          type="error"
          variant="tonal"
        >{{ reason }}</v-alert>

        <template v-if="asked">
          <div class="text-body-medium mb-2">{{ asked.units.length > 0 ? 'Look at the line: where are these units now?' : 'No unit is left on the line.' }}</div>

          <v-select
            v-for="u in asked.units"
            :key="u.unit"
            v-model="places[u.unit]"
            class="mb-2"
            density="compact"
            hide-details
            :items="choices(u.heldBy)"
            :label="unitText(u.unit)"
            variant="outlined"
          />

          <template v-if="asked.wrong.length > 0">
            <div class="text-body-medium mt-3">Not as an order finds it. Take the tick away from what is to be left as it is:</div>

            <v-checkbox
              v-for="w in asked.wrong"
              :key="w.resource"
              v-model="wanted"
              density="compact"
              hide-details
              :label="w.text"
              :value="w.resource"
            />
          </template>

          <v-checkbox
            v-if="Object.values(places).some(p => p !== GONE)"
            v-model="inPlace"
            density="compact"
            hide-details
            label="What they are on cannot move: remove them where they stand"
          />

          <v-alert
            v-if="inPlace"
            class="mt-1"
            density="compact"
            type="warning"
            variant="tonal"
          >Someone has to reach over the table: stop it first, and keep it stopped until the units are off.</v-alert>

          <div class="d-flex ga-2 mt-3">
            <v-btn
              color="primary"
              :disabled="!allowed"
              :loading="busy"
              size="small"
              variant="tonal"
              @click="plan"
            >Plan it</v-btn>

            <v-btn
              v-if="r.result === 'Planned'"
              :disabled="busy"
              size="small"
              variant="text"
              @click="again = false"
            >Back to the plan</v-btn>

            <v-btn :disabled="busy" size="small" variant="text" @click="ask">Read the line again</v-btn>
          </div>
        </template>

        <v-btn
          v-else-if="error"
          size="small"
          variant="tonal"
          @click="ask"
        >Read the line again</v-btn>

        <v-progress-linear v-else indeterminate />
      </template>

      <div v-else-if="r?.result === 'Planning'" class="text-body-medium">
        <v-progress-linear class="mb-2" indeterminate />
        <div>It is being planned.</div>

        <v-btn
          class="mt-2"
          :loading="busy"
          size="small"
          variant="text"
          @click="act(() => api.stopRecovery(order.number))"
        >Stop it</v-btn>
      </div>

      <template v-else-if="r?.result === 'Planned' || r?.result === 'Running'">
        <v-alert
          v-for="reason in r.reasons"
          :key="reason"
          class="mb-2"
          density="compact"
          type="warning"
          variant="tonal"
        >{{ reason }}</v-alert>

        <div v-if="r.parts.length === 0" class="text-body-medium">Nothing is left to put right.</div>

        <div v-for="(part, i) in r.parts" :key="i" class="mb-2">
          <div class="text-body-medium"><v-icon class="me-1" :color="PART[part.result].color" size="small">{{ PART[part.result].icon }}</v-icon><strong>{{ i + 1 }}. {{ partText(part, r) }}</strong></div>

          <v-list v-if="part.result === 'Planned' || part.result === 'Running'" class="py-0 ps-4" density="compact">
            <v-list-item
              v-for="(s, n) in part.steps.map(step)"
              :key="n"
              class="py-0"
              min-height="28"
              :prepend-icon="icons[s.kind]"
            ><strong>{{ s.resource }}</strong>: {{ s.text }}</v-list-item>
          </v-list>
        </div>

        <div v-if="r.result === 'Planned'" class="d-flex ga-2 mt-2 flex-wrap">
          <v-btn
            color="primary"
            :disabled="!allowed"
            :loading="busy"
            size="small"
            variant="tonal"
            @click="act(() => api.approve(order.number, r!.plannedAt!))"
          >{{ r.parts.length > 0 ? 'Approve and run' : 'Approve' }}{{ interrupted ? `, then make the other ${toCome(order)}` : '' }}</v-btn>

          <v-btn :disabled="busy" size="small" variant="text" @click="again = true">Change it</v-btn>
          <v-btn :disabled="busy" size="small" variant="text" @click="act(() => api.decline(order.number))">Decline</v-btn>
        </div>

        <template v-else>
          <v-progress-linear class="my-2" indeterminate />
          <div class="text-body-medium">It runs, approved {{ when(r.approvedAt) }}. What a person has to do shows on the Operator page.</div>

          <v-btn
            class="mt-2"
            color="error"
            :loading="busy"
            size="small"
            variant="tonal"
            @click="act(() => api.stopRecovery(order.number))"
          >Stop it</v-btn>
        </template>
      </template>

      <template v-else>
        <div v-if="r" class="text-body-medium mb-2">{{ ended(r) }}</div>
        <div v-if="interrupted" class="text-body-medium mb-2">{{ toCome(order) }} of {{ order.quantity }} units are still to be made.</div>

        <div class="d-flex ga-2 flex-wrap">
          <v-btn
            v-if="order.state === 'Running' || openDeviations(order).length > 0 || interrupted"
            color="primary"
            :disabled="order.state !== 'Running' && !allowed"
            :loading="busy"
            size="small"
            :title="order.state === 'Running' ? 'No more units begin; those on the line may end' : ''"
            variant="tonal"
            @click="act(() => api.recover(order.number))"
          >Recover the line</v-btn>

          <v-btn
            v-if="interrupted"
            :disabled="!allowed || busy"
            size="small"
            variant="text"
            @click="act(() => api.command(order.number, 'continue'))"
          >Make the other {{ toCome(order) }}</v-btn>
        </div>
      </template>
    </v-card>
  </div>
</template>

<script setup lang="ts">
  import type { Order } from './orders'
  import type { Question, Recovery } from './recovery'
  import { openDeviations } from './deviations'
  import * as api from './orders'
  import { shortName, toCome, when } from './orders'
  import { lastRecovery, PART, partText, step, unitText } from './recovery'

  /** `allowed`: no other order runs and no recovery does; the line is brought back once nothing does. */
  const props = defineProps<{ order: Order, allowed: boolean }>()
  const emit = defineEmits<{ changed: [] }>()

  const GONE = ''
  const ENDINGS: Record<string, string> = { Succeeded: 'The line was brought back', Failed: 'The last recovery did not end as planned', Declined: 'The last plan was declined' }
  const ended = (of: Recovery) => [ENDINGS[of.result], of.endedAt && when(of.endedAt), of.reasons.length > 0 && `(${of.reasons.join('; ')})`].filter(Boolean).join(' ')
  const icons = { person: 'mdi-account-hard-hat', motion: 'mdi-arrow-right-bold', command: 'mdi-cog-outline' }

  const busy = ref(false), again = ref(false), inPlace = ref(false)
  const error = ref('')
  const asked = ref<Question>()
  /** Where the person says each unit is, and what is to be brought back. */
  const places = ref<Record<string, string>>({}), wanted = ref<string[]>([])

  const r = computed(() => lastRecovery(props.order))
  const running = computed(() => props.order.progress.running ?? 0)
  const interrupted = computed(() => props.order.state === 'Interrupted')
  const asking = computed(() => again.value || ['Asked', 'Impossible'].includes(r.value?.result ?? ''))
  const offered = computed(() => props.order.state === 'Running' || interrupted.value || openDeviations(props.order).length > 0
    || (r.value !== undefined && !['Succeeded', 'Failed', 'Declined'].includes(r.value.result)))

  /** On the line, off it, or in the nest it has come to. */
  function choices (heldBy: string | null) {
    const known = heldBy && !asked.value!.places.includes(heldBy) ? [heldBy] : []
    return [...[...known, ...asked.value!.places].map(p => ({ title: shortName(p), value: p })), { title: 'No longer on the line', value: GONE }]
  }

  async function ask () {
    asked.value = undefined
    error.value = ''
    try {
      const found = await api.question(props.order.number)
      places.value = Object.fromEntries(found.units.map(u => [u.unit, u.heldBy ?? GONE]))
      wanted.value = found.wrong.map(w => w.resource).filter(w => !r.value?.leftOut.includes(w))
      inPlace.value = r.value?.inPlace ?? false
      asked.value = found
    } catch (error_) {
      error.value = (error_ as Error).message
    }
  }
  watch([() => `${r.value?.id} ${r.value?.result}`, again], ([now], [before]) => {
    if (before !== undefined && now !== before) {
      again.value = false
    }
    if (asking.value) {
      ask()
    }
  }, { immediate: true })

  async function plan () {
    const units = Object.entries(places.value).map(([unit, heldBy]) => ({ unit, heldBy: heldBy || null }))
    const leftOut = asked.value!.wrong.map(w => w.resource).filter(w => !wanted.value.includes(w))
    await act(() => api.planRecovery(props.order.number, units, leftOut, inPlace.value))
  }

  async function act (call: () => Promise<unknown>) {
    busy.value = true
    error.value = ''
    try {
      await call()
      again.value = false
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      busy.value = false
      emit('changed')
    }
  }
</script>
