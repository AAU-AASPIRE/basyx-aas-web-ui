<template>
  <LabCard note="What changes about it: where it is, what is known of its state, and what is recorded." title="Variables">
    <LabGroup v-if="drawn.length > 0" title="From above">
      <LabPlan v-for="plan in drawn" :key="plan.from" :plan="plan" />
    </LabGroup>

    <LabSections empty="No variable is described." :sections="sections" />
  </LabCard>
</template>

<script lang="ts" setup>
  import { plans, readFrames, readVariables } from './Lab/variables'

  // The Variables of an asset (aas-model): its coordinates drawn from above, the state variables kept in the state store, learned
  // durations and time series.
  defineOptions({
    name: 'Variables',
    semanticId: 'https://smartproductionlab.aau.dk/submodels/Variables/1/0',
  })

  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
  })

  const sections = computed(() => readVariables(props.submodelElementData ?? {}))
  const drawn = computed(() => plans(readFrames(props.submodelElementData ?? {})).filter(plan => plan.places.length > 1))
</script>
