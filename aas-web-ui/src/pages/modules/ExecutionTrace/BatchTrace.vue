<template>
  <div class="batch-trace">
    <!-- KPIs (ISO 22400-2), as tiles: the headline numbers, no chart. -->
    <div class="tiles mb-5">
      <v-card v-for="tile in tiles" :key="tile.label" class="pa-3">
        <div class="text-body-small text-medium-emphasis">{{ tile.label }}</div>
        <div class="text-headline-small">{{ tile.value }}</div>
        <div v-if="tile.note" class="text-body-small text-medium-emphasis">{{ tile.note }}</div>
      </v-card>
    </div>

    <v-row>
      <v-col cols="12" lg="7">
        <v-card class="pa-4">
          <div class="text-title-small">Fishbone of the lost time</div>
          <div class="text-body-small text-medium-emphasis mb-2">Every second outside a device's work, each cause on its bone by the fixed rule of plan 4.15; the ribs weighted by their seconds.</div>

          <svg :aria-label="`Fishbone: ${fishboneLabel}`" class="fishbone" role="img" :viewBox="`0 0 ${W} ${H}`">
            <line
              class="spine"
              :x1="20"
              :x2="W - 150"
              :y1="H / 2"
              :y2="H / 2"
            />

            <polygon class="spine-head" :points="`${W - 150},${H / 2 - 7} ${W - 136},${H / 2} ${W - 150},${H / 2 + 7}`" />
            <text class="head" :x="W - 130" :y="H / 2 - 4">Lost time</text>
            <text class="head-value" :x="W - 130" :y="H / 2 + 14">{{ seconds(lost) }}</text>

            <g v-for="bone in boneLayout" :key="bone.bone">
              <line
                class="bone"
                :x1="bone.x - 70"
                :x2="bone.x"
                :y1="bone.top ? 28 : H - 28"
                :y2="H / 2"
              />

              <text class="bone-label" :text-anchor="'middle'" :x="bone.x - 70" :y="bone.top ? 18 : H - 10">{{ bone.bone }} · {{ seconds(bone.seconds) }}</text>

              <g v-for="(rib, j) in bone.ribs" :key="rib.rib">
                <line
                  class="rib"
                  :stroke-width="1 + 4 * (rib.seconds / maxRib)"
                  :x1="ribX(bone, j) - RIB"
                  :x2="ribX(bone, j)"
                  :y1="ribY(bone, j)"
                  :y2="ribY(bone, j)"
                />

                <text class="rib-label" text-anchor="end" :x="ribX(bone, j) - 10" :y="ribY(bone, j) - 5">
                  <title>{{ rib.rib }}: {{ seconds(rib.seconds) }}, {{ rib.incidents.length }} {{ rib.incidents.length === 1 ? 'incident' : 'incidents' }}</title>
                  {{ truncate(rib.rib) }} · {{ ribValue(rib) }}
                </text>
              </g>

              <text
                v-if="bone.more > 0"
                class="rib-label muted"
                text-anchor="end"
                :x="ribX(bone, bone.ribs.length) - 10"
                :y="ribY(bone, bone.ribs.length) - 5"
              >+{{ bone.more }} more in the Pareto</text>
            </g>
          </svg>
        </v-card>
      </v-col>

      <v-col cols="12" lg="5">
        <v-card class="pa-4">
          <div class="text-title-small">Pareto of the causes</div>
          <div class="text-body-small text-medium-emphasis mb-3">Choose one for its incidents.</div>

          <div
            v-for="rib in pareto"
            :key="`${rib.bone}${rib.rib}`"
            class="pareto-row"
            role="button"
            tabindex="0"
            @click="rib.open = !rib.open"
            @keydown.enter="rib.open = !rib.open"
          >
            <div class="d-flex justify-space-between text-body-small"><span>{{ rib.rib }} <span class="text-medium-emphasis">({{ rib.bone }}, {{ rib.incidents.length }})</span></span><span>{{ ribValue(rib) }}</span></div>
            <div class="track"><div class="bar" :style="{ width: `${(rib.seconds / maxRib) * 100}%` }" /></div>

            <div v-if="rib.open" class="incidents text-body-small">
              <div v-for="incident in rib.incidents.slice(0, 20)" :key="`${incident.task}${incident.start}`">
                <a href="#" @click.prevent.stop="$emit('open-task', incident.task)">{{ shortName(incident.task) }}</a>
                · {{ incident.node || '–' }} · {{ seconds(incident.seconds, 2) }} · {{ incident.detail }}
              </div>
            </div>
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-card class="pa-4 mt-4">
      <div class="d-flex align-center ga-3 flex-wrap">
        <div class="text-title-small">{{ chart === 'unit' ? 'Units over time' : 'Resource occupancy' }}</div>
        <v-spacer />

        <v-btn-toggle
          v-model="chart"
          density="compact"
          divided
          mandatory
          variant="outlined"
        >
          <v-btn prepend-icon="mdi-package-variant-closed" size="small" value="unit">By unit</v-btn>
          <v-btn prepend-icon="mdi-robot-industrial" size="small" value="resource">By resource</v-btn>
        </v-btn-toggle>
      </div>

      <div class="text-body-small text-medium-emphasis mb-2">
        <template v-if="chart === 'unit'">A row per unit, in the order they started: its steps coloured by capability, where it waited for a resource (hatched), and behind them the scheduler's plan (dashed). Click a row to open the unit.</template>
        <template v-else>A lane per resource: the steps that used it, and the tasks that waited for it (hatched), each labelled with its task.</template>
      </div>

      <div v-if="chart === 'unit'" class="lanes">
        <div class="lane axis"><div /><div class="plot"><span v-for="tick in ticks" :key="tick" class="tick" :style="{ left: `${lx(first + tick * 1000)}%` }">{{ tick }} s</span></div></div>

        <div
          v-for="row in unitRows"
          :key="row.task"
          class="lane unit-row"
          role="button"
          @click="$emit('open-task', row.task)"
        >
          <div class="d-flex align-center ga-1 text-body-small text-truncate" :title="row.task">
            <v-icon :color="statusColorOf(row.status)" :icon="statusIconOf(row.status)" size="14" />{{ row.label }}
          </div>

          <div class="plot">
            <div
              v-for="(plan, i) in row.plans"
              :key="`p${i}`"
              class="unit-plan"
              :style="{ left: `${lx(plan.start)}%`, width: `max(2px, ${((plan.end - plan.start) / spanMs) * 100}%)` }"
              :title="`planned · ${plan.node} · ${seconds((plan.end - plan.start) / 1000, 2)}${plan.reason ? ` · ${plan.reason}` : ''}`"
            />

            <div
              v-for="(wait, i) in row.waits"
              :key="`w${i}`"
              class="lane-bar wait"
              :style="{ left: `${lx(wait.start)}%`, width: `max(2px, ${((wait.end - wait.start) / spanMs) * 100}%)` }"
              :title="`waiting${wait.resource ? ` for ${shortName(wait.resource)}` : ''} · ${wait.node} · ${seconds((wait.end - wait.start) / 1000, 2)}`"
            />

            <div
              v-for="(step, i) in row.steps"
              :key="`s${i}`"
              class="lane-bar step"
              :class="{ failed: step.status === 'failed' }"
              :style="{ left: `${lx(step.start)}%`, width: `max(2px, ${((step.end - step.start) / spanMs) * 100}%)`, background: colourOf(step.capability) }"
              :title="`${step.node} · ${step.status}${step.resource ? ` · ${shortName(step.resource)}` : ''} · ${seconds((step.end - step.start) / 1000, 2)}`"
            ><span class="lane-text">{{ step.name }}</span></div>
          </div>
        </div>
      </div>

      <div v-if="chart === 'unit'" class="d-flex flex-wrap ga-4 mt-2 text-body-small text-medium-emphasis">
        <span v-for="capability in capabilities" :key="capability" class="d-flex align-center ga-1"><span class="swatch" :style="{ background: colourOf(capability) }" /> {{ capability }}</span>
        <span class="d-flex align-center ga-1"><span class="swatch wait" /> waiting for a resource</span>
        <span v-if="unitRows.some(row => row.plans.length)" class="d-flex align-center ga-1"><span class="swatch plan" /> as the scheduler planned it</span>
      </div>

      <div v-else class="lanes">
        <div class="lane axis"><div /><div class="plot"><span v-for="tick in ticks" :key="tick" class="tick" :style="{ left: `${lx(first + tick * 1000)}%` }">{{ tick }} s</span></div></div>

        <template v-for="lane in lanes" :key="lane.resource">
          <div v-for="(row, r) in lane.rows" :key="`${lane.resource}${r}`" class="lane" :class="{ first: r === 0 }">
            <div class="text-body-small text-truncate" :title="lane.resource">{{ r === 0 ? shortName(lane.resource) : '' }}</div>

            <div class="plot">
              <div
                v-for="(bar, i) in row"
                :key="i"
                class="lane-bar"
                :class="bar.kind"
                role="button"
                :style="{ left: `${lx(bar.start)}%`, width: `max(2px, ${((bar.end - bar.start) / spanMs) * 100}%)` }"
                :title="`${shortName(bar.task)} · ${bar.node} · ${bar.kind === 'wait' ? 'waiting' : bar.status} · ${seconds((bar.end - bar.start) / 1000, 2)}`"
                @click="$emit('open-task', bar.task)"
              ><span class="lane-text">{{ shortName(bar.task) }}</span></div>
            </div>
          </div>
        </template>
      </div>

      <div v-if="chart === 'resource'" class="d-flex ga-4 mt-2 text-body-small text-medium-emphasis">
        <span class="d-flex align-center ga-1"><span class="swatch use" /> in use by a task's step</span>
        <span class="d-flex align-center ga-1"><span class="swatch wait" /> a task waiting for it</span>
      </div>
    </v-card>

    <v-row class="mt-1">
      <v-col cols="12" md="6">
        <v-card class="pa-4">
          <div class="text-title-small mb-2">Steps</div>

          <v-table density="compact">
            <thead><tr><th>Step</th><th class="text-right">Runs</th><th class="text-right">Failed</th><th class="text-right">Mean</th></tr></thead>
            <tbody><tr v-for="node in view.nodes" :key="node.node"><td>{{ node.node }}</td><td class="text-right">{{ node.count }}</td><td class="text-right">{{ node.failed }}</td><td class="text-right">{{ seconds(node.meanSeconds, 2) }}</td></tr></tbody>
          </v-table>
        </v-card>
      </v-col>

      <v-col cols="12" md="6">
        <v-card class="pa-4">
          <div class="text-title-small mb-2">Resources</div>

          <v-table density="compact">
            <thead><tr><th>Resource</th><th class="text-right">Busy</th><th class="text-right">Occupation</th><th class="text-right">Setup</th></tr></thead>
            <tbody><tr v-for="resource in view.resources" :key="resource.resource"><td :title="resource.resource">{{ shortName(resource.resource) }}</td><td class="text-right">{{ seconds(resource.busySeconds) }}</td><td class="text-right">{{ percent(resource.occupation) }}</td><td class="text-right">{{ seconds(resource.setupSeconds) }}</td></tr></tbody>
          </v-table>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<script setup lang="ts">
  import type { BatchView } from './trace'
  import { seconds, shortName, statusColor, statusIcon } from './trace'

  const props = defineProps<{ view: BatchView }>()
  defineEmits<{ 'open-task': [task: string] }>()
  const percent = (value: number | undefined) => value === undefined ? '–' : `${Math.round(value * 100)} %`
  const k = computed(() => props.view.kpis)
  const tiles = computed(() => [
    { label: 'Units', value: `${k.value.succeeded ?? 0} / ${k.value.units ?? 0}`, note: `succeeded${k.value.failed ? `, ${k.value.failed} failed` : ''}${k.value.halted ? `, ${k.value.halted} halted` : ''}${k.value.running ? `, ${k.value.running} running` : ''}` },
    { label: 'First-pass yield', value: percent(k.value.firstPassYield), note: '' },
    { label: 'Lead time', value: seconds(k.value.leadTimeMedian), note: `median; mean ${seconds(k.value.leadTimeMean)}, max ${seconds(k.value.leadTimeMax)}` },
    { label: 'Throughput', value: k.value.throughputPerHour === undefined ? '–' : `${k.value.throughputPerHour.toFixed(1)} /h`, note: `over ${seconds(k.value.batchSeconds)}` },
    { label: 'Waiting share', value: percent(k.value.waitingShare), note: 'of the units\' time' },
    { label: 'WIP', value: k.value.wipMean === undefined ? '–' : k.value.wipMean.toFixed(1), note: `mean; max ${k.value.wipMax ?? 0}` },
    // Against the scheduler's plan (exec_solve, exec_planned), where it wrote one.
    ...(props.view.solves?.length
      ? [
        { label: 'Schedule adherence', value: percent(k.value.scheduleAdherence), note: `steps started within 1 s of plan; mean delay ${seconds(k.value.startDelayMeanSeconds)}, max ${seconds(k.value.startDelayMaxSeconds)}` },
        { label: 'Makespan', value: seconds(k.value.batchSeconds), note: `planned ${seconds(k.value.plannedMakespanSeconds)}` },
        { label: 'Scheduler', value: props.view.solves.at(-1)!.status, note: solveNote(props.view.solves.at(-1)!) },
      ]
      : []),
  ])
  function solveNote (solve: BatchView['solves'][number]) {
    const parts = [`${props.view.solves.length} ${props.view.solves.length === 1 ? 'solve' : 'solves'}`, `${seconds(solve.solveSeconds, 2)} to solve`]
    if (solve.n !== undefined) {
      parts.push(`N ${solve.n}`)
    }
    if (solve.conflicts.length > 0) {
      parts.push(solve.conflicts.join('; '))
    }
    return parts.join(', ')
  }

  // The fishbone: three bones above the spine, three below, at most four ribs each.
  const W = 960, H = 340, RIB = 190
  const lost = computed(() => props.view.pareto.reduce((a, rib) => a + rib.seconds, 0))
  const maxRib = computed(() => Math.max(0.001, ...props.view.pareto.map(rib => rib.seconds)))
  const boneLayout = computed(() => Object.entries(props.view.fishbone).map(([bone, ribs], i) => ({
    bone, ribs: ribs.slice(0, 4), more: Math.max(0, ribs.length - 4), seconds: ribs.reduce((a, rib) => a + rib.seconds, 0),
    top: i < 3, x: 290 + (i % 3) * 240,
  })))
  const ribY = (bone: { top: boolean }, j: number) => bone.top ? 50 + j * 26 : H - 50 - j * 26
  function ribX (bone: { x: number, top: boolean }, j: number) {
    // On the bone's slant: from its outer end (x - 70) toward the spine (x).
    const y = ribY(bone, j), outer = bone.top ? 28 : H - 28
    return bone.x - 70 + 70 * Math.abs(y - outer) / Math.abs(H / 2 - outer)
  }
  const truncate = (text: string) => text.length > 24 ? `${text.slice(0, 23)}…` : text
  const ribValue = (rib: { seconds: number, incidents: unknown[] }) => rib.seconds > 0 ? seconds(rib.seconds, rib.seconds < 0.1 ? 2 : 1) : `${rib.incidents.length}×`
  const fishboneLabel = computed(() => boneLayout.value.map(bone => `${bone.bone} ${seconds(bone.seconds)}`).join(', '))
  const pareto = ref<(BatchView['pareto'][number] & { open?: boolean })[]>([])
  watch(() => props.view, view => {
    pareto.value = view.pareto.slice(0, 12).map(rib => ({ ...rib, open: false }))
  }, { immediate: true })

  // The time axis: the tasks as they ran, and as the scheduler planned them.
  const plannedOf = (task: BatchView['tasks'][number]) => [...task.nodes.flatMap(node => node.planned ?? []), ...(task.unrun ?? [])]
  const first = computed(() => Math.min(...props.view.tasks.flatMap(task => [task.start, ...plannedOf(task).map(plan => plan.start)])))
  const last = computed(() => Math.max(...props.view.tasks.flatMap(task => [task.end ?? task.start, ...plannedOf(task).map(plan => plan.end)])))

  // By unit (a row per task) or by resource (a lane per resource).
  const chart = ref<'unit' | 'resource'>('unit')
  const leafName = (node: string) => node.replace(/^\d+ /, '')
  const unitRows = computed(() => {
    let units = 0
    return props.view.tasks.map(task => {
      const kind = task.tags.task_kind ?? 'production'
      const label = kind === 'production' ? `Unit ${units++}` : `${kind} ${shortName(task.task).slice(0, 8)}`
      return {
        task: task.task, status: task.status, label,
        steps: task.nodes.map(node => ({
          node: node.node, name: leafName(node.node), capability: node.tags.capability || leafName(node.node),
          resource: node.tags.resource, status: String(node.fields.status ?? 'running'),
          start: node.start, end: node.end ?? task.end ?? last.value,
        })),
        waits: task.causes.filter(cause => cause.resource && cause.seconds > 0)
          .map(cause => ({ node: cause.node ?? '', resource: cause.resource, start: cause.start, end: cause.start + cause.seconds * 1000 })),
        plans: plannedOf(task),
      }
    })
  })
  const capabilities = computed(() => [...new Set(unitRows.value.flatMap(row => row.steps.map(step => step.capability)))].toSorted())
  const PALETTE = ['#1f77b4', '#ff7f0e', '#2ca02c', '#9467bd', '#8c564b', '#e377c2', '#17becf', '#bcbd22', '#7f7f7f', '#d62728', '#393b79', '#637939']
  const colourOf = (capability: string) => PALETTE[Math.max(0, capabilities.value.indexOf(capability)) % PALETTE.length]
  const statusColorOf = (status: string) => statusColor[status] ?? 'grey'
  const statusIconOf = (status: string) => statusIcon[status] ?? 'mdi-circle-outline'

  // Resource lanes.
  const spanMs = computed(() => Math.max(1, last.value - first.value))
  const lx = (time: number) => ((time - first.value) / spanMs.value) * 100
  const ticks = computed(() => {
    const s = spanMs.value / 1000, step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find(item => s / item <= 10) ?? 7200
    return Array.from({ length: Math.floor(s / step) + 1 }, (_, i) => i * step)
  })
  type Bar = BatchView['lanes'][number]
  const lanes = computed(() => {
    const groups = new Map<string, Bar[]>()
    for (const bar of props.view.lanes) {
      groups.set(bar.resource, [...(groups.get(bar.resource) ?? []), bar])
    }
    return [...groups.entries()].map(([resource, bars]) => {
      // One bar per task's stay (its steps on the resource less than 2 s apart), then rows so that none overlap.
      const merged: Bar[] = []
      for (const bar of bars.toSorted((a, b) => a.kind.localeCompare(b.kind) || a.task.localeCompare(b.task) || a.start - b.start)) {
        const previous = merged.at(-1)
        if (previous && bar.kind === 'use' && previous.kind === 'use' && previous.task === bar.task && bar.start - previous.end < 2000) {
          previous.end = Math.max(previous.end, bar.end)
          previous.node = `${previous.node}, ${bar.node}`
          previous.status = bar.status === 'failed' ? 'failed' : previous.status
        } else {
          merged.push({ ...bar })
        }
      }
      const rows: Bar[][] = []
      for (const bar of merged.toSorted((a, b) => (a.kind === b.kind ? 0 : (a.kind === 'use' ? -1 : 1)) || a.start - b.start)) {
        const row = rows.find(items => items.at(-1)!.kind === bar.kind && items.at(-1)!.end <= bar.start)
        if (row) {
          row.push(bar)
        } else {
          rows.push([bar])
        }
      }
      return { resource, rows }
    })
  })
