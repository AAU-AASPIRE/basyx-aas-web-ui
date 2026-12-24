<template>
  <LabCard note="How others reach the asset: the values it gives and the calls it takes, with their addresses." title="Interfaces">
    <template #chips>
      <v-chip
        v-for="item in interfaces"
        :key="item.protocol + item.base"
        label
        prepend-icon="mdi-lan-connect"
        size="small"
        variant="tonal"
      >{{ item.protocol }}</v-chip>
    </template>

    <v-tabs v-if="interfaces.length > 1" v-model="chosen" class="px-4 mb-3" density="compact">
      <v-tab v-for="(item, i) in interfaces" :key="i" :value="i">{{ item.name || item.protocol }}</v-tab>
    </v-tabs>

    <LabSections :key="chosen" empty="No interface is described." :sections="interfaces[chosen]?.sections ?? []" />
  </LabCard>
</template>

<script lang="ts" setup>
  import { readInterfaces } from './Lab/interfaces'

  // The AssetInterfacesDescription (IDTA 02017) of a resource: its OPC UA, MQTT, ... interfaces, their values, calls and events.
  defineOptions({
    name: 'AssetInterfacesDescription',
    semanticId: 'https://admin-shell.io/idta/AssetInterfacesDescription/1/2/Submodel',
  })

  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
  })

  const interfaces = computed(() => readInterfaces(props.submodelElementData ?? {}))
  const chosen = ref(0)
  watch(() => props.submodelElementData?.id, () => {
    chosen.value = 0
  })
</script>
