<template>
  <div ref="screen" class="present" :class="{ full }">
    <header class="d-flex align-center ga-4 flex-wrap">
      <h1>The line, and who decides what</h1>
      <span class="chip" :class="{ live: source.live }">{{ source.text }}</span>
      <v-spacer />

      <div v-for="item in totals" :key="item.text" class="total">
        <strong>{{ item.value }}</strong> {{ item.text }}
      </div>

      <div class="controls d-flex align-center ga-1">
        <template v-if="recorded">
          <v-btn
            :aria-label="playing ? 'Pause' : 'Play'"
            :icon="playing ? 'mdi-pause' : 'mdi-play'"
            size="small"
            :title="playing ? 'Pause' : 'Play'"
            variant="text"
            @click="playing = !playing"
          />

          <v-btn
            aria-label="From the start"
            icon="mdi-restart"
            size="small"
            title="From the start"
            variant="text"
            @click="restart"
          />

          <v-btn
            aria-label="Speed"
            size="small"
            title="How fast the recording runs"
            variant="text"
            @click="speed = speed === 4 ? 1 : speed * 2"
          >{{ speed }}×</v-btn>
        </template>

        <v-btn
          :prepend-icon="recorded ? 'mdi-access-point' : 'mdi-movie-open-play-outline'"
          size="small"
          :title="recorded ? 'Back to the line as it runs' : 'A batch the agents made in simulation, for when the line does not run'"
          variant="text"
          @click="recorded = !recorded"
        >{{ recorded ? 'Live' : 'Recorded batch' }}</v-btn>

        <v-btn
          :aria-label="full ? 'Leave the full screen' : 'Full screen'"
          :icon="full ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'"
          size="small"
          :title="full ? 'Leave the full screen' : 'Full screen'"
          variant="text"
          @click="toggleFull"
        />
      </div>
    </header>

    <div class="stage">
      <div class="table">
        <TableBoard
          aria-label="The table with its shuttles, and the modules round it"
          :geometry="view.geometry"
          :links="links"
          :modules="view.modules"
          :robots="view.robots"
          :shuttles="view.shuttles"
        />
      </div>

      <aside aria-live="polite">
        <section v-if="first" class="headline" :class="first.kind">
          <h2><v-icon :icon="ICONS[first.kind]" size="28" /> {{ first.title }}</h2>
          <p>{{ first.text }}</p>
          <OptionChart v-if="first.options && first.options.length > 1" :chosen="first.chosen" :options="first.options" />
        </section>

        <section v-else class="headline">
          <h2>Nothing has happened yet</h2>
          <p>As soon as the agents make a vial, this tells what they decide. A recorded batch can be shown meanwhile.</p>
        </section>

        <ol class="before">
          <li v-for="line in before" :key="`${line.time}${line.title}`" :class="line.kind">
            <v-icon :icon="ICONS[line.kind]" size="20" />
            <div><strong>{{ line.title }}</strong><span>{{ line.text }}</span></div>
          </li>
        </ol>
      </aside>
    </div>

    <ul class="products">
      <li v-for="item in audience.products" :key="`${item.agent}${item.since}`" :class="[item.phase, { told: first?.product === item.agent }]">
        <div class="head">
          <span
            v-if="item.shuttle"
            class="shuttle"
            :style="{ background: shuttleColor(item.shuttle) }"
            :title="`On shuttle ${item.shuttle}`"
          >{{ item.shuttle }}</span>

          <strong>{{ item.name }}</strong>
          <span class="where">{{ whereabouts(item) }}</span>
        </div>

        <ol class="steps">
          <li v-for="stop in track(item)" :key="stop.key" :class="stop.at" :title="stop.title">{{ stop.by }}</li>
        </ol>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import type { BoardLink, BoardModule, BoardRobot, BoardShuttle } from '../components/TableBoard.vue'
  import type { Geometry } from '../useLine'
  import type { Entry, Headline, Product, Recording, Stop } from './audience'
  import TableBoard from '../components/TableBoard.vue'
  import { boardShuttles, layoutGeometry, parseLayout, shuttleColor } from '../live'
  import { LAB_ROBOTS } from '../robots'
  import OptionChart from '../story/OptionChart.vue'
  import { useAgents } from '../useAgents'
  import { useBoard } from '../useBoard'
  import { useTable } from '../useTable'
  import { nothingYet, recordedModules, recordedShuttles, shownName, told, underWay, whereabouts } from './audience'

  /** One screen for people who look on: the table as it runs, each vial with its steps, and what the agents decide in
   * plain words. Live from the agents' trace, or a recorded batch when the line does not run. */

  const ICONS: Record<Headline['kind'], string> = {
    choice: 'mdi-source-branch', fault: 'mdi-alert-octagon-outline', back: 'mdi-check-circle-outline', reject: 'mdi-close-circle-outline', finished: 'mdi-check', skill: 'mdi-tools',
  }
  /** How long a choice's lines stay on the table, s. */
  const SHOWN = 6

  const { resources, connected: agents, onLine } = useAgents()
  const { message, layout, fresh } = useTable()
  const { shape, board } = useBoard(layout)

  // Live ------------------------------------------------------------------------------------------------------------
  const live = shallowRef(nothingYet())
  onLine(line => {
    if (line.entry && line.key.includes('/trace/')) {
      live.value = told(live.value, line.entry as Entry)
    }
  })
  const wall = ref(Date.now() / 1000)

  // The recorded batch ------------------------------------------------------------------------------------------------
  const recorded = ref(false)
  const recording = shallowRef<Recording>()
  const playing = ref(true)
  const speed = ref(1)
  const t = ref(0)
  const replay = shallowRef(nothingYet())
  let next = 0

  function restart () {
    t.value = 0
    next = 0
    replay.value = nothingYet()
    playing.value = true
  }

  watch(recorded, async on => {
    if (on) {
      recording.value ??= (await import('./recording.json')).default as unknown as Recording
      restart()
    }
  })

  let last = performance.now()
  const TICK_MS = 100
  const timer = setInterval(() => {
    const passed = (performance.now() - last) / 1000
    last = performance.now()
    wall.value = Date.now() / 1000
    if (!recorded.value || !recording.value || !playing.value) {
      return
    }
    // (a hidden tab's timer sleeps: the recording waits for it)
    t.value = Math.min(t.value + Math.min(passed, 1) * speed.value, recording.value.end)
    const { entries } = recording.value
    let state = replay.value
    while (next < entries.length && entries[next]!.time <= t.value) {
      state = told(state, entries[next++]!)
    }
    replay.value = state
    playing.value = t.value < recording.value.end
  }, TICK_MS)
  onBeforeUnmount(() => clearInterval(timer))

  // What is shown ---------------------------------------------------------------------------------------------------------
  const shown = computed(() => recorded.value ? recording.value : undefined)
  const audience = computed(() => shown.value ? replay.value : live.value)
  /** What stands large: the last thing decided or gone wrong; that a vial is finished is told below it. */
  const first = computed(() => audience.value.headlines.find(line => line.kind !== 'finished'))
  const before = computed(() => audience.value.headlines.filter(line => line !== first.value).slice(0, 6))
  const now = computed(() => shown.value ? t.value : wall.value)
  const recordedLayout = computed(() => shown.value ? parseLayout(JSON.stringify(shown.value.table)) : undefined)

  const view = computed((): { geometry: Geometry, modules: BoardModule[], robots: BoardRobot[], shuttles: BoardShuttle[] } => {
    if (shown.value && recordedLayout.value) {
      return {
        geometry: layoutGeometry(recordedLayout.value),
        modules: recordedModules(shown.value, recordedLayout.value, audience.value),
        robots: LAB_ROBOTS.filter(robot => robot.role !== 'Reject').map(robot => ({ ...robot, module: undefined })),
        shuttles: recordedShuttles(shown.value, audience.value, t.value),
      }
    }
    const shuttles = boardShuttles(message.value).map(item => ({ ...item, ...(item.product ? { product: shownName(item.product) } : {}), ...(fresh.value ? {} : { color: '#9e9e9e' }) }))
    return { geometry: shape.value.geometry, modules: board.value.modules, robots: board.value.robots, shuttles }
  })

  /** From the vial that chose last to the modules it weighed, for a moment. */
  const links = computed<BoardLink[]>(() => {
    const line = first.value
    const at = audience.value.products.find(item => item.agent === line?.product)?.shuttle
    const shuttle = view.value.shuttles.find(item => item.number === at)
    if (line?.kind !== 'choice' || !line.agents || !shuttle || now.value - line.time > SHOWN) {
      return []
    }
    return line.agents.flatMap(agent => {
      const station = shown.value ? shown.value.stations[agent] : resources.value[agent]?.station
      return station ? [{ from: [shuttle.x, shuttle.y] as [number, number], to: [station[0]!, station[1]!] as [number, number], kind: agent === line.winner ? 'booking' as const : 'quote' as const }] : []
    })
  })

  const source = computed(() => {
    if (shown.value) {
      return { live: false, text: 'Recorded: made by the agents in simulation' }
    }
    return agents.value && fresh.value ? { live: true, text: 'Live' } : { live: false, text: agents.value ? 'The table does not say where its shuttles are' : 'No connection to the agents' }
  })

  const totals = computed(() => [
    { value: underWay(audience.value), text: 'on the table' },
    { value: audience.value.good, text: 'good' },
    { value: audience.value.rejected, text: 'rejected' },
  ])

  /** A vial's steps, those done, the one it is at and those it plans, each by the module that does it. */
  function track (item: Product) {
    const stops = (list: Stop[], at: string, title: string) => list.map((stop, i) => ({ key: `${at}${i}`, at, by: stop.by, title: `${stop.step}: ${title} ${stop.by}` }))
    const good = item.phase === 'rejected' ? item.done.slice(0, -1) : item.done
    return [...stops(good, 'done', 'done by'), ...stops(item.done.slice(good.length), 'failed', 'not passed at'), ...stops(item.now ? [item.now] : [], 'now', 'at'), ...stops(item.ahead, 'ahead', 'planned at')]
  }

  // Full screen ---------------------------------------------------------------------------------------------------------
  const screen = useTemplateRef<HTMLElement>('screen')
  const full = ref(false)
  function look () {
    full.value = document.fullscreenElement === screen.value && screen.value !== null
  }
  onMounted(() => document.addEventListener('fullscreenchange', look))
  onBeforeUnmount(() => document.removeEventListener('fullscreenchange', look))

  function toggleFull () {
    void (full.value ? document.exitFullscreen() : screen.value?.requestFullscreen())
  }
