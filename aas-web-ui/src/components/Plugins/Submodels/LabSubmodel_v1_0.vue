<template>
  <LabCard v-if="view" :note="view.note" :title="view.title">
    <LabSections :empty="view.empty" :sections="sections" />
  </LabCard>
</template>

<script lang="ts" setup>
  import { LAB_VIEWS, viewOf } from './Lab/views'

  // The submodels of the lab's resources, products, processes, orders and batches that are facts, tables and rules: one view, told
  // by the semantic id how to read each (Lab/views.ts). Capabilities, variables and interfaces have views of their own.
  defineOptions({
    name: 'LabSubmodel',
    semanticId: Object.keys(LAB_VIEWS),
  })

  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
  })

  const view = computed(() => viewOf(props.submodelElementData))
  const sections = computed(() => view.value?.read(props.submodelElementData ?? {}) ?? [])
</script>
