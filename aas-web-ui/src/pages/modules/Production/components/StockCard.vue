<template>
  <v-card
    border
    flat
    rounded="lg"
    subtitle="What the modules use up or fill: refilled or emptied by an operator or a robot"
    title="Stock"
  >
    <v-list density="compact">
      <v-list-item v-for="row in rows" :key="`${row.agent}/${row.stock.name}`">
        <v-list-item-title class="d-flex align-center ga-2">
          <span>{{ row.agent }} · {{ row.stock.name }}</span>

          <v-chip
            v-if="row.stock.calling"
            :color="row.stock.empty ? 'error' : 'warning'"
            :prepend-icon="row.stock.collect ? 'mdi-tray-arrow-up' : 'mdi-tray-arrow-down'"
            size="x-small"
            :title="stockCall(row)"
            variant="flat"
          >{{ row.stock.collect ? 'Take away' : 'Replenish' }}</v-chip>
        </v-list-item-title>

        <v-list-item-subtitle>
          {{ stockLabel(row.stock) }}<template v-if="row.stock.nest_name"> · {{ row.stock.nest_name }}, next slot {{ row.stock.slot }}</template>
          <template v-if="row.stock.capacity > 0"> · the call at {{ row.stock.low }}</template>
        </v-list-item-subtitle>

        <v-progress-linear
          v-if="row.stock.capacity > 0"
          class="mt-1"
          :color="row.stock.empty ? 'error' : (row.stock.calling ? 'warning' : 'primary')"
          height="6"
          :model-value="100 * row.stock.left / row.stock.capacity"
          rounded
        />

        <template #append>
          <v-btn
            :disabled="!connected || !!sending || row.stock.capacity === 0"
            :loading="sending === `refill ${row.agent}`"
            size="small"
            variant="text"
            @click="ask(row, 'refill')"
          >{{ row.stock.collect ? 'Emptied' : 'Refilled' }}</v-btn>

          <v-btn
            :disabled="!connected || !!sending"
            icon="mdi-tune-variant"
            size="small"
            title="Capacity, call, nest, or off"
            variant="text"
            @click="ask(row, 'stock')"
          />
        </template>
      </v-list-item>
    </v-list>

    <v-card-text v-if="rows.length === 0">No module counts a stock: the agents count one given with --stock.</v-card-text>

    <v-alert
      v-if="answer"
      class="ma-2"
      closable
      density="compact"
      :type="answer.accepted ? 'success' : 'error'"
      variant="tonal"
      @click:close="answer = undefined"
    >{{ answer.command }}: {{ answer.accepted ? 'done' : answer.refused }}</v-alert>

    <v-dialog v-model="asking" max-width="440">
      <v-card :title="title">
        <v-card-text>
          <template v-if="action === 'refill'">
            <p class="text-body-medium mb-3">{{ pending?.stock.collect
              ? 'How many are left in it once emptied (0: all taken away).'
              : 'How many are in it now (full by default).' }}</p>

            <v-text-field
              v-model.number="count"
              density="compact"
              label="Count"
              :max="pending?.stock.capacity"
              min="0"
              type="number"
              variant="outlined"
            />
          </template>

          <template v-else>
            <p class="text-body-medium mb-3">A capacity of 0 turns the stock off: it never runs out (a showcase that keeps running).</p>

            <v-text-field
              v-model.number="capacity"
              density="compact"
              label="Capacity"
              min="0"
              type="number"
              variant="outlined"
            />

            <v-text-field
              v-model.number="low"
              density="compact"
              label="The call when left (or free) falls to"
              min="0"
              type="number"
              variant="outlined"
            />

            <v-select
              v-if="pending?.stock.nest"
              v-model="nest"
              density="compact"
              item-title="title"
              item-value="value"
              :items="nests"
              label="Nest (its slots the capacity)"
              variant="outlined"
            />
          </template>

          <v-text-field
            v-model="why"
            density="compact"
            hint="Journaled with the order."
            label="Why"
            persistent-hint
            variant="outlined"
            @keyup.enter="go"
          />
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="asking = false">Cancel</v-btn>
          <v-btn color="primary" :disabled="!why.trim()" variant="flat" @click="go">{{ title }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script setup lang="ts">
  import type { CommandEntry, StockRow } from '../gateway'
  import { NESTS, stockCall, stockLabel, stockRows } from '../gateway'
  import { useGateway } from '../useGateway'

  const { view, connected, sending, stock } = useGateway()

  const rows = computed(() => stockRows(view.value?.machines ?? []))
  const nests = Object.entries(NESTS).map(([value, title]) => ({ value, title }))

  const pending = ref<StockRow>()
  const action = ref<'refill' | 'stock'>('refill')
  const asking = ref(false)
  const why = ref('')
  const count = ref(0)
  const capacity = ref(0)
  const low = ref(0)
  const nest = ref('')
  const answer = ref<CommandEntry>()

  const title = computed(() => {
    const row = pending.value
    if (!row) {
      return ''
    }
    return action.value === 'refill' ? `${row.stock.collect ? 'Emptied' : 'Refilled'}: ${row.agent} · ${row.stock.name}` : `${row.agent} · ${row.stock.name}`
  })

  function ask (row: StockRow, what: 'refill' | 'stock') {
    pending.value = row
    action.value = what
    count.value = row.stock.collect ? 0 : row.stock.capacity
    capacity.value = row.stock.capacity
    low.value = row.stock.low
    nest.value = row.stock.nest ?? ''
    why.value = ''
    asking.value = true
  }

  async function go () {
    const row = pending.value
    if (!row || !why.value.trim()) {
      return
    }
    asking.value = false
    // Another nest brings its own slots as the capacity, unless the capacity was changed as well.
    const otherNest = Boolean(row.stock.nest) && nest.value !== row.stock.nest
    const args: Record<string, unknown> = action.value === 'refill'
      ? { stock: row.stock.name, count: count.value }
      : { stock: row.stock.name, low: low.value, ...(otherNest ? { nest: nest.value } : {}),
          ...(!otherNest || capacity.value !== row.stock.capacity ? { capacity: capacity.value } : {}) }
    try {
      answer.value = await stock(row.agent, action.value, why.value.trim(), args)
    } catch (error_) {
      answer.value = { command: `${action.value} ${row.agent}`, by: '', why: why.value, time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    }
  }
</script>
