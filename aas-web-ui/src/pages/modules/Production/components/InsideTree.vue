<template>
  <div class="node">
    <div class="node__box" :class="[`node__box--${node.kind}`, node.state && `node__box--${node.state}`, { 'node__box--idle-here': node.idle }]" :title="title">
      <v-icon
        v-if="mark"
        class="node__mark"
        :color="mark.color"
        :icon="mark.icon"
        size="16"
      />

      <b>{{ sign }}{{ node.name }}</b>
      <span v-if="!node.idle && hint">{{ hint }}</span>
    </div>

    <div v-if="node.children.length > 0" class="node__below">
      <div v-for="child in node.children" :key="child.key" class="node__child"><InsideTree :node="child" /></div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import type { InsideNode } from '../tree'
  import { HINTS } from '../tree'

  /** A node inside a step with what is below it, drawn from the top down. */
  const props = defineProps<{ node: InsideNode }>()

  const SIGNS: Record<string, string> = { Sequence: '→ ', ReactiveSequence: '→ ', Fallback: '? ', Parallel: '⇉ ' }
  const MARKS: Record<string, { icon: string, color: string }> = {
    running: { icon: 'mdi-play-circle', color: 'info' },
    succeeded: { icon: 'mdi-check-circle', color: 'success' },
    failed: { icon: 'mdi-close-circle', color: 'error' },
  }

  const hint = computed(() => HINTS[props.node.name] ?? (props.node.type === props.node.name ? '' : props.node.type))
  const sign = computed(() => SIGNS[props.node.type] ?? '')
  const mark = computed(() => props.node.idle && props.node.state !== 'running' ? undefined : MARKS[props.node.state ?? ''])
  const title = computed(() => [props.node.name, `${props.node.type}, ${props.node.kind}`, props.node.idle ? 'nothing to do in this step' : props.node.state && `now: ${props.node.state}`].filter(Boolean).join('\n'))
</script>

<style scoped>
.node { --line: rgba(var(--v-theme-on-surface), 0.35); display: flex; flex-direction: column; align-items: center; }
.node__box {
  --kind: 33, 96, 170;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: max-content;
  max-width: 132px;
  padding: 4px 9px;
  border: 1.5px solid rgb(var(--kind));
  border-radius: 6px;
  background: rgba(var(--kind), 0.1);
  font-size: 0.6875rem;
  line-height: 1.3;
  text-align: center;
}
.node__box b { font-size: 0.75rem; font-weight: 600; }
.node__box span { opacity: 0.75; }
.node__box--decorator { --kind: 113, 65, 160; border-radius: 14px; }
.node__box--condition { --kind: 178, 120, 10; border-radius: 16px; }
.node__box--action { --kind: 40, 130, 80; }
.node__box--running { box-shadow: 0 0 0 2px rgb(var(--v-theme-info)); }
.node__box--idle-here { border-style: dashed; background: none; opacity: 0.5; }
.node__mark { position: absolute; top: -8px; right: -8px; border-radius: 50%; background: rgb(var(--v-theme-surface)); }
.node__below { position: relative; display: flex; align-items: flex-start; padding-top: 12px; }
.node__below::before { content: ''; position: absolute; top: 0; left: 50%; height: 12px; border-left: 1.5px solid var(--line); }
.node__child { position: relative; padding: 12px 4px 0; }
.node__child::before { content: ''; position: absolute; top: 0; left: 50%; height: 12px; border-left: 1.5px solid var(--line); }
.node__child::after { content: ''; position: absolute; top: 0; left: 0; right: 0; border-top: 1.5px solid var(--line); }
.node__child:first-child::after { left: 50%; }
.node__child:last-child::after { right: 50%; }
.node__child:only-child::after { display: none; }
</style>
