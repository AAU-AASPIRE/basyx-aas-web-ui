<template>
  <v-card
    ref="card"
    border
    :class="{ full, watched: shadowing }"
    flat
    rounded="lg"
  >
    <div class="scene">
      <div ref="host" class="canvas" />
      <div ref="overlay" class="overlay" />
      <LivePlan v-if="flat && realLine" />
      <div v-if="hint" class="hint text-body-medium" role="status">{{ hint }}</div>

      <v-alert
        v-if="failure && !flat"
        class="failure"
        density="compact"
        type="error"
        variant="tonal"
      >The 3D view could not be opened: {{ failure }}</v-alert>

      <v-btn-toggle
        aria-label="How the line looks"
        class="look"
        density="compact"
        mandatory
        :model-value="shadowing ? look : solid"
        variant="outlined"
        @update:model-value="look = $event"
      >
        <v-btn size="small" title="The line as it stands in the lab" value="lab">Lab</v-btn>
        <v-btn size="small" title="The same line in an isolator, in stainless steel" value="isolator">Isolator</v-btn>
        <v-btn v-if="shadowing" size="small" title="From above and to scale, with the shuttles' places and the coordinate frames" value="plan">Plan</v-btn>
      </v-btn-toggle>

      <div v-if="shadowing" class="source text-body-small"><i class="on-air" />The real line, {{ digits(behind, 1) }} s ago. Nothing can be moved here</div>
      <div v-else-if="run?.log" class="source text-body-small"><i v-if="live.running.value" class="on-air" />{{ live.running.value ? (run.tied ? 'Live, in the real time: the line\'s agents, with real modules' : 'Live: the line\'s agents, as they decide') : 'The live run, played again' }}</div>
      <div v-else-if="log" class="source text-body-small"><i v-if="growing" class="on-air" />{{ growing ? `${upperFirst(ENGINES[playedBy])}, computing` : `A run of ${ENGINES[playedBy]}` }}</div>

      <div class="asks">
        <v-btn-toggle
          v-if="full"
          v-model="shadowing"
          aria-label="What is shown"
          class="mode"
          density="compact"
          mandatory
          variant="outlined"
        >
          <v-btn size="small" title="The line of this page, run by its agents or scheduler" :value="false">Simulation</v-btn>
          <v-btn size="small" title="The real line, by its own data" :value="true">Live</v-btn>
        </v-btn-toggle>

        <div v-for="module in waiting" :key="module.id" class="ask text-body-medium">
          {{ module.id }} at {{ module.place }} waits for a reset
          <ResetButton :real="module.source === 'real'" @reset="live.reset(module.id)" />
        </div>

        <div v-if="full && said.shown" class="ask text-body-medium" role="status">{{ said.text }}</div>
      </div>

      <div v-show="!flat" class="legend text-body-small">
        <template v-if="!shadowing && showMessages">
          <span class="key"><i :style="{ background: MESSAGE_COLORS.asks }" />asks and quotes</span>
          <span class="key"><i :style="{ background: MESSAGE_COLORS.does }" />books, orders, done</span>
        </template>

        <v-btn
          v-if="!shadowing"
          aria-label="Messages in the picture"
          density="comfortable"
          :icon="showMessages ? 'mdi-message-outline' : 'mdi-message-off-outline'"
          size="small"
          :title="showMessages ? 'Hide the messages' : 'Show the messages'"
          variant="text"
          @click="showMessages = !showMessages"
        />

        <v-btn
          v-if="!flat"
          aria-label="The view from the start"
          density="comfortable"
          icon="mdi-image-filter-center-focus"
          size="small"
          title="The view from the start"
          variant="text"
          @click="view?.lookHome()"
        />
      </div>

      <LiveWindows v-if="shadowing && realLine" />
    </div>

    <v-divider />

    <div class="player">
      <div v-if="shadowing" class="told text-body-medium">{{ realLine?.tableSays.value || 'A digital shadow: nothing is sent to the line from this picture' }}</div>

      <v-btn
        v-if="!shadowing && log"
        :aria-label="playing ? 'Pause' : 'Play'"
        color="primary"
        density="comfortable"
        :icon="playing ? 'mdi-pause' : 'mdi-play'"
        :title="tied ? 'Stops only the picture: the real modules go on' : undefined"
        variant="flat"
        @click="toggle"
      />

      <v-slider
        v-if="!shadowing && log"
        aria-label="Time in the run"
        color="primary"
        hide-details
        :max="Math.max(1, span)"
        :min="0"
        :model-value="time"
        :step="0.1"
        thumb-size="14"
        @update:model-value="seek"
      />

      <span v-if="!shadowing && log" class="clock text-body-small">{{ digits(time, 1) }} / {{ digits(span) }} s</span>

      <v-btn
        v-if="!shadowing && !log && !live.running.value && !ran && problems.length === 0"
        color="primary"
        prepend-icon="mdi-play-speed"
        size="small"
        :title="`${SEEDS} batches on ${ENGINES[engineFor(line)]}, to see one of them played and what comes of them all`"
        variant="flat"
        @click="simulate"
      >Run {{ SEEDS }} batches</v-btn>

      <v-spacer v-if="!shadowing && !log" />

      <v-btn
        v-if="!shadowing && live.running.value && !live.following.value"
        size="small"
        variant="tonal"
        @click="seek(span)"
      >Back to live</v-btn>

      <span v-else-if="!shadowing && !live.running.value" :title="liveLacks || 'The agents run the line while you watch: unplug a module, plug it in elsewhere'">
        <v-btn
          color="primary"
          :disabled="Boolean(liveLacks)"
          prepend-icon="mdi-access-point"
          size="small"
          variant="tonal"
          @click="live.start()"
        >Run live</v-btn>
      </span>

      <v-btn v-else-if="!shadowing" size="small" variant="text" @click="live.close()">End it</v-btn>

      <v-btn-toggle
        v-if="!shadowing"
        v-model="speed"
        aria-label="Speed"
        density="compact"
        :disabled="tied"
        mandatory
        :title="tied ? 'With real modules in it the run keeps to the real time' : undefined"
        variant="outlined"
      >
        <v-btn v-for="value in [0.25, 1, 4, 16]" :key="value" size="small" :value="value">{{ value === 0.25 ? '¼' : value }}×</v-btn>
      </v-btn-toggle>

      <v-btn
        v-if="canFull"
        :aria-label="full ? 'Leave the full screen' : 'Full screen'"
        density="comfortable"
        :icon="full ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'"
        :title="full ? 'Leave the full screen (Esc)' : 'Only the line, on the full screen'"
        variant="text"
        @click="toggleFull"
      />
    </div>
  </v-card>
