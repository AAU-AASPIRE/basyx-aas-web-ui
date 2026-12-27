<template>
  <div v-if="rows.length > 0">
    <v-card-text class="pb-1">
      <v-text-field
        v-model="by"
        autocomplete="off"
        density="compact"
        hint="Your name goes into the journal and the batch record with everything you order from here."
        label="You are"
        persistent-hint
        variant="outlined"
      />
    </v-card-text>

    <v-list density="compact">
      <v-list-item v-for="{ machine, order } in rows" :key="machine.agent" :subtitle="machineState(machine)" :title="machine.agent">
        <template #append>
          <v-btn
            :color="order === 'take out' ? undefined : 'primary'"
            :disabled="!connected || !!sending"
            :loading="sending === `${order} ${machine.agent}`"
            size="small"
            :title="SAYS[order].title"
            :variant="order === 'take out' ? 'text' : 'tonal'"
            @click="ask(machine.agent, order)"
          >{{ SAYS[order].button }}</v-btn>
        </template>
      </v-list-item>
    </v-list>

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
      <v-card v-if="pending" :title="`${SAYS[pending.order].button}: ${pending.agent}`">
        <v-card-text>
          <p class="text-body-medium mb-3">{{ SAYS[pending.order].before }}</p>

          <v-text-field
            v-model="why"
            density="compact"
            hint="Journaled with the order."
            label="Why (what was done)"
            persistent-hint
            variant="outlined"
            @keyup.enter="go"
          />
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="asking = false">Cancel</v-btn>
          <v-btn color="primary" :disabled="!why.trim()" variant="flat" @click="go">{{ SAYS[pending.order].button }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
  import type { CommandEntry } from '../gateway'
  import { machineState, moduleOrder } from '../gateway'
  import { useGateway } from '../useGateway'

  type Order = NonNullable<ReturnType<typeof moduleOrder>>
  /** A person's part when a module comes, goes or had a fault: they let it in, the line does not decide that. */
  const SAYS: Record<Order, { button: string, title: string, before: string }> = {
    'recover': {
      button: 'Let it in',
      title: 'Reset it and let it take part in the line',
      before: 'The module resets and homes its axis now. Somebody has to stand at it, with nothing and no hand under its tool.',
    },
    'put back': {
      button: 'Give back',
      title: 'It takes part in the line again',
      before: 'It takes vials again as soon as it is ready. Hands off it first.',
    },
    'take out': {
      button: 'Take out',
      title: 'It takes no more vials until it is given back',
      before: 'It gets no more vials until you give it back. The step it is in ends first. This does not switch it off.',
    },
  }

  const { view, connected, sending, module, by } = useGateway()
  const rows = computed(() => view.value?.orchestrator === 'bt'
    ? []
    : (view.value?.machines ?? []).flatMap(machine => {
      const order = moduleOrder(machine)
      return order ? [{ machine, order }] : []
    }))

  const pending = ref<{ agent: string, order: Order }>()
  const asking = ref(false)
  const why = ref('')
  const answer = ref<CommandEntry>()

  function ask (agent: string, order: Order) {
    pending.value = { agent, order }
    why.value = ''
    asking.value = true
  }

  async function go () {
    const row = pending.value
    if (!row || !why.value.trim()) {
      return
    }
    asking.value = false
    try {
      answer.value = await module(row.agent, row.order, why.value.trim())
    } catch (error_) {
      answer.value = { command: `${row.order} ${row.agent}`, by: by.value, why: why.value, time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    }
  }
</script>
