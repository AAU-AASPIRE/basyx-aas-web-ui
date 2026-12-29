<template>
  <v-card
    :aria-label="`${node.device.name}: ${node.status}`"
    border
    class="node"
    :class="{ selected, row }"
    flat
    rounded="lg"
    :style="{ [row ? 'borderLeftColor' : 'borderTopColor']: `rgb(var(--v-theme-${node.color}))` }"
    @click="$emit('select')"
  >
    <div v-if="row" class="d-flex align-center ga-3 px-3 py-1 flex-wrap">
      <v-icon :icon="ICONS[node.device.kind]" size="small" />
      <span class="name">{{ node.device.name }}</span>
      <span class="status"><v-chip :color="node.color" size="x-small" variant="tonal">{{ node.status }}</v-chip></span>
      <span class="facts text-medium-emphasis">{{ [...(node.device.kind === 'module' && node.device.ip ? [node.device.ip] : []), ...node.facts].join(' · ') }}</span>
    </div>

    <template v-else>
      <div class="d-flex align-center ga-2 px-3 pt-2">
        <v-icon :icon="ICONS[node.device.kind]" size="small" />
        <span class="name">{{ node.device.name }}</span>
        <v-spacer />
        <v-chip :color="node.color" size="x-small" variant="tonal">{{ node.status }}</v-chip>
      </div>

      <div class="px-3 pb-2 pt-1 facts">{{ node.facts.join(' · ') }}</div>
    </template>
  </v-card>
</template>

<script setup lang="ts">
  import type { Node } from '../network'
  import { ICONS } from '../network'

  /** One device of the network; ``row`` draws it on one line, as a branch of the switch. */
  defineProps<{ node: Node, selected?: boolean, row?: boolean }>()
  defineEmits<{ select: [] }>()
</script>

<style scoped>
.node { width: 300px; border-top-width: 4px !important; cursor: pointer; }
.node.row { width: auto; border-top-width: thin !important; border-left-width: 4px !important; }
.node.selected { outline: 2px solid rgb(var(--v-theme-primary)); }
.name { font-weight: 600; font-size: 14px; min-width: 150px; }
.status { width: 84px; flex: none; }
.facts { font-size: 12px; line-height: 1.5; }
</style>
