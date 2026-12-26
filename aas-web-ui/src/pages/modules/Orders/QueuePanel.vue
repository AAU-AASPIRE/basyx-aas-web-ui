<template>
  <v-card v-if="view && (view.orders.length > 0 || view.running || view.turn)" class="pa-4 mb-4">
    <div class="d-flex align-center ga-3 flex-wrap">
      <v-card-title class="px-0 py-0">Queue</v-card-title>
      <v-chip :color="view.running ? 'success' : 'secondary'" size="small" variant="tonal">{{ view.running ? 'Runs' : 'Stopped' }}</v-chip>
      <span v-if="view.looking" class="text-body-small text-medium-emphasis">Working out what each order needs…</span>
      <v-spacer />

      <v-btn
        v-if="view.running"
        :loading="busy"
        prepend-icon="mdi-pause"
        size="small"
        title="The order that runs goes on; no further one is begun"
        variant="tonal"
        @click="act(line.stopQueue)"
      >Stop after this order</v-btn>

      <v-btn
        v-else
        color="primary"
        :disabled="view.orders.length === 0"
        :loading="busy"
        prepend-icon="mdi-play"
        size="small"
        title="The orders run one after the other, each once the line is ready for it"
        @click="act(line.startQueue)"
      >Start the queue</v-btn>
    </div>

    <v-alert
      v-if="error"
      class="mt-3"
      closable
      density="compact"
      type="warning"
      variant="tonal"
      @click:close="error = ''"
    >{{ error }}</v-alert>

    <v-alert
      v-if="view.waits || view.said"
      class="mt-3"
      density="compact"
      :type="view.waits ? 'warning' : 'info'"
      variant="tonal"
    >{{ sentence(view.waits ?? view.said) }}</v-alert>

    <div v-for="(order, i) in view.orders" :key="order.number" class="mt-4">
      <v-divider class="mb-4" />

      <div class="d-flex align-center ga-2 flex-wrap">
        <strong>{{ i + 1 }}. {{ order.idShort }}</strong>
        <span>{{ order.quantity }} × {{ productName(order.product) }}</span>
        <v-chip v-if="result(order)" :color="result(order)!.color" size="small" variant="tonal">{{ result(order)!.text }}</v-chip>
        <span v-if="configurationOf(order)" class="text-body-small text-medium-emphasis">on {{ configurationOf(order) }}</span>
        <v-spacer />

        <v-btn
          :disabled="busy || i === 0"
          icon="mdi-arrow-up"
          size="small"
          title="Earlier"
          variant="text"
          @click="act(() => line.enqueue(order.number, i))"
        />

        <v-btn
          :disabled="busy || i === view.orders.length - 1"
          icon="mdi-arrow-down"
          size="small"
          title="Later"
          variant="text"
          @click="act(() => line.enqueue(order.number, i + 2))"
        />

        <v-btn
          :disabled="busy"
          icon="mdi-close"
          size="small"
          title="Take it out of the queue"
          variant="text"
          @click="act(() => line.unqueue(order.number))"
        />
      </div>

      <div v-if="order.changeover.steps?.length" class="mt-2">
        <div class="text-body-small text-medium-emphasis">Before it{{ order.changeover.forecast ? ', as the orders before it are expected to leave the line' : '' }}:</div>
        <ul class="steps text-body-medium"><li v-for="step in order.changeover.steps" :key="step">{{ step }}</li></ul>

        <v-btn
          v-if="order.changeover.result === 'Planned'"
          class="mt-2"
          color="primary"
          :loading="busy"
          size="small"
          title="It begins when the order's turn comes; what goes beyond these steps by then is asked about again"
          variant="tonal"
          @click="act(() => line.approveChangeover(order.number, order.changeover.plannedAt!))"
        >Approve this changeover</v-btn>
      </div>

      <v-alert
        v-for="reason in order.changeover.reasons"
        :key="reason"
        class="mt-2"
        density="compact"
        type="error"
        variant="tonal"
      >{{ sentence(reason) }}</v-alert>

      <v-table v-if="order.start && order.end && loaded(order).length > 0" class="mt-2" density="compact">
        <thead><tr><th>Module</th><th>Place</th><th class="text-end">Holds before</th><th class="text-end">Needs</th><th class="text-end">Holds after</th></tr></thead>

        <tbody>
          <tr v-for="row in loaded(order)" :key="row.module">
            <td>{{ shortName(row.module) }}</td>
            <td>{{ placeText(row.place) }}</td>
            <td class="text-end">{{ amountText(row.before, row.unit) }}</td>
            <td class="text-end">{{ amountText(row.needs, row.unit) }}</td>
            <td class="text-end">{{ amountText(row.after, row.unit) }}</td>
          </tr>
        </tbody>
      </v-table>
    </div>
  </v-card>
</template>

<script setup lang="ts">
  import type { Configuration, Queue, QueuedOrder } from '@/composables/OrderManager'
  import * as line from '@/composables/OrderManager'
  import { amountText, placeText, RESULTS, shortName } from '@/composables/OrderManager'

  const props = defineProps<{ view?: Queue, configurations: Configuration[], productName: (id: string) => string }>()
  const emit = defineEmits<{ changed: [] }>()

  const busy = ref(false)
  const error = ref('')

  async function act (action: () => Promise<unknown>) {
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (error_) {
      error.value = (error_ as Error).message
    }
    emit('changed')
    busy.value = false
  }

  const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? '' : '.')
  const result = (order: QueuedOrder) => order.changeover.result && RESULTS[order.changeover.result]
  function configurationOf (order: QueuedOrder): string {
    const id = order.changeover.configuration ?? order.configuration
    return id ? props.configurations.find(item => item.id === id)?.name ?? shortName(id) : ''
  }
  /** What each module that uses a material up holds before the changeover and after the order, and what the order needs in it. */
  function loaded (order: QueuedOrder) {
    return (order.changeover.holds ?? []).map(hold => ({
      module: hold.module, unit: hold.unit, needs: hold.amount, place: order.layout?.[hold.module],
      before: order.start?.holds[hold.module]?.amount, after: order.end?.holds[hold.module]?.amount,
    }))
  }
</script>

<style scoped>
.steps { padding-left: 20px; }
</style>
