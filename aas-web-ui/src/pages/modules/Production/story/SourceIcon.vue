<template>
  <v-icon
    v-if="source"
    :aria-label="`From ${sources[source].label}`"
    class="text-medium-emphasis"
    :icon="sources[source].icon"
    size="small"
    :title="`From ${sources[source].label}`"
  />
</template>

<script setup lang="ts">
  import type { Source } from './story'
  import { sources } from './story'

  defineProps<{ source?: Source }>()
</script>
