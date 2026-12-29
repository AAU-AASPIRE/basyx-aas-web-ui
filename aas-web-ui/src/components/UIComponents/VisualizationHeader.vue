<!--
SPDX-FileCopyrightText: 2025 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <!-- Header -->
  <v-card class="mb-4">
    <v-card-title class="d-flex align-center flex-wrap ga-2 text-body-large">
      <span class="text-wrap">{{ title || nameToDisplay(submodelElementData, 'en', defaultTitle) }}</span>
      <v-spacer />
      <slot />
    </v-card-title>

    <v-card-subtitle v-if="shownNote" class="mb-2 text-body-small text-wrap">
      {{ shownNote }}
    </v-card-subtitle>
  </v-card>
</template>

<script lang="ts" setup>
  import { useReferableUtils } from '@/composables/AAS/ReferableUtils'

  // Composables
  const { descriptionToDisplay, nameToDisplay } = useReferableUtils()

  // `title` and `note` are shown instead of the element's own name and description; the slot is for chips and buttons.
  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
    defaultTitle: {
      type: String,
      default: '',
    },
    title: {
      type: String,
      default: '',
    },
    note: {
      type: String,
      default: '',
    },
  })

  const shownNote = computed(() => props.note || descriptionToDisplay(props.submodelElementData))
</script>
