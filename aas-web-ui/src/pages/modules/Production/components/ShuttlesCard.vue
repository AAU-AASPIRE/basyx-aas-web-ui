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
            <v-chip :color="item.out ? 'error' : (item.resting || item.toService ? 'warning' : stateColor(item.state))" size="small" variant="tonal">{{ item.state }}</v-chip>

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

            <v-btn
              v-else-if="item.toService"
              :disabled="!connected || !!sending"
              :loading="sending === `back in service ${item.id}`"
              prepend-icon="mdi-undo"
              size="small"
              title="It stays on the line after all"
              variant="text"
              @click.stop="send(item, 'called back')"
            >Call back</v-btn>

            <v-btn
              v-else-if="table?.service"
              :disabled="!connected || !!sending"
              :loading="sending === `to service ${item.id}`"
              prepend-icon="mdi-wrench-outline"
              size="small"
              title="To the place where a person takes it off the table; with a unit on it, once that is done"
              variant="text"
              @click.stop="ask(item, true)"
            >To service</v-btn>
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
    >{{ answer.command }}: {{ answer.accepted ? done : answer.refused }}</v-alert>

    <v-dialog v-model="asking" max-width="440">
      <v-card :title="`Shuttle ${pending?.id} ${toService ? 'to service' : 'back in service'}`">
        <v-card-text>
          <p v-if="toService" class="text-body-medium mb-3">It goes to the place for service once it carries no unit, and takes no other meanwhile. Take it off the table only when it is shown as At service.</p>

          <p v-else class="text-body-medium mb-3">Only once it is cleared: the isolator, the vial on it, and the shuttle back on the table. It stays still for a few seconds after this, so take your hands away.</p>

          <v-text-field
            v-model="why"
            density="compact"
            hint="Journaled with the order."
            :label="toService ? 'Why (what is to be done)' : 'Why (what was done)'"
            persistent-hint
            variant="outlined"
            @keyup.enter="go"
          />
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="asking = false">Cancel</v-btn>
          <v-btn color="primary" :disabled="!why.trim()" variant="flat" @click="go">{{ toService ? 'To service' : 'Back in service' }}</v-btn>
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
  const toService = ref(false)
  const why = ref('')
  const answer = ref<CommandEntry>()
  const done = ref('')

  function ask (row: ShuttleRow, service = false) {
    pending.value = row
    toService.value = service
    why.value = ''
    asking.value = true
  }

  async function go () {
    const row = pending.value
    if (!row || !why.value.trim()) {
      return
    }
    asking.value = false
    await send(row, why.value.trim(), toService.value)
  }

  async function send (row: ShuttleRow, reason: string, service = false) {
    done.value = service
      ? 'it goes there once it carries no unit'
      : (row.toService ? 'it stays on the line' : 'done; it moves again once your hands are off the table')
    try {
      answer.value = await shuttle(row.id, reason, service)
    } catch (error_) {
      answer.value = { command: `${service ? 'to' : 'back in'} service shuttle ${row.id}`, by: '', why: reason, time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    }
  }
</script>
