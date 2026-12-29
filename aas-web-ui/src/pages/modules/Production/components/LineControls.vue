<template>
  <div>
    <div class="d-flex align-center ga-3 flex-wrap">
      <v-chip :color="connected ? stateColor(view?.state) : 'grey'" prepend-icon="mdi-state-machine" variant="tonal">Line: {{ connected ? view?.state ?? 'unknown' : (view ? `not connected (last ${view.state})` : 'not connected') }}</v-chip>

      <v-btn-group border density="comfortable" divided rounded="lg">
        <v-tooltip
          v-for="item in commands"
          :key="item.name"
          location="bottom"
          open-delay="600"
          :text="help[item.name]"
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

      <v-tooltip v-if="!tree" location="bottom" open-delay="600" text="PackML's unit mode, for the line and every module: changed only while the line is Stopped or Aborted. Outside Production the modules are the operators' (BCO, refilling, reconfiguring, a product change) and the line does not start.">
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

      <v-text-field
        v-if="view?.login"
        v-model="ownKey"
        autocomplete="off"
        density="compact"
        :hint="ownKey.trim() ? 'Your orders are journaled in the name of this key.' : 'Orders need your key. Abort does not.'"
        label="Your key"
        max-width="300"
        persistent-hint
        type="password"
        variant="outlined"
      />
    </div>

    <div v-if="connected && tree" class="mt-2 text-body-small" :class="view?.controller?.why ? 'text-error' : 'text-medium-emphasis'">
      <template v-if="view?.controller?.why">{{ view.controller.why }}</template>

      <template v-else>
        {{ running ? orderLabel(running) : 'No order runs' }}<template v-if="batch">, {{ batch }}</template>.
        <template v-if="view?.orders_why">{{ view.orders_why }}. </template>
        <template v-else-if="!running">{{ checked.length > 0 ? `Ready to start: ${checked.map(orderLabel).join('; ')}.` : 'None is checked: place one first.' }}</template>
        <router-link class="ml-1" :to="`${BASE}/orders`">Orders</router-link>
        <div v-if="start" :class="view?.not_started ? 'text-error' : undefined">{{ start }}</div>
      </template>
    </div>

    <div v-if="connected && view" class="d-flex align-center ga-2 mt-2 flex-wrap text-body-small">
      <v-icon :color="behind.length === 0 ? 'success' : 'warning'" :icon="behind.length === 0 ? 'mdi-check-circle-outline' : 'mdi-progress-clock'" size="small" />
      <span class="text-medium-emphasis">Machines: {{ machinesSummary(view.machines ?? [], view.mode) }}<template v-if="behind.length > 0">. {{ tree ? 'Not ready' : 'Not yet with the line' }}: {{ machineChips(behind).map(chip => chip.name).join(', ') }}</template></span>

      <v-chip
        v-for="{ key, name, machine } in machineChips(view.machines ?? [])"
        :key="key"
        :color="machine.connected === false ? 'error' : (machine.waits_for_reset ? 'warning' : stateColor(machine.state ?? undefined))"
        size="x-small"
        :title="machine.why"
        variant="tonal"
      >{{ name }} · {{ machineState(machine) }}<template v-if="machine.mode && machine.mode !== 'Production'"> · {{ machine.mode }}</template></v-chip>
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

          <v-select
            v-if="choosing"
            v-model="order"
            class="mb-3"
            density="compact"
            hide-details
            :item-title="orderLabel"
            item-value="number"
            :items="checked"
            label="Order"
            variant="outlined"
          />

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
          <v-btn color="primary" :disabled="!why.trim() || (choosing && !order)" variant="flat" @click="go">{{ pending?.title }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
  import type { CommandEntry, UnitMode } from '../gateway'
  import { batchLabel, HELP, lastReason, machineChips, machinesSummary, machineState, notFollowed, notReady, orderLabel, startLabel } from '../gateway'
  import { stateColor } from '../health'
  import { BASE } from '../sections'
  import { useGateway } from '../useGateway'

  const { view, connected, error, sending, command, orchestrator, key: ownKey } = useGateway()
  /** The behaviour tree is in charge: the gateway passes the commands to bt-controller and the order manager. */
  const tree = computed(() => view.value?.orchestrator === 'bt')
  const help = computed(() => HELP[view.value?.orchestrator ?? 'mas'])
  const behind = computed(() => view.value ? (tree.value ? notReady(view.value.machines ?? []) : notFollowed(view.value)) : [])
  const checked = computed(() => (view.value?.orders ?? []).filter(item => item.state === 'Checked'))
  const running = computed(() => view.value?.orders?.find(item => item.state !== 'Checked'))
  const batch = computed(() => running.value || view.value?.controller?.batch?.running ? batchLabel(view.value?.controller) : '')
  const start = computed(() => startLabel(view.value))
  const reason = computed(() => view.value ? lastReason(view.value) : '')

  // PackML on the line's level (plan-web-ui.md 4); the gateway says which it takes now.
  const commands = [
    { name: 'start', title: 'Start', icon: 'mdi-play', color: 'success' },
    { name: 'hold', title: 'Hold', icon: 'mdi-pause', color: undefined },
    { name: 'unhold', title: 'Unhold', icon: 'mdi-play-pause', color: undefined },
    { name: 'stop', title: 'Stop', icon: 'mdi-stop', color: undefined },
    { name: 'abort', title: 'Abort', icon: 'mdi-alert-octagon-outline', color: 'error' },
    { name: 'reset', title: 'Reset', icon: 'mdi-restore', color: undefined },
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
  /** The order a start under the behaviour tree releases. */
  const order = ref<number>()
  const choosing = computed(() => tree.value && pending.value?.name === 'start')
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
    return help.value[found.name] ?? ''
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
    order.value = checked.value[0]?.number
    asking.value = true
  }

  async function go () {
    const what = pending.value
    if (!what || !why.value.trim()) {
      return
    }
    asking.value = false
    wanted.value = what.name
    answer.value = what.kind === 'mode'
      ? await command('mode', why.value.trim(), what.name as UnitMode)
      : (what.kind === 'orchestrator' ? await orchestrator(what.name as 'mas' | 'bt', why.value.trim()) : await command(what.name, why.value.trim(), undefined, choosing.value ? order.value : undefined))
    wanted.value = ''
  }
</script>
