<template>
  <v-number-input
    :aria-label="bare ? label : undefined"
    :control-variant="bare ? 'hidden' : 'stacked'"
    density="compact"
    :disabled="disabled || undefined"
    hide-details
    inset
    :label="bare ? undefined : label"
    :max="max"
    :min="min"
    :model-value="value"
    :precision="places"
    :step="step"
    :suffix="unit"
    variant="outlined"
    @update:model-value="set"
  />
</template>

<script setup lang="ts">
  /** A number of the line that is only given on when it is one. ``bare``: in a table, whose head says what it is. */
  const props = withDefaults(defineProps<{ label: string, value: number, min: number, max: number, step?: number, places?: number, unit?: string, disabled?: boolean, bare?: boolean }>(), { step: 1, places: 0, unit: undefined })
  const emit = defineEmits<{ change: [value: number] }>()

  function set (value: number | null) {
    if (value !== null && Number.isFinite(value) && value !== props.value) {
      emit('change', Math.min(props.max, Math.max(props.min, value)))
    }
  }
</script>
