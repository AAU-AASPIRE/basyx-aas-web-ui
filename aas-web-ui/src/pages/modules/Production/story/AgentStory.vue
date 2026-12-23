<template>
  <v-row>
    <v-col cols="12" lg="8">
      <v-card border flat rounded="lg">
        <v-card-text class="pb-0">
          <StoryStage :progress="progress" :scene="scene" :step="step" :story="story" />
        </v-card-text>

        <v-card-actions class="flex-wrap ga-1 px-4">
          <v-btn
            :aria-label="playing ? 'Pause' : 'Play'"
            color="primary"
            :icon="playing ? 'mdi-pause' : 'mdi-play'"
            :title="playing ? 'Pause' : 'Play'"
            variant="tonal"
            @click="toggle"
          />

          <v-btn
            aria-label="The step before"
            :disabled="index === 0"
            icon="mdi-skip-previous"
            title="The step before"
            @click="go(index - 1)"
          />

          <v-btn
            aria-label="The next step"
            :disabled="index === steps.length - 1"
            icon="mdi-skip-next"
            title="The next step"
            @click="go(index + 1)"
          />

          <v-slider
            aria-label="Step"
            class="mx-2 scrub"
            color="primary"
            density="compact"
            hide-details
            :max="steps.length - 1"
            :model-value="index"
            :step="1"
            @update:model-value="go(Number($event))"
          />

          <span class="text-body-small text-no-wrap">{{ index + 1 }} of {{ steps.length }}</span>

          <v-btn-toggle
            v-model="speed"
            aria-label="Speed"
            density="compact"
            mandatory
            variant="outlined"
          >
            <v-btn v-for="item in SPEEDS" :key="item.value" size="small" :value="item.value">{{ item.title }}</v-btn>
          </v-btn-toggle>
        </v-card-actions>
      </v-card>
    </v-col>

    <v-col cols="12" lg="4">
      <v-card border class="detail" flat rounded="lg">
        <v-card-item>
          <v-card-title class="text-wrap">{{ step.title }}</v-card-title>
          <v-card-subtitle>{{ speaker }} · {{ seconds(step.t) }} into the recording</v-card-subtitle>
        </v-card-item>

        <v-card-text aria-live="polite">
          <p class="text-body-medium mb-4">{{ step.text }}</p>
          <StoryDetail v-if="step.messages.length > 0" :step="step" />
        </v-card-text>
      </v-card>
    </v-col>
  </v-row>
</template>

<script setup lang="ts">
  import type { Step, StoryCase } from './story'
  import { nameOf, seconds } from './story'
  import StoryDetail from './StoryDetail.vue'
  import StoryStage from './StoryStage.vue'

  const props = defineProps<{ story: StoryCase, scene: 'one' | 'choice', steps: Step[] }>()

  const SPEEDS = [{ title: 'Slow', value: 0.6 }, { title: 'Normal', value: 1 }, { title: 'Fast', value: 2 }]
  /** How long a step is shown at normal speed, ms. */
  const SHOWN = { ask: 7000, book: 4600, message: 4200, event: 3600, decision: 7500 }
  // Nothing moves by itself for a person who asked for less motion: each step is shown as it ends.
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  const index = ref(0)
  const progress = ref(still ? 1 : 0)
  const playing = ref(false)
  const speed = ref(1)

  const step = computed(() => props.steps[index.value]!)
  const speaker = computed(() => step.value.messages[0] ? nameOf(step.value.messages[0].from) : 'On the table')
  const length = computed(() => step.value.kind === 'pass' ? Math.min(6000, Math.max(2000, (step.value.until - step.value.t) * 500)) : SHOWN[step.value.kind])

  let frame = 0
  let before = 0

  /** A step chosen by hand is shown once; playing goes on from there. */
  function go (to: number) {
    index.value = Math.max(0, Math.min(props.steps.length - 1, to))
    progress.value = still && !playing.value ? 1 : 0
    run()
  }

  function toggle () {
    playing.value = !playing.value
    if (playing.value && progress.value >= 1) go(index.value === props.steps.length - 1 ? 0 : index.value + 1)
    run()
  }

  function run () {
    cancelAnimationFrame(frame)
    before = 0
    frame = requestAnimationFrame(tick)
  }

  function tick (time: number) {
    const passed = before ? Math.min(100, time - before) : 0
    before = time
    progress.value = Math.min(1, progress.value + passed * speed.value / length.value)
    if (progress.value >= 1) {
      if (!playing.value) return
      if (index.value === props.steps.length - 1) {
        playing.value = false
        return
      }
      index.value++
      progress.value = 0
    }
    frame = requestAnimationFrame(tick)
  }

  onMounted(() => {
    if (!still) run()
  })
  onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<style scoped>
.scrub { min-width: 160px; }
.detail { min-height: 100%; }
</style>
