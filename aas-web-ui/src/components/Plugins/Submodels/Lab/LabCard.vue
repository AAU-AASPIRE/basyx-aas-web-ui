<template>
  <v-container class="pa-0" fluid>
    <VisualizationHeader :note="note" :title="title"><slot name="chips" /></VisualizationHeader>
    <slot />
  </v-container>
</template>

<script lang="ts" setup>
  // The frame of a lab submodel's view, the same as every other plugin's: a header with what it is, in a sentence, then its cards.
  defineProps<{ title: string, note?: string }>()
</script>
