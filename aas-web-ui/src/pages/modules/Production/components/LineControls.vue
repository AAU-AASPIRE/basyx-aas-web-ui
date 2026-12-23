<template>
  <div>
    <div class="d-flex align-center ga-3 flex-wrap">
      <v-chip :color="connected ? stateColor(view?.state) : 'grey'" prepend-icon="mdi-state-machine" variant="flat">Line: {{ connected ? view?.state ?? 'unknown' : (view ? `not connected (last ${view.state})` : 'not connected') }}</v-chip>

      <v-btn-group border density="comfortable" divided rounded="lg">
        <v-tooltip
          v-for="item in commands"
          :key="item.name"
          location="bottom"
          open-delay="600"
          :text="item.help"
        >
          <template #activator="{ props: tip }">
            <v-btn
              v-bind="tip"
              :color="item.color"
              :disabled="!taken(item.name)"
              :loading="sending === item.name"
              :prepend-icon="item.icon"
              @click="ask({ kind: 'command', name: item.name, title: item.title })"
            >{{ item.title }}</v-btn>
          </template>
        </v-tooltip>
      </v-btn-group>

      <v-tooltip location="bottom" open-delay="600" text="PackML's unit mode, for the line and every module: changed only while the line is Stopped or Aborted. Outside Production the modules are the operators' (BCO, refilling, reconfiguring, a product change) and the line does not start.">
        <template #activator="{ props: tip }">
          <v-btn-toggle
            v-bind="tip"
            border
            density="comfortable"
            :disabled="!taken('mode')"
            mandatory
            :model-value="view?.mode ?? 'Production'"
            rounded="lg"
            @update:model-value="ask({ kind: 'mode', name: $event, title: `${$event} mode` })"
          >
            <v-btn
              v-for="mode in modes"
              :key="mode.name"
              :loading="sending === 'mode' && wanted === mode.name"
              :prepend-icon="mode.icon"
              :value="mode.name"
            >{{ mode.name }}</v-btn>
          </v-btn-toggle>
        </template>
      </v-tooltip>

      <v-btn-toggle
        border
        density="comfortable"
        :disabled="!connected || !['Idle', 'Stopped'].includes(view?.state ?? '')"
        mandatory
        :model-value="view?.orchestrator"
        rounded="lg"
        @update:model-value="ask({ kind: 'orchestrator', name: $event, title: `The ${$event === 'bt' ? 'behaviour tree' : 'agents'} in charge` })"
      >
        <v-btn prepend-icon="mdi-account-network-outline" value="mas">MAS</v-btn>
        <v-btn prepend-icon="mdi-file-tree-outline" value="bt">BT</v-btn>
      </v-btn-toggle>

      <span v-if="!connected" class="text-body-small text-medium-emphasis">{{ error || 'No connection to the line\'s gateway: the commands wait for it.' }}</span>
    </div>

    <div v-if="connected && view" class="d-flex align-center ga-2 mt-2 flex-wrap text-body-small">
      <v-icon :color="behind.length === 0 ? 'success' : 'warning'" :icon="behind.length === 0 ? 'mdi-check-circle-outline' : 'mdi-progress-clock'" size="small" />
      <span class="text-medium-emphasis">Machines: {{ machinesSummary(view.machines ?? [], view.mode) }}<template v-if="behind.length > 0">. Not yet with the line: {{ behind.map(machine => machine.agent).join(', ') }}</template></span>

      <v-chip
        v-for="machine in view.machines ?? []"
        :key="machine.agent"
        :color="machine.connected === false ? 'error' : (machine.waits_for_reset ? 'warning' : stateColor(machine.state ?? undefined))"
        size="x-small"
        variant="tonal"
      >{{ machine.agent }} · {{ machineState(machine) }}<template v-if="machine.mode && machine.mode !== 'Production'"> · {{ machine.mode }}</template></v-chip>
    </div>

    <div v-if="connected && view && reason" class="mt-1 text-body-small" :class="view.state === 'Aborted' ? 'text-error' : 'text-medium-emphasis'">Last command: {{ reason }}</div>

    <v-alert
      v-if="answer"
      class="mt-2"
      closable
      density="compact"
      :type="answer.accepted ? (answer.not_followed ? 'warning' : 'success') : 'error'"
      variant="tonal"
      @click:close="answer = undefined"
    >
      {{ answer.command }}: {{ answer.accepted ? `taken, the line ${answer.state}` : answer.refused }}
      <template v-if="answer.not_followed">. Not followed by {{ answer.not_followed.join('; ') }}</template>
    </v-alert>

    <v-dialog v-model="asking" max-width="440">
      <v-card :title="pending?.title">
        <v-card-text>
          <p class="text-body-medium mb-3">{{ pendingHelp }}</p>

          <v-text-field
            v-model="why"
            autofocus
            density="compact"
            hint="Journaled with the command."
            label="Why"
            persistent-hint
            variant="outlined"
            @keyup.enter="go"
          />
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="asking = false">Cancel</v-btn>
          <v-btn color="primary" :disabled="!why.trim()" variant="flat" @click="go">{{ pending?.title }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
  import type { CommandEntry, UnitMode } from '../gateway'
  import { lastReason, machinesSummary, machineState, notFollowed } from '../gateway'
  import { stateColor } from '../health'
  import { useGateway } from '../useGateway'

  const { view, connected, error, sending, command, orchestrator } = useGateway()
  const behind = computed(() => view.value ? notFollowed(view.value) : [])
  const reason = computed(() => view.value ? lastReason(view.value) : '')

  // PackML on the line's level (plan-web-ui.md 4); the gateway says which it takes now.
  const commands = [
    { name: 'start', title: 'Start', icon: 'mdi-play', color: 'success', help: 'The orchestrator takes orders and admits units (Production only).' },
    { name: 'hold', title: 'Hold', icon: 'mdi-pause', color: undefined, help: 'Units finish the step running and wait.' },
    { name: 'unhold', title: 'Unhold', icon: 'mdi-play-pause', color: undefined, help: 'Units go on.' },
    { name: 'stop', title: 'Stop', icon: 'mdi-stop', color: undefined, help: 'No new units; the ones on the line finish; then every module and the table are stopped.' },
    { name: 'abort', title: 'Abort', icon: 'mdi-alert-octagon-outline', color: 'error', help: 'Every module and the table aborted at once, whatever runs (a stop, a reset, a mode change under way).' },
    { name: 'reset', title: 'Reset', icon: 'mdi-restore', color: undefined, help: 'Every module and the table back to Execute; the line Idle (Production only).' },
  ]
  const modes: { name: UnitMode, icon: string, help: string }[] = [
    { name: 'Production', icon: 'mdi-factory', help: 'The agents run the line: after Reset and Start.' },
    { name: 'Maintenance', icon: 'mdi-wrench-outline', help: 'The modules are stopped and released for maintenance; the line does not start.' },
    { name: 'Manual', icon: 'mdi-hand-back-right-outline', help: 'The modules are stopped and released for an operator to command one by one (BCO, refilling, a product change).' },
  ]

  interface Pending { kind: 'command' | 'mode' | 'orchestrator', name: string, title: string }
  const pending = ref<Pending>()
  const asking = ref(false)
  const why = ref('')
  const wanted = ref('')
  const answer = ref<CommandEntry>()

  const pendingHelp = computed(() => {
    const found = pending.value
    if (!found) {
      return ''
    }
    if (found.kind === 'mode') {
      return modes.find(mode => mode.name === found.name)?.help ?? ''
    }
    if (found.kind === 'orchestrator') {
      return 'Switched only while the line is Idle or Stopped.'
    }
    return commands.find(item => item.name === found.name)?.help ?? ''
  })

  function taken (name: string): boolean {
    // Abort is never kept waiting for a command under way (the gateway takes it at once, in every state).
    return connected.value && (name === 'abort' || !sending.value) && view.value?.commands?.[name] === true
  }

  function ask (what: Pending) {
    if (what.kind === 'mode' && what.name === view.value?.mode) {
      return
    }
    pending.value = what
    why.value = ''
    asking.value = true
  }

  async function go () {
    const what = pending.value
    if (!what || !why.value.trim()) {
      return
    }
    asking.value = false
    wanted.value = what.name
    try {
      answer.value = what.kind === 'mode'
        ? await command('mode', why.value.trim(), what.name as UnitMode)
        : (what.kind === 'orchestrator' ? await orchestrator(what.name as 'mas' | 'bt', why.value.trim()) : await command(what.name, why.value.trim()))
    } catch (error_) {
      answer.value = { command: what.name, by: '', why: why.value, time: Date.now() / 1000, accepted: false, state: view.value?.state ?? '', refused: String(error_) }
    } finally {
      wanted.value = ''
    }
  }
</script>
