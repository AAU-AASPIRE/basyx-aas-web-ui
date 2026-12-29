<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="hierarchy-picture d-flex align-center justify-center h-100 w-100">
    <img v-if="url" :alt="alt" :src="url">

    <v-progress-circular
      v-else-if="loading"
      color="primary"
      indeterminate
      size="22"
      width="2"
    />

    <v-icon v-else color="#7b878f" :size="iconSize">{{ icon }}</v-icon>
  </div>
</template>

<script lang="ts" setup>
  // The picture of an asset, asked for when it is shown; an icon where its AAS has none.
  const props = withDefaults(defineProps<{
    assetId: string
    source: (assetId: string) => Promise<string>
    alt?: string
    icon?: string
    iconSize?: number | string
  }>(), { alt: '', icon: 'mdi-cube-outline', iconSize: 40 })

  const url = ref('')
  const loading = ref(false)

  watch(() => props.assetId, async assetId => {
    url.value = ''
    loading.value = assetId !== ''
    const found = assetId ? await props.source(assetId) : ''
    if (assetId === props.assetId) {
      url.value = found
      loading.value = false
    }
  }, { immediate: true })
</script>

<style scoped>
  /* The pictures' own light ground, in the dark theme too. */
  .hierarchy-picture {
    background: #eef1f3;
  }

  .hierarchy-picture img {
    height: 100%;
    object-fit: contain;
    width: 100%;
  }
</style>
