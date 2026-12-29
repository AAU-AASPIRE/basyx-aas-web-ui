<template>
  <v-card class="mb-4">
    <v-card-title class="text-body-large">{{ title }}</v-card-title>
    <v-card-subtitle v-if="note" class="text-body-small text-wrap">{{ note }}</v-card-subtitle>
    <v-card-text><slot /></v-card-text>
  </v-card>
</template>

<script lang="ts" setup>
  // One card of a lab submodel's view: a part of it, what that part is, and its content.
  defineProps<{ title: string, note?: string }>()
</script>