</template>

<script setup lang="ts">
  import { useTheme } from 'vuetify'
  import { packsOf } from '../engine/config'
  import { ENGINES } from '../engine/experiment'
  import { digits, upperFirst } from '../format'
  import { SEEDS, useSimulation } from '../useSimulation'
  import { createView, MESSAGE_COLORS } from '../view'
  import LivePlan from './LivePlan.vue'
  import LiveWindows from './LiveWindows.vue'
  import ResetButton from './ResetButton.vue'

  /** The line in 3D: the real one, or a run played on the simulated one. */
  const { line, engineFor, ran, problems, simulate, log, playedBy, growing, view, selected, hint, said, over, drop, time, playing, speed, showMessages, span, seek, tick, live, liveLacks, shadowing, shadow, tracks, realModules, realLine, openWindow } = useSimulation()
  const { run } = live
  const theme = useTheme()
  const host = useTemplateRef<HTMLElement>('host')
  const overlay = useTemplateRef<HTMLElement>('overlay')
  const failure = ref('')
  /** Only how it looks: the line and its runs are the same. */
  const LOOK = 'production.simulation.look'
  const LOOKS = ['lab', 'isolator', 'plan'] as const
  const look = ref(LOOKS.find(name => name === localStorage.getItem(LOOK)) ?? 'lab')
  const solid = computed(() => look.value === 'plan' ? 'lab' : look.value)
  /** Drawn from above instead: of the real line only, and without being asked where the browser has no 3D. */
  const flat = computed(() => shadowing.value && (look.value === 'plan' || failure.value !== ''))
  watch(look, value => localStorage.setItem(LOOK, value))

  /** How far the picture is behind, read now and then. */
  const behind = ref(tracks.behind())
  const reader = setInterval(() => {
    behind.value = tracks.behind()
  }, 1000)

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
    if (live.running.value || (!shown.dragging() && !shadowing.value)) { // a live run does not wait for the hand
      tick(passed)
    }
    shown.seek(time.value)
    if (!flat.value) {
      shown.frame(now)
    }
    request = requestAnimationFrame(frame)
  }
  function toggle () {
    if (!playing.value && !live.running.value && time.value >= span.value) {
      seek(0)
    }
    playing.value = !playing.value
  }

  const background = computed(() => theme.current.value.dark ? '#23292d' : '#fbfcfc')
  watchEffect(() => view.value?.setBackground(background.value))
  watchEffect(() => view.value?.setIsolator(solid.value === 'isolator'))
  const tied = computed(() => live.running.value && run.value!.tied)
  const modules = computed(() => shadowing.value ? realModules.value : live.shown.value ?? run.value?.line.modules ?? line.value.modules) // the same object while only something else changes
  const waiting = computed(() => live.running.value ? live.now.value.filter(({ state }) => state === 'reset') : [])

  /** The scene and the player alone, on the whole screen. */
  const card = useTemplateRef<{ $el: HTMLElement }>('card')
  const canFull = document.fullscreenEnabled
  const full = ref(false)
  function onFull () {
    full.value = document.fullscreenElement !== null && document.fullscreenElement === card.value?.$el
  }
  function toggleFull () {
    void (full.value ? document.exitFullscreen() : card.value!.$el.requestFullscreen())
  }
  watchEffect(() => view.value?.setModules(modules.value))
  watchEffect(() => view.value?.select(selected.value))
  const packs = computed(() => packsOf(line.value))
  watchEffect(() => view.value?.play(shadowing.value ? undefined : log.value, packs.value))
  watchEffect(() => view.value?.follow(shadowing.value ? shadow.value : undefined, tracks))
  watchEffect(() => view.value?.setSpeed(speed.value))
  watchEffect(() => view.value?.setMessages(showMessages.value))
  watch(span, end => {
    if (time.value > end && !live.running.value) {
      time.value = 0
    }
  })

  onMounted(async () => {
    document.addEventListener('fullscreenchange', onFull)
    try {
      const made = await createView(host.value!, overlay.value!, {
        pick: (what, { clientX, clientY }) => {
          const id = what && ('shuttle' in what ? what.shuttle : ('robot' in what ? shadow.value?.robots[what.robot]?.aas : shadow.value?.modules[what.place]?.aas))
          selected.value = what && 'place' in what ? what.place : undefined
          if (id !== undefined) {
            const { left, top } = host.value!.getBoundingClientRect()
            openWindow(id, { x: clientX - left, y: clientY - top })
          }
        },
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
    clearInterval(reader)
    document.removeEventListener('fullscreenchange', onFull)
    cancelAnimationFrame(request)
    view.value?.close()
    view.value = undefined
  })
</script>

<style scoped>
.scene { position: relative; height: clamp(340px, calc(100vh - 545px), 760px); overflow: hidden; }
.watched .scene { height: clamp(420px, calc(100vh - 550px), 860px); }
.full { display: flex; flex-direction: column; height: 100vh; border-radius: 0 !important; }
.full .scene, .full.watched .scene { flex: 1; height: auto; }
.canvas, .overlay { position: absolute; inset: 0; }
.overlay { pointer-events: none; overflow: hidden; }
.hint { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 6px; background: #1d2529; color: #fff; pointer-events: none; }
.failure { position: absolute; inset: 16px 16px auto; }
.look { position: absolute; z-index: 1; top: 8px; right: 8px; background: rgba(var(--v-theme-surface), .88); }
.legend { position: absolute; right: 8px; bottom: 8px; display: flex; align-items: center; gap: 12px; padding: 2px 4px 2px 12px; border-radius: 6px; background: rgba(var(--v-theme-surface), .88); }
.source { position: absolute; left: 8px; bottom: 8px; padding: 6px 12px; border-radius: 6px; background: rgba(var(--v-theme-surface), .88); }

.asks { position: absolute; top: 8px; left: 8px; display: grid; gap: 8px; justify-items: start; }
.ask { display: flex; align-items: center; gap: 12px; padding: 6px 12px; border-radius: 6px; background: rgba(var(--v-theme-surface), .92); }
.mode { background: rgba(var(--v-theme-surface), .88); }
.told { flex: 1; }
.on-air { display: inline-block; width: 9px; height: 9px; margin-right: 7px; border-radius: 50%; background: #c23b2e; }
.key { display: flex; align-items: center; gap: 6px; }
.key i { width: 9px; height: 9px; border-radius: 50%; }
.player { display: flex; align-items: center; gap: 12px; padding: 8px 12px; }
.clock { min-width: 96px; font-variant-numeric: tabular-nums; }

.overlay :deep(.notice) { position: absolute; right: 10px; bottom: 52px; max-width: 330px; text-align: right; font-size: 9px; line-height: 1.25; color: rgba(var(--v-theme-on-surface), .62); }
.overlay :deep(.tag) { position: absolute; top: 0; left: 0; white-space: nowrap; font-size: 12px; line-height: 1.2; border-radius: 5px; padding: 3px 8px; }
.overlay.picks :deep(.tag) { pointer-events: auto; cursor: pointer; }
.overlay :deep(.tag b) { font-weight: 600; }
.overlay :deep(.tag.module) { display: flex; gap: 7px; background: #fffffff0; color: #1d2529; box-shadow: 0 0 0 1px #1d252924; }
.overlay :deep(.tag.module span) { color: #5a666d; }
.overlay :deep(.tag.module[data-state=busy] span) { color: #1f706c; font-weight: 600; }
.overlay :deep(.tag.module[data-state=fault]), .overlay :deep(.tag.module[data-state=fault] span) { background: #c23b2e; color: #fff; }
.overlay :deep(.tag.module[data-state=soon] span), .overlay :deep(.tag.module[data-state=out] span) { font-style: italic; }
.overlay :deep(.tag.module[data-state=asks]), .overlay :deep(.tag.module[data-state=asks] span) { background: #F07D2E; color: #1d2529; }
.overlay :deep(.tag.module[data-state=wrong]), .overlay :deep(.tag.module[data-state=wrong] span) { background: #c23b2e; color: #fff; }
.overlay :deep(.tag.vial) { background: #1d2529; color: #fff; border-radius: 9px; padding: 2px 7px; }
.overlay :deep(.tag.place) { background: #3a454bcc; color: #fff; }
.overlay :deep(.tag.place[data-state=free]), .overlay :deep(.tag.place[data-state=over]) { background: #2A918B; }
</style>
