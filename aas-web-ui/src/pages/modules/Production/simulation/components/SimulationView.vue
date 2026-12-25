<template>
  <v-card border flat rounded="lg">
    <div class="scene">
      <div ref="host" class="canvas" />
      <div ref="overlay" class="overlay" />
      <div v-if="hint" class="hint text-body-medium" role="status">{{ hint }}</div>

      <v-alert
        v-if="failure"
        class="failure"
        density="compact"
        type="error"
        variant="tonal"
      >The 3D view could not be opened: {{ failure }}</v-alert>

      <v-btn-toggle
        v-model="look"
        aria-label="How the line looks"
        class="look"
        density="compact"
        mandatory
        variant="outlined"
      >
        <v-btn size="small" title="The line as it stands in the lab" value="lab">Lab</v-btn>
        <v-btn size="small" title="The same line in an isolator, in stainless steel" value="isolator">Isolator</v-btn>
      </v-btn-toggle>

      <div v-if="played" class="source text-body-small">A run of {{ ENGINES[playedBy] }}</div>

      <div class="legend text-body-small">
        <span class="key"><i :style="{ background: MESSAGE_COLORS.asks }" />asks and quotes</span>
        <span class="key"><i :style="{ background: MESSAGE_COLORS.does }" />books, orders, done</span>

        <v-btn
          aria-label="Messages in the picture"
          density="comfortable"
          :icon="showMessages ? 'mdi-message-outline' : 'mdi-message-off-outline'"
          size="small"
          :title="showMessages ? 'Hide the messages' : 'Show the messages'"
          variant="text"
          @click="showMessages = !showMessages"
        />

        <v-btn
          aria-label="The view from the start"
          density="comfortable"
          icon="mdi-image-filter-center-focus"
          size="small"
          title="The view from the start"
          variant="text"
          @click="view?.lookHome()"
        />
      </div>
    </div>

    <v-divider />

    <div class="player">
      <v-btn
        :aria-label="playing ? 'Pause' : 'Play'"
        color="primary"
        density="comfortable"
        :disabled="!played"
        :icon="playing ? 'mdi-pause' : 'mdi-play'"
        variant="flat"
        @click="toggle"
      />

      <v-slider
        aria-label="Time in the run"
        color="primary"
        :disabled="!played"
        hide-details
        :max="Math.max(1, span)"
        :min="0"
        :model-value="time"
        :step="0.1"
        thumb-size="14"
        @update:model-value="seek"
      />

      <span class="clock text-body-small">{{ digits(time, 1) }} / {{ digits(span) }} s</span>

      <v-btn-toggle
        v-model="speed"
        aria-label="Speed"
        density="compact"
        mandatory
        variant="outlined"
      >
        <v-btn v-for="value in [0.25, 1, 4, 16]" :key="value" size="small" :value="value">{{ value === 0.25 ? '¼' : value }}×</v-btn>
      </v-btn-toggle>
    </div>
  </v-card>
</template>

