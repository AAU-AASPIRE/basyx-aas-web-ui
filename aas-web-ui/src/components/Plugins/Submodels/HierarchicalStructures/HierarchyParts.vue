<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

<template>
  <div class="hierarchy pa-4">
    <!-- The way from where the view was opened to the asset shown -->
    <div class="d-flex flex-wrap align-center ga-1 mb-3">
      <template v-for="(step, index) in trail" :key="index">
        <v-icon v-if="index > 0" class="text-disabled" size="small">mdi-chevron-right</v-icon>

        <v-btn
          class="text-none px-2"
          :disabled="index === trail.length - 1"
          size="small"
          variant="text"
          @click="trail = trail.slice(0, index + 1)"
        >
          {{ step.title }}
        </v-btn>
      </template>

      <v-spacer />

      <v-btn
        v-if="trail.length > 1 && current.assetId"
        class="text-none"
        prepend-icon="mdi-open-in-app"
        size="small"
        variant="tonal"
        @click="emit('open', current.assetId)"
      >
        Open its AAS
      </v-btn>
    </div>

    <div class="hierarchy__layout">
      <!-- The asset -->
      <div>
        <v-sheet border class="hierarchy__stage position-relative overflow-hidden" rounded>
          <CADPreview
            v-if="solid && model"
            ref="preview"
            fill
            :inside="inside"
            :part="pointed || chosen"
            :submodel-element-data="model"
            @error="solid = false; failed = true"
            @parts="named = $event"
          />

          <HierarchyPicture
            v-else
            :alt="current.title"
            :asset-id="current.assetId"
            icon-size="72"
            :source="source.pictureOf"
          />

          <v-btn-group class="position-absolute top-0 right-0 ma-2" size="small" theme="dark">
            <v-btn v-if="solid && hasInside" :aria-label="inside ? 'Show the covers' : 'See inside'" icon @click="inside = !inside">
              <v-icon>{{ inside ? 'mdi-cube-outline' : 'mdi-cube-scan' }}</v-icon>
              <v-tooltip activator="parent" location="bottom">{{ inside ? 'Show the covers' : 'See inside' }}</v-tooltip>
            </v-btn>

            <v-btn v-if="solid && model" aria-label="Reset view" icon @click="preview?.resetView()">
              <v-icon>mdi-fit-to-screen-outline</v-icon>
              <v-tooltip activator="parent" location="bottom">Reset view</v-tooltip>
            </v-btn>

            <v-btn v-if="model && !failed" :aria-label="solid ? 'Show the picture' : 'Show in 3D'" icon @click="solid = !solid">
              <v-icon>{{ solid ? 'mdi-image-outline' : 'mdi-rotate-3d-variant' }}</v-icon>
              <v-tooltip activator="parent" location="bottom">{{ solid ? 'Show the picture' : 'Show in 3D' }}</v-tooltip>
            </v-btn>
          </v-btn-group>
        </v-sheet>

        <div class="text-title-medium mt-3">{{ current.title }}</div>
        <div v-if="current.about" class="text-body-medium text-subtitleText">{{ current.about }}</div>

        <div v-if="above.length > 0" class="d-flex flex-wrap align-center ga-2 mt-3">
          <span class="text-body-small text-subtitleText">Part of</span>

          <v-chip
            v-for="item in above"
            :key="item.assetId || item.name"
            :disabled="!item.assetId"
            label
            prepend-icon="mdi-arrow-up-left"
            size="small"
            variant="tonal"
            @click="emit('open', item.assetId)"
          >
            {{ item.title }}
          </v-chip>
        </div>

        <v-btn
          v-else-if="trail.length === 1 && current.assetId && hierarchy && !searched"
          class="text-none mt-3 px-2"
          :loading="searching"
          prepend-icon="mdi-arrow-up-left"
          size="small"
          variant="text"
          @click="findAbove"
        >
          What is it a part of?
        </v-btn>

        <div v-else-if="trail.length === 1 && searched" class="text-body-small text-subtitleText mt-3">
          No other asset on this server names it as a part.
        </div>
      </div>

      <!-- Its parts -->
      <div>
        <v-skeleton-loader v-if="loading" type="card, card" />

        <v-empty-state
          v-else-if="parts.length === 0"
          icon="mdi-cube-outline"
          :text="hierarchy ? 'It is one piece here: its bill of materials names nothing below it.' : 'Its AAS has no bill of materials.'"
          title="No parts"
        />

        <template v-else>
          <div class="text-title-small mb-2">{{ parts.length === 1 ? 'One part' : `${parts.length} parts` }}</div>

          <div class="hierarchy__grid">
            <v-card
              v-for="part in parts"
              :key="part.name"
              border
              class="d-flex flex-column"
              :class="{ 'border-primary border-opacity-100': chosen === part.name }"
              flat
              @click="choose(part)"
              @mouseenter="pointed = shownIn3D(part) ? part.name : ''"
              @mouseleave="pointed = ''"
            >
              <div class="hierarchy__picture position-relative">
                <HierarchyPicture
                  :alt="part.title"
                  :asset-id="part.assetId"
                  :icon="part.assetId ? 'mdi-cube-outline' : 'mdi-link-variant'"
                  :source="source.pictureOf"
                />

                <v-chip
                  v-if="part.count"
                  class="position-absolute top-0 left-0 ma-2"
                  color="primary"
                  label
                  size="small"
                  variant="flat"
                >
                  × {{ part.count }}
                </v-chip>
              </div>

              <v-divider />

              <div class="pa-3 flex-grow-1">
                <div class="d-flex align-start">
                  <span class="text-title-small text-break flex-grow-1">{{ part.title }}</span>

                  <v-btn
                    v-if="part.assetId"
                    :aria-label="`Open the AAS of ${part.title}`"
                    class="mt-n1 mr-n1"
                    density="comfortable"
                    icon
                    size="x-small"
                    variant="text"
                    @click.stop="emit('open', part.assetId)"
                  >
                    <v-icon>mdi-open-in-app</v-icon>
                    <v-tooltip activator="parent" location="bottom">Open its AAS</v-tooltip>
                  </v-btn>
                </div>

                <div v-if="part.about" class="hierarchy__about text-body-small text-subtitleText mt-1" :title="part.about">
                  {{ part.about }}
                </div>
              </div>

              <div v-if="within[part.name]" class="px-3 pb-3 text-body-small text-primary">
                {{ within[part.name] === 1 ? 'Made of one part' : `Made of ${within[part.name]} parts` }}
                <v-icon size="small">mdi-chevron-right</v-icon>
              </div>
            </v-card>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import type { SubmodelElementLike } from '../shared/types'
  import type { Hierarchy, HierarchyPart } from './hierarchy'
  import type { CadPart } from '@/utils/AAS/CadParts'
  import { readable, readHierarchy } from './hierarchy'
  import { useHierarchySource } from './useHierarchySource'

  // What an asset is made of, in pictures: a line of its modules, a module of its components, and so on down, each level read from the
  // part's own AAS. The asset itself is shown as its picture or in 3D, where a part of it is found by pointing at its card.
  const props = defineProps<{
    submodel: Record<string, any>
  }>()

  const emit = defineEmits<{
    /** The AAS of this asset is wanted */
    open: [assetId: string]
  }>()

  type Step = Pick<HierarchyPart, 'title' | 'about' | 'assetId' | 'submodelId' | 'parts'>

  const source = useHierarchySource()
  const trail = ref<Step[]>([])
  const hierarchy = ref<Hierarchy | null>(null)
  const above = ref<Pick<HierarchyPart, 'title' | 'assetId' | 'name'>[]>([])
  const within = ref<Record<string, number>>({})
  const loading = ref(false)
  const searching = ref(false)
  const searched = ref(false)

  const preview = ref<{ resetView: () => void } | null>(null)
  const model = shallowRef<SubmodelElementLike | null>(null)
  const named = ref<CadPart[]>([])
  const solid = ref(false)
  const failed = ref(false)
  const inside = ref(false)
  const pointed = ref('')
  const chosen = ref('')

  const current = computed<Step>(() => trail.value.at(-1) ?? { title: '', about: '', assetId: '', submodelId: '', parts: [] })
  const parts = computed(() => hierarchy.value?.parts ?? [])
  const hasInside = computed(() => named.value.some(part => part.cover))

  watch(() => props.submodel, start, { immediate: true })
  watch(current, show, { immediate: true })
  onBeforeUnmount(source.close)

  function start (): void {
    const own = readHierarchy(props.submodel)
    const assetId = own?.assetId ?? ''
    trail.value = [{ title: readable(assetId.split('/').at(-1) || 'This asset'), about: '', assetId, submodelId: '', parts: [] }]
  }

  async function show (step: Step): Promise<void> {
    loading.value = true
    hierarchy.value = null
    above.value = []
    within.value = {}
    searched.value = false
    model.value = null
    named.value = []
    failed.value = false
    pointed.value = ''
    chosen.value = ''
    const first = trail.value.length === 1
    const found = first
      ? readHierarchy(props.submodel)
      : (step.parts.length > 0 ? { assetId: step.assetId, archetype: 'Full', parts: step.parts, above: [] } : await source.hierarchyOf(step))
    if (step !== current.value) {
      return
    }
    hierarchy.value = found
    above.value = first ? found?.above ?? [] : []
    loading.value = false
    void source.modelOf(step.assetId).then(file => {
      if (step === current.value) {
        model.value = file
      }
    })
    await Promise.all((found?.parts ?? []).map(async part => {
      // Without a SameAs nobody says that there is more below it: then that is found out when it is opened.
      const below = part.parts.length > 0 ? part.parts : (part.submodelId ? (await source.hierarchyOf(part))?.parts : [])
      if (step === current.value && below?.length) {
        within.value = { ...within.value, [part.name]: below.length }
      }
    }))
  }

  function shownIn3D (part: HierarchyPart): boolean {
    return named.value.some(item => item.name === part.name)
  }

  /** Down to what the part is made of; a part without parts is pointed out in the 3D model, or opened to be seen as large. */
  async function choose (part: HierarchyPart): Promise<void> {
    if (!within.value[part.name] && solid.value && shownIn3D(part)) {
      chosen.value = chosen.value === part.name ? '' : part.name
      return
    }
    if (part.assetId || part.parts.length > 0) {
      trail.value = [...trail.value, part]
    }
  }

  async function findAbove (): Promise<void> {
    const step = current.value
    searching.value = true
    const found = await source.namedBy(step.assetId)
    searching.value = false
    if (step === current.value) {
      above.value = found.map(assetId => ({ assetId, name: assetId, title: readable(assetId.split('/').at(-1) ?? assetId) }))
      searched.value = true
    }
  }
</script>

<style scoped>
  .hierarchy__layout {
    display: grid;
    gap: 24px;
    grid-template-columns: minmax(280px, 2fr) 3fr;
  }

  .hierarchy__layout > * {
    min-width: 0;
  }

  .hierarchy__stage {
    aspect-ratio: 1;
    max-height: 560px;
    width: 100%;
  }

  .hierarchy__grid {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  }

  .hierarchy__picture {
    height: 130px;
  }

  .hierarchy__about {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }

  @media (width < 960px) {
    .hierarchy__layout {
      grid-template-columns: 1fr;
    }

    .hierarchy__stage {
      aspect-ratio: 4 / 3;
    }
  }
</style>
