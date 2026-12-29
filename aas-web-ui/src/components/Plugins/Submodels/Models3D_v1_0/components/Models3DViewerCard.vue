<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <v-sheet border class="models3d-viewer position-relative overflow-hidden" rounded>
    <!-- Interactive 3D view -->
    <CADPreview
      v-if="showModel"
      :key="version?.key"
      ref="cadPreview"
      fill
      :inside="inside"
      :part="part"
      :submodel-element-data="digitalFile"
      @error="viewerFailed = true"
      @parts="parts = $event"
    />

    <!-- Preview image / fallback -->
    <div v-else class="d-flex flex-column align-center justify-center h-100 w-100">
      <div class="flex-grow-1 w-100 overflow-hidden">
        <Models3DPreviewImage
          :alt="title"
          contain
          :file="version?.previewFile ?? null"
          icon-size="64"
        />
      </div>

      <v-btn
        v-if="!version?.digitalFile && externalUrl"
        class="mb-4"
        color="primary"
        :href="externalUrl"
        prepend-icon="mdi-open-in-new"
        rel="noopener noreferrer"
        target="_blank"
        variant="tonal"
      >
        Open external file
      </v-btn>
    </div>

    <v-chip
      v-if="formatText"
      class="position-absolute top-0 left-0 ma-2"
      color="surface"
      label
      size="x-small"
      theme="dark"
      variant="flat"
    >
      {{ formatText }}
    </v-chip>

    <v-chip
      v-if="viewerFailed"
      class="position-absolute bottom-0 left-0 ma-2"
      color="warning"
      label
      prepend-icon="mdi-alert-outline"
      size="x-small"
      theme="dark"
      variant="elevated"
    >
      3D preview unavailable
    </v-chip>

    <!-- Toolbar -->
    <v-btn-group class="position-absolute top-0 right-0 ma-2" size="small" theme="dark">
      <v-btn v-if="showModel" aria-label="Reset view" icon @click="cadPreview?.resetView()">
        <v-icon>mdi-fit-to-screen-outline</v-icon>
        <v-tooltip activator="parent" location="bottom">Reset view</v-tooltip>
      </v-btn>

      <v-btn
        v-if="showModel && hasInside"
        :aria-label="insideLabel"
        icon
        @click="inside = !inside"
      >
        <v-icon>{{ inside ? 'mdi-cube-outline' : 'mdi-cube-scan' }}</v-icon>
        <v-tooltip activator="parent" location="bottom">{{ insideLabel }}</v-tooltip>
      </v-btn>

      <v-btn v-if="showModel && parts.length > 1" aria-label="Show one part" icon>
        <v-icon :color="part ? 'primary' : undefined">mdi-shape-outline</v-icon>
        <v-tooltip activator="parent" location="bottom">Show one part</v-tooltip>

        <v-menu activator="parent" max-height="360">
          <v-list density="compact">
            <v-list-item :active="part === ''" title="The whole model" @click="part = ''" />

            <v-list-item
              v-for="item in parts"
              :key="`${item.of}/${item.name}`"
              :active="part === item.name"
              :class="{ 'pl-8': item.of }"
              :title="item.label"
              @click="part = item.name"
            />
          </v-list>
        </v-menu>
      </v-btn>

      <v-btn
        v-if="canToggle"
        :aria-label="toggleLabel"
        icon
        @click="showImage = !showImage"
      >
        <v-icon>{{ showImage ? 'mdi-rotate-3d-variant' : 'mdi-image-outline' }}</v-icon>
        <v-tooltip activator="parent" location="bottom">{{ toggleLabel }}</v-tooltip>
      </v-btn>

      <v-btn
        v-if="version?.digitalFile"
        aria-label="Download 3D model"
        icon
        @click="downloadFile(version.digitalFile)"
      >
        <v-icon>mdi-download</v-icon>
        <v-tooltip activator="parent" location="bottom">Download 3D model</v-tooltip>
      </v-btn>
    </v-btn-group>
  </v-sheet>
</template>

<script lang="ts" setup>
  import type { Model3DVersion } from '../types'
  import type { CadPart } from '@/utils/AAS/CadParts'
  import { useSMEFile } from '@/composables/AAS/SubmodelElements/File'
  import { formatLabel } from '../utils/presentation'

  // Props
  const props = defineProps<{
    version: Model3DVersion | undefined
    title: string
  }>()

  // Template refs
  const cadPreview = ref<{ resetView: () => void } | null>(null)

  // Composables
  const { downloadFile } = useSMEFile()

  // Reactive data
  const showImage = ref(false)
  const viewerFailed = ref(false)
  const parts = ref<CadPart[]>([])
  const part = ref('')
  const inside = ref(false)

  // Computed properties
  /** The File element plus the file name of the version, which tells the format if the File has no usable extension */
  const digitalFile = computed(() => {
    const file = props.version?.digitalFile
    return file && props.version?.fileName ? { ...file, fileName: props.version.fileName } : file
  })
  const canToggle = computed(() => !!props.version?.digitalFile && !!props.version?.previewFile)
  const showModel = computed(() => !!props.version?.digitalFile && !showImage.value && !viewerFailed.value)
  const toggleLabel = computed(() => (showImage.value ? 'Show 3D model' : 'Show preview image'))
  const hasInside = computed(() => parts.value.some(item => item.cover))
  const insideLabel = computed(() => (inside.value ? 'Show the covers' : 'See inside'))
  const externalUrl = computed(() => props.version?.externalFiles[0]?.url ?? '')
  const formatText = computed(() => {
    const qualifier = props.version?.format.qualifier.match(/\(([^)]+)\)/)?.[1] // "binary (.glb)" → ".glb"
    return [formatLabel(props.version), qualifier].filter(Boolean).join(' · ')
  })

  // Watchers
  watch(
    () => props.version?.key,
    () => {
      showImage.value = false
      viewerFailed.value = false
      parts.value = []
      part.value = ''
      inside.value = false
    },
  )
</script>

<style scoped>
  .models3d-viewer {
    aspect-ratio: 4 / 3;
    min-height: 260px;
    max-height: min(60svh, 560px);
    width: 100%;
  }
</style>