</script>

<style scoped>
.present { display: flex; flex-direction: column; gap: 14px; padding: 18px 24px; background: rgb(var(--v-theme-background)); color: rgb(var(--v-theme-on-background)); min-height: calc(100vh - 70px); }
.present.full { height: 100vh; min-height: 0; padding: 22px 32px; overflow: hidden; }
h1 { font-size: 26px; font-weight: 600; }
.full h1 { font-size: 32px; }
.chip { padding: 3px 12px; border-radius: 99px; font-size: 14px; background: rgba(var(--v-theme-on-surface), .09); }
.chip.live { background: #1b7f3b; color: #fff; }
.total { font-size: 17px; }
.total strong { font-size: 26px; }
.stage { display: grid; grid-template-columns: minmax(0, 11fr) minmax(320px, 9fr); gap: 24px; flex: 1; min-height: 0; }
.table { min-height: 0; display: flex; }
.table :deep(.table-board) { max-height: calc(100vh - 300px); }
.table :deep(.module-position), .table :deep(.robot-position) { display: none; }
.table :deep(.shuttle-product) { font-size: 26px; font-weight: 700; }
aside { display: flex; flex-direction: column; gap: 14px; min-height: 0; overflow: hidden; }
.headline { border-radius: 14px; padding: 18px 22px; background: rgb(var(--v-theme-surface)); border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.headline h2 { font-size: 27px; line-height: 1.2; font-weight: 650; }
.headline p { font-size: 18px; margin: 8px 0 10px; line-height: 1.4; }
.headline.fault h2, .headline.reject h2, .before .fault .v-icon, .before .reject .v-icon { color: rgb(var(--v-theme-error)); }
.headline.back h2, .before .back .v-icon, .before .finished .v-icon { color: rgb(var(--v-theme-success)); }
.before { list-style: none; padding: 0 6px; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
.before li { display: flex; gap: 12px; align-items: flex-start; }
.before strong { font-size: 17px; display: block; }
.before span { font-size: 15px; opacity: .75; }
.products { list-style: none; padding: 0; display: flex; gap: 12px; flex-wrap: wrap; }
.products > li { flex: 1 1 210px; max-width: 330px; border-radius: 12px; padding: 10px 14px; background: rgb(var(--v-theme-surface)); border: 2px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.products > li.told { border-color: #F07D2E; }
.products > li.good, .products > li.rejected { opacity: .72; }
.head { display: flex; align-items: center; gap: 8px; font-size: 16px; }
.where { margin-left: auto; font-size: 14px; opacity: .8; text-align: right; }
.good .where { color: rgb(var(--v-theme-success)); opacity: 1; font-weight: 600; }
.rejected .where { color: rgb(var(--v-theme-error)); opacity: 1; font-weight: 600; }
.shuttle { width: 24px; height: 24px; border-radius: 50%; color: #fff; font-size: 14px; font-weight: 700; display: grid; place-items: center; }
.steps { list-style: none; padding: 0; display: flex; gap: 5px; margin-top: 10px; min-height: 26px; }
.steps li { flex: 1 1 auto; min-width: 0; padding-top: 5px; border-top: 6px solid rgba(var(--v-theme-on-surface), .2); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.steps .done { border-color: rgb(var(--v-theme-success)); }
.steps .failed { border-color: rgb(var(--v-theme-error)); }
.steps .now { border-color: #F07D2E; font-weight: 700; }
.steps .ahead { opacity: .6; }
@media (max-width: 1000px) { .stage { grid-template-columns: 1fr; } }
</style>
