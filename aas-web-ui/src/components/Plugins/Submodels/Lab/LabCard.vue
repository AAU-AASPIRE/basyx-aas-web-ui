<template>
  <v-container class="pa-0" fluid>
    <v-card class="mb-4" variant="outlined">
      <v-card-title class="d-flex align-center flex-wrap ga-2 text-subtitle-1">
        <span>{{ title }}</span>
        <v-spacer />
        <slot name="chips" />
      </v-card-title>

      <v-card-subtitle v-if="note" class="text-wrap mb-3">{{ note }}</v-card-subtitle>
      <slot />
    </v-card>
  </v-container>
</template>

<script lang="ts" setup>
  // The frame of a lab submodel's view: what it is, in a sentence, and its content.
  defineProps<{ title: string, note?: string }>()
</script>
