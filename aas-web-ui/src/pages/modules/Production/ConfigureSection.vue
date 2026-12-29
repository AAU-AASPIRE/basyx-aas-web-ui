<template>
  <Configurator :section="section" />
</template>

<script setup lang="ts">
  import { useRoute } from 'vue-router'
  import Configurator from '../Configurator/index.vue'

  const route = useRoute()

  const section = computed(() => String(route.params.section ?? 'products'))
</script>
