<template>
  <span
    :aria-label="title"
    class="vial-dot"
    :class="[`vial-dot--${look}`]"
    role="img"
    :title="title"
  >{{ number ?? '+' }}</span>
</template>

<script setup lang="ts">
  /** A vial by its number: in its step, on its way, waiting, or failed. */
  withDefaults(defineProps<{ number?: number, look?: 'step' | 'way' | 'waits' | 'failed' | 'plain', title?: string }>(), { number: undefined, look: 'plain', title: '' })
</script>

<style scoped>
.vial-dot {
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
.vial-dot--step { background: rgb(var(--v-theme-success)); color: rgb(var(--v-theme-on-success)); }
.vial-dot--way { border-color: rgb(var(--v-theme-info)); color: rgb(var(--v-theme-info)); }
.vial-dot--waits { background: rgb(var(--v-theme-warning)); color: rgb(var(--v-theme-on-warning)); }
.vial-dot--failed { background: rgb(var(--v-theme-error)); color: rgb(var(--v-theme-on-error)); }
.vial-dot--plain { border-color: rgba(var(--v-border-color), 0.4); }
</style>
