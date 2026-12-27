<template>
  <span
    :aria-label="title"
    class="unit-dot"
    :class="[`unit-dot--${look}`]"
    role="img"
    :title="title"
  >{{ number ?? '+' }}</span>
</template>

<script setup lang="ts">
  /** A unit of the batch by its number: in its step, on its way, waiting, or failed. */
  withDefaults(defineProps<{ number?: number, look?: 'step' | 'way' | 'waits' | 'failed' | 'plain', title?: string }>(), { number: undefined, look: 'plain', title: '' })
</script>

<style scoped>
.unit-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  min-width: 26px;
  height: 26px;
  padding: 0 4px;
  border-radius: 13px;
  border: 2px solid transparent;
  font-size: 0.8rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.unit-dot--step { background: rgb(var(--v-theme-success)); color: rgb(var(--v-theme-on-success)); }
.unit-dot--way { border-color: rgb(var(--v-theme-info)); color: rgb(var(--v-theme-info)); }
.unit-dot--waits { background: rgb(var(--v-theme-warning)); color: rgb(var(--v-theme-on-warning)); }
.unit-dot--failed { background: rgb(var(--v-theme-error)); color: rgb(var(--v-theme-on-error)); }
.unit-dot--plain { border-color: rgba(var(--v-border-color), 0.4); }
</style>
