<template>
  <v-card
    border
    flat
    rounded="lg"
    :subtitle="table ? `${table.shuttles ?? rows.length} shuttles on the table's agent${outCount ? `, ${outCount} out of service` : ''}` : undefined"
    title="Shuttles"
  >
    <v-list density="compact">
      <v-list-item
        v-for="item in rows"
        :key="item.id"
        :active="selected === item.name"
        :subtitle="item.where"
        :title="`${item.id} · ${item.name}`"
        @click="emit('select', item.name)"
      >
        <template #append>
          <div class="d-flex align-center ga-2">
            <v-chip :color="item.out ? 'error' : (item.resting ? 'warning' : stateColor(item.state))" size="small" variant="tonal">{{ item.state }}</v-chip>

            <v-btn
              v-if="item.out"
              color="primary"
              :disabled="!connected || !!sending"
              :loading="sending === `back in service ${item.id}`"
              prepend-icon="mdi-restore"
              size="small"
              title="A person has cleared it (the isolator, the vial on it) and put it back on the table"
              variant="tonal"
              @click.stop="ask(item)"
            >Back in service</v-btn>
          </div>
        </template>
      </v-list-item>
    </v-list>

    <v-card-text v-if="rows.length === 0">No shuttle data: the planar controller publishes it with MQTT_URL set.</v-card-text>

    <v-alert
      v-if="answer"
      class="ma-2"
      closable
      density="compact"
      :type="answer.accepted ? 'success' : 'error'"
      variant="tonal"
      @click:close="answer = undefined"
    >{{ answer.command }}: {{ answer.accepted ? 'done; it moves again once your hands are off the table' : answer.refused }}</v-alert>

    <v-dialog v-model="asking" max-width="440">
      <v-card :title="`Shuttle ${pending?.id} back in service`">
        <v-card-text>
          <p class="text-body-medium mb-3">Only once it is cleared: the isolator, the vial on it, and the shuttle back on the table. It stays still for a few seconds after this, so take your hands away.</p>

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
          <v-btn color="primary" :disabled="!why.trim()" variant="flat" @click="go">Back in service</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script setup lang="ts">
  import type { CommandEntry, ShuttleRow } from '../gateway'
  import type { TableMessage } from '../live'
  import { shuttleRows, tableMachine } from '../gateway'
  import { stateColor } from '../health'
  import { useGateway } from '../useGateway'

  const props = defineProps<{ shuttles: TableMessage['shuttles'], selected?: string }>()
  const emit = defineEmits<{ select: [name: string] }>()

  const { view, connected, sending, shuttle } = useGateway()

  const table = computed(() => tableMachine(view.value?.machines ?? []))
  const rows = computed(() => shuttleRows(props.shuttles, table.value))
  const outCount = computed(() => rows.value.filter(row => row.out).length)

  const pending = ref<ShuttleRow>()
  const asking = ref(false)
  const why = ref('')
  const answer = ref<CommandEntry>()

  function ask (row: ShuttleRow) {
    pending.value = row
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
      answer.value = await shuttle(row.id, why.value.trim())
    } catch (error_) {
      answer.value = { command: `back in service shuttle ${row.id}`, by: '', why: why.value, time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    }
  }
</script>
