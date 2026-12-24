<template>
  <dl class="lab-rules">
    <template v-for="rule in rules" :key="rule.label">
      <dt class="text-medium-emphasis">{{ rule.label }}</dt>

      <dd>
        <div v-for="line in rule.lines" :key="line" class="lab-rules__line">{{ line }}</div>
      </dd>
    </template>
  </dl>
</template>

<script lang="ts" setup>
  import type { Rule } from './terms'

  // Conditions, effects and formulas, each a line of text, under what they are for.
  defineProps<{ rules: Rule[] }>()
</script>

<style scoped>
  .lab-rules {
    display: grid;
    grid-template-columns: minmax(120px, 160px) 1fr;
    gap: 8px 20px;
    font-size: 0.875rem;
  }

  .lab-rules dd {
    margin: 0;
    min-width: 0;
  }

  .lab-rules__line {
    padding: 2px 8px;
    margin-bottom: 4px;
    border-radius: 4px;
    background: rgba(var(--v-theme-on-surface), 0.06);
    font-family: monospace;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }

  @media (max-width: 600px) {
    .lab-rules {
      grid-template-columns: 1fr;
    }
  }
</style>
