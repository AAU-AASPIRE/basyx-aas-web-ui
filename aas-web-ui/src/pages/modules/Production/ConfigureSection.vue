<template>
  <Configurator :section="section" :sequence-path="`${BASE}/process`" />
</template>

<script setup lang="ts">
  import { useRoute } from 'vue-router'
  import Configurator from '../Configurator/index.vue'
  import { BASE } from './sections'

  const route = useRoute()

  const section = computed(() => String(route.params.section ?? 'products'))
</script>
