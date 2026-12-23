<template>
  <v-table density="compact">
    <tbody>
      <tr v-for="(row, i) in rows" :key="i"><th>{{ row.name }}</th><td>{{ row.value }}</td><td><SourceIcon :source="row.source" /></td></tr>
    </tbody>
  </v-table>
</template>

<script setup lang="ts">
  import type { Row } from './story'
  import SourceIcon from './SourceIcon.vue'

  defineProps<{ rows: Row[] }>()
</script>

<style scoped>
th { font-weight: 500; width: 42%; }
td { overflow-wrap: anywhere; }
td:last-child { width: 1%; }
</style>
