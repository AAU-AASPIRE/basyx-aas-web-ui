<template>
  <div class="d-flex align-center ga-3 flex-wrap">
    <v-chip :color="stateColor(state)" prepend-icon="mdi-state-machine" variant="flat">Line: {{ state ?? 'unknown' }}</v-chip>

    <v-btn-group border density="comfortable" divided rounded="lg">
      <v-tooltip
        v-for="command in commands"
        :key="command.name"
        location="bottom"
        open-delay="600"
        :text="command.help"
      >
        <template #activator="{ props: tip }">
          <v-btn
            v-bind="tip"
            :color="command.color"
            :disabled="!connected || !command.allowed.includes(state ?? '')"
            :prepend-icon="command.icon"
            @click="$emit('command', command.name)"
          >{{ command.title }}</v-btn>
        </template>
      </v-tooltip>
    </v-btn-group>

    <v-btn-toggle
      border
      density="comfortable"
      :disabled="!connected || !['Idle', 'Stopped', 'Aborted'].includes(state ?? '')"
      mandatory
      :model-value="orchestrator"
      rounded="lg"
      @update:model-value="$emit('orchestrator', $event)"
    >
      <v-btn prepend-icon="mdi-account-network-outline" value="mas">MAS</v-btn>
      <v-btn prepend-icon="mdi-file-tree-outline" value="bt">BT</v-btn>
    </v-btn-toggle>

    <span v-if="!connected" class="text-body-small text-medium-emphasis">No connection to the line's gateway: the commands wait for it.</span>
  </div>
</template>

<script setup lang="ts">
  import { stateColor } from '../health'

  defineProps<{ state?: string, orchestrator?: 'mas' | 'bt', connected: boolean }>()

  defineEmits<{ command: [name: string], orchestrator: [name: 'mas' | 'bt'] }>()

  // PackML on the line's level (plan-web-ui.md 4): each command and the states it is given in.
  const commands = [
    { name: 'start', title: 'Start', icon: 'mdi-play', color: 'success', allowed: ['Idle'], help: 'The orchestrator takes orders and admits units.' },
    { name: 'hold', title: 'Hold', icon: 'mdi-pause', color: undefined, allowed: ['Execute'], help: 'Units finish the step running and wait.' },
    { name: 'unhold', title: 'Unhold', icon: 'mdi-play-pause', color: undefined, allowed: ['Held'], help: 'Units go on.' },
    { name: 'stop', title: 'Stop', icon: 'mdi-stop', color: undefined, allowed: ['Execute', 'Held'], help: 'No new units; the ones on the line finish.' },
    { name: 'abort', title: 'Abort', icon: 'mdi-alert-octagon-outline', color: 'error', allowed: ['Execute', 'Held', 'Stopped', 'Idle'], help: 'Every skill aborted and the shuttles stopped at once.' },
    { name: 'reset', title: 'Reset', icon: 'mdi-restore', color: undefined, allowed: ['Stopped', 'Aborted'], help: 'Back to Idle.' },
  ]
</script>
