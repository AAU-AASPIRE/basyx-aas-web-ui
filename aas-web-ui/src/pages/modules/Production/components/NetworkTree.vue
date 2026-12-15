<template>
  <div aria-label="The lab's network" class="network" role="tree">
    <template v-for="(node, i) in trunk" :key="node.device.id">
      <div v-if="i > 0" class="stem" />
      <NetworkNode :node="node" role="treeitem" :selected="selected === node.device.id" @select="$emit('select', node.device.id)" />
    </template>

    <div class="spine" role="group">
      <div v-for="node in branches" :key="node.device.id" class="branch">
        <div class="port">{{ node.device.port ?? '' }}</div>

        <NetworkNode
          class="grow"
          :node="node"
          role="treeitem"
          row
          :selected="selected === node.device.id"
          @select="$emit('select', node.device.id)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import type { Node } from '../network'
  import NetworkNode from './NetworkNode.vue'

  /** ``trunk``: the router and the switch, one under the other; ``branches``: what is plugged into the
   * switch, one row each off a spine, with its switch port. */
  defineProps<{ trunk: Node[], branches: Node[], selected?: string }>()
  defineEmits<{ select: [id: string] }>()
</script>

<style scoped>
.network { --line: rgba(var(--v-theme-on-surface), .3); display: flex; flex-direction: column; align-items: flex-start; }
.stem { width: 2px; height: 18px; margin-left: 24px; background: var(--line); }
.spine { margin-left: 24px; padding-top: 10px; border-left: 2px solid var(--line); width: calc(100% - 24px); display: flex; flex-direction: column; gap: 6px; }
.spine > .branch:last-child { position: relative; }
.spine > .branch:last-child::after { content: ''; position: absolute; left: -2px; top: 50%; bottom: -8px; width: 2px; background: rgb(var(--v-theme-surface)); }
.branch { display: flex; align-items: center; position: relative; }
.branch::before { content: ''; width: 18px; height: 2px; background: var(--line); flex: none; }
.port { width: 64px; flex: none; padding: 0 8px; font-size: 12px; color: rgba(var(--v-theme-on-surface), .6); text-align: right; }
.grow { flex: 1; min-width: 0; }
</style>