<script setup lang="ts">
  import { useTheme } from 'vuetify'
  import { ENGINES } from '../engine/experiment'
  import { digits } from '../format'
  import { useSimulation } from '../useSimulation'
  import { createView, MESSAGE_COLORS } from '../view'

  /** The line in 3D and the run played on it. */
  const { line, played, playedBy, view, selected, hint, over, drop, time, playing, speed, showMessages, span, seek } = useSimulation()
  const theme = useTheme()
  const host = useTemplateRef<HTMLElement>('host')
  const overlay = useTemplateRef<HTMLElement>('overlay')
  const failure = ref('')
  /** Only how it looks: the line and its runs are the same. */
  const LOOK = 'production.simulation.look'
  const look = ref<'lab' | 'isolator'>(localStorage.getItem(LOOK) === 'isolator' ? 'isolator' : 'lab')
  watch(look, value => localStorage.setItem(LOOK, value))

  let closed = false
  let request = 0
  let last = 0
  function frame (now: number) {
    const passed = Math.min(0.1, (now - last) / 1000)
    last = now
    const shown = view.value
    if (!shown) {
      return
    }
    if (playing.value && played.value && !shown.dragging()) {
      time.value = time.value >= span.value ? 0 : Math.min(span.value, time.value + passed * speed.value)
    }
    shown.seek(time.value)
    shown.frame(now)
    request = requestAnimationFrame(frame)
  }
  function toggle () {
    playing.value = !playing.value
  }

  const background = computed(() => theme.current.value.dark ? '#23292d' : '#eef1f2')
  watchEffect(() => view.value?.setBackground(background.value))
  watchEffect(() => view.value?.setIsolator(look.value === 'isolator'))
  const modules = computed(() => line.value.modules) // the same object while only something else changes
  watchEffect(() => view.value?.setModules(modules.value))
  watchEffect(() => view.value?.select(selected.value))
  watchEffect(() => view.value?.play(played.value?.log))
  watchEffect(() => view.value?.setSpeed(speed.value))
  watchEffect(() => view.value?.setMessages(showMessages.value))
  watch(span, end => {
    if (time.value > end) {
      time.value = 0
    }
  })

  onMounted(async () => {
    try {
      const made = await createView(host.value!, overlay.value!, {
        select: place => {
          selected.value = place
        },
        over,
        drop,
      })
      if (closed) {
        made.close()
        return
      }
      view.value = made
      last = performance.now()
      request = requestAnimationFrame(frame)
    } catch (error) {
      failure.value = error instanceof Error ? error.message : String(error)
    }
  })
  onBeforeUnmount(() => {
    closed = true
    cancelAnimationFrame(request)
    view.value?.close()
    view.value = undefined
  })
</script>

<style scoped>
.scene { position: relative; height: clamp(360px, calc(100vh - 430px), 760px); overflow: hidden; }
.canvas, .overlay { position: absolute; inset: 0; }
.overlay { pointer-events: none; overflow: hidden; }
.hint { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 6px; background: #1d2529; color: #fff; pointer-events: none; }
.failure { position: absolute; inset: 16px 16px auto; }
.look { position: absolute; top: 8px; right: 8px; background: rgba(var(--v-theme-surface), .88); }
.legend { position: absolute; right: 8px; bottom: 8px; display: flex; align-items: center; gap: 12px; padding: 2px 4px 2px 12px; border-radius: 6px; background: rgba(var(--v-theme-surface), .88); }
.source { position: absolute; left: 8px; bottom: 8px; padding: 6px 12px; border-radius: 6px; background: rgba(var(--v-theme-surface), .88); }
.key { display: flex; align-items: center; gap: 6px; }
.key i { width: 9px; height: 9px; border-radius: 50%; }
.player { display: flex; align-items: center; gap: 12px; padding: 8px 12px; }
.clock { min-width: 96px; font-variant-numeric: tabular-nums; }

.overlay :deep(.tag) { position: absolute; top: 0; left: 0; white-space: nowrap; font-size: 12px; line-height: 1.2; border-radius: 5px; padding: 3px 8px; }
.overlay :deep(.tag b) { font-weight: 600; }
.overlay :deep(.tag.module) { display: flex; gap: 7px; background: #fffffff0; color: #1d2529; }
.overlay :deep(.tag.module span) { color: #5a666d; }
.overlay :deep(.tag.module[data-state=busy] span) { color: #1f706c; font-weight: 600; }
.overlay :deep(.tag.module[data-state=fault]), .overlay :deep(.tag.module[data-state=fault] span) { background: #c23b2e; color: #fff; }
.overlay :deep(.tag.vial) { background: #1d2529; color: #fff; border-radius: 9px; padding: 2px 7px; }
.overlay :deep(.tag.place) { background: #3a454bcc; color: #fff; }
.overlay :deep(.tag.place[data-state=free]), .overlay :deep(.tag.place[data-state=over]) { background: #2A918B; }
</style>