</script>

<style scoped>
.batch-trace {
  --use: #257de0;
  --wait: #f47230;
  --ink: #191919;
  --ink-2: #666666;
}
:global(.v-theme--dark) .batch-trace {
  --use: #338ced;
  --wait: #e76624;
  --ink: #efefef;
  --ink-2: #9c9c9c;
}
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 12px; font-variant-numeric: tabular-nums; }
.fishbone { width: 100%; height: auto; }
.spine { stroke: var(--ink); stroke-width: 3; }
.spine-head { fill: var(--ink); }
.bone { stroke: var(--ink-2); stroke-width: 2; }
.rib { stroke: var(--use); stroke-linecap: round; }
.head { font-size: 15px; font-weight: 600; fill: var(--ink); }
.head-value { font-size: 13px; fill: var(--ink-2); }
.bone-label { font-size: 13px; font-weight: 600; fill: var(--ink); }
.rib-label { font-size: 11px; fill: var(--ink); }
.rib-label.muted { fill: var(--ink-2); }
.pareto-row { padding: 4px 0; cursor: pointer; }
.track { height: 8px; }
.bar { height: 8px; min-width: 2px; background: var(--use); border-radius: 0 4px 4px 0; }
.incidents { padding: 6px 0 4px 8px; }
.lanes { font-variant-numeric: tabular-nums; }
.lane { display: grid; grid-template-columns: 160px 1fr; align-items: center; min-height: 26px; }
.lane.first { border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); padding-top: 2px; }
.lane .plot { position: relative; height: 26px; }
.lane.axis .plot { height: 18px; }
.tick { position: absolute; transform: translateX(-50%); font-size: 11px; color: var(--ink-2); }
.lane-bar { position: absolute; top: 3px; height: 20px; border-radius: 4px; overflow: hidden; cursor: pointer; box-shadow: 0 0 0 1px rgb(var(--v-theme-surface)); }
.lane-bar.use { background: var(--use); }
.lane-bar.wait { top: 7px; height: 12px; background: repeating-linear-gradient(45deg, var(--wait) 0 3px, transparent 3px 6px); border: 1px solid var(--wait); }
.lane-text { font-size: 11px; color: #fff; padding-left: 4px; white-space: nowrap; }
.lane-bar.wait .lane-text { display: none; }
.swatch { display: inline-block; width: 12px; height: 10px; border-radius: 2px; }
.swatch.use { background: var(--use); }
.swatch.wait { background: repeating-linear-gradient(45deg, var(--wait) 0 3px, transparent 3px 6px); border: 1px solid var(--wait); }
.swatch.plan { border: 1px dashed rgba(var(--v-theme-on-surface), 0.45); }
.unit-row { cursor: pointer; }
.unit-row:hover { background: rgba(var(--v-theme-on-surface), 0.04); }
.unit-plan { position: absolute; top: 2px; height: 22px; border-radius: 4px; border: 1px dashed rgba(var(--v-theme-on-surface), 0.45); background: repeating-linear-gradient(135deg, rgba(var(--v-theme-on-surface), 0.06) 0 4px, transparent 4px 8px); }
.lane-bar.step.failed { box-shadow: 0 0 0 2px rgb(var(--v-theme-error)); }
</style>
