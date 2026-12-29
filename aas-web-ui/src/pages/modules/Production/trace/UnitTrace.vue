<template>
  <div class="unit-trace">
    <div class="d-flex align-center ga-3 flex-wrap mb-3">
      <v-icon :color="statusColor[view.status]" :icon="statusIcon[view.status] ?? 'mdi-help-circle'" />

      <div>
        <div class="text-title-medium">{{ shortName(view.task) }}</div>
        <div class="text-body-small text-medium-emphasis">{{ view.task }} · {{ view.tags.task_kind || 'production' }}<template v-if="view.tags.batch"> · batch {{ view.tags.batch }}</template> · {{ new Date(view.start).toLocaleString() }}</div>
      </div>

      <v-spacer />

      <div class="text-right">
        <div class="text-title-medium">{{ seconds((view.duration ?? 0) / 1000) }}</div>
        <div class="text-body-small text-medium-emphasis">lead time, {{ view.status }}<template v-if="view.plannedEnd !== undefined && view.end !== undefined"> · {{ endAgainstPlan }}</template></div>
      </div>

      <v-btn-toggle v-model="mode" density="compact" mandatory variant="outlined">
        <v-btn prepend-icon="mdi-chart-gantt" value="chart">Trace</v-btn>
        <v-btn prepend-icon="mdi-table" value="table">Table</v-btn>
      </v-btn-toggle>
    </div>

    <!-- Where the time went: one bar, its segments the phase groups, each named beside it. -->
    <div :aria-label="breakdownLabel" class="breakdown mb-1" role="img">
      <div
        v-for="part in breakdown"
        :key="part.group"
        :class="`seg seg-${part.group}`"
        :style="{ width: `${part.share * 100}%` }"
        :title="`${part.label}: ${seconds(part.ms / 1000)} (${Math.round(part.share * 100)} %)`"
      />
    </div>

    <div class="d-flex flex-wrap ga-4 mb-4 text-body-small">
      <span v-for="part in breakdown" :key="part.group" class="d-flex align-center ga-1">
        <span :class="`swatch seg-${part.group}`" />{{ part.label }} {{ seconds(part.ms / 1000) }} ({{ Math.round(part.share * 100) }} %)
      </span>
    </div>

    <template v-if="mode === 'chart'">
      <div class="gantt">
        <div class="axis">
          <div class="label-col" />

          <div class="plot">
            <span v-for="tick in ticks" :key="tick" class="tick" :style="{ left: `${x(origin + tick * 1000)}%` }">{{ tick }} s</span>
          </div>
        </div>

        <div
          v-for="row in rows"
          :key="row.id"
          class="row"
          :class="{ selected: selected === row.id }"
          role="button"
          tabindex="0"
          @click="selected = row.id"
          @keydown.enter="selected = row.id"
        >
          <div class="label-col">
            <span v-if="critical.has(row.id)" class="critical" title="On the critical path" />
            <v-icon v-if="row.status === 'failed'" color="error" icon="mdi-alert-octagon" size="14" />
            <span class="text-body-small text-truncate" :title="row.title">{{ row.label }}</span>
          </div>

          <div class="plot">
            <div
              v-if="row.planned"
              class="planned-bar"
              :style="{ left: `${x(row.planned.start)}%`, width: `max(2px, ${pw(row.planned)}%)` }"
              :title="plannedTitle(row.planned)"
            />

            <div
              v-if="row.span"
              class="node-bar"
              :class="{ failed: row.status === 'failed' }"
              :style="{ left: `${x(row.span.start)}%`, width: `${w(row.span)}%` }"
            />

            <div
              v-for="phase in row.phases"
              :key="phase.id"
              :class="`phase seg-${groupOf(phase.tags.phase)}`"
              :style="{ left: `${x(phase.start)}%`, width: `max(2px, ${w(phase)}%)` }"
              :title="`${phase.tags.phase}: ${seconds((phase.duration ?? 0) / 1000, 2)}${phase.fields.invocation ? `\n${phase.fields.invocation}` : ''}`"
            />

            <span
              v-for="check in row.checks"
              :key="check.id"
              class="check"
              :class="{ waited: (check.polls ?? 0) > 1, falsy: check.result === false }"
              :style="{ left: `${x(check.start)}%` }"
              :title="`${check.check}: ${check.result === false ? 'false' : 'true'}, ${check.polls ?? 1} polls, ${seconds((check.duration ?? 0) / 1000, 2)}`"
            />
          </div>
        </div>
      </div>

      <div class="d-flex flex-wrap ga-4 mt-2 text-body-small text-medium-emphasis">
        <span class="d-flex align-center ga-1"><span class="check legend" /> check (an outlined one waited, a hollow one was false)</span>
        <span class="d-flex align-center ga-1"><span class="critical legend" /> on the critical path</span>
        <span v-if="hasPlan" class="d-flex align-center ga-1"><span class="planned-bar legend" /> as the scheduler planned it</span>
        <span>Choose a row for its checks and evidence.</span>
      </div>
    </template>

    <v-table v-else density="compact">
      <thead><tr><th>Step</th><th>Status</th><th>Outcome</th><th v-for="group in phaseGroups" :key="group.group" class="text-right">{{ group.label }}</th><th class="text-right">Total</th><th v-if="hasPlan" class="text-right">Start vs plan</th><th v-if="hasPlan" class="text-right">Over assumed</th></tr></thead>

      <tbody>
        <tr v-for="row in rows" :key="row.id" @click="selected = row.id">
          <td>{{ row.label }}</td><td>{{ row.status }}</td><td>{{ row.outcome }}</td>
          <td v-for="group in phaseGroups" :key="group.group" class="text-right">{{ seconds(sum(row.phases, group.group) / 1000, 2) }}</td>
          <td class="text-right">{{ seconds((row.span?.duration ?? 0) / 1000, 2) }}</td>
          <td v-if="hasPlan" class="text-right">{{ signed(row.planned?.startDelayMs) }}</td>
          <td v-if="hasPlan" class="text-right">{{ signed(row.planned?.overrunMs) }}</td>
        </tr>
      </tbody>
    </v-table>

    <!-- The chosen step: why it waited, and what the store held when it checked. -->
    <v-card v-if="current" class="mt-4 pa-4">
      <div class="text-title-small mb-2">{{ current.label }}<span v-if="current.capability" class="text-medium-emphasis"> · {{ current.capability }}</span><span v-if="current.resource" class="text-medium-emphasis"> on {{ shortName(current.resource) }}</span></div>

      <div v-if="current.planned" class="mb-2 text-body-medium">
        <v-icon class="mr-1" icon="mdi-calendar-clock" size="16" />
        Planned at {{ seconds((current.planned.start - origin) / 1000) }}<template v-if="current.planned.resource"> on {{ shortName(current.planned.resource) }}</template>, {{ seconds((current.planned.assumedMs ?? current.planned.end - current.planned.start) / 1000) }} assumed, because: {{ reasonText(current.planned.reason) }}<template v-if="current.planned.startDelayMs !== undefined">; started {{ signed(current.planned.startDelayMs) }} against it<template v-if="current.planned.overrunMs !== undefined">, took {{ signed(current.planned.overrunMs) }} against the assumed duration</template></template>.
      </div>

      <div v-if="current.error" class="mb-2"><v-icon color="error" icon="mdi-alert-octagon" size="16" /> {{ current.error }}</div>

      <div v-for="cause in currentCauses" :key="`${cause.rib}${cause.start}`" class="mb-1 text-body-medium">
        <strong>{{ seconds(cause.seconds) }}</strong>
        {{ cause.bone }}: {{ cause.rib }} – {{ cause.detail }}
        <v-btn
          v-if="cause.holder"
          class="ml-1"
          density="compact"
          size="small"
          variant="text"
          @click="$emit('open-task', cause.holder)"
        >open {{ shortName(cause.holder) }}</v-btn>
      </div>

      <!-- What the device did: the DMP's log of each call, joined on the task's Session (D50). -->
      <v-table v-if="currentDevice.length > 0" class="mb-2" density="compact">
        <thead><tr><th>Device call</th><th>Outcome</th><th class="text-right">Device time</th><th>Logged at</th><th>Sent and answered</th></tr></thead>

        <tbody>
          <tr v-for="call in currentDevice" :key="`${call.skill}${call.time}`">
            <td>{{ call.skill }}</td>
            <td>{{ call.outcome ?? '' }}</td>
            <td class="text-right">{{ call.durationMs === undefined ? '' : seconds(call.durationMs / 1000, 2) }}</td>
            <td>{{ new Date(call.time).toLocaleTimeString() }}</td>
            <td class="text-body-small">{{ operationFields(call.fields) }}</td>
          </tr>
        </tbody>
      </v-table>

      <div v-if="current.checks.length === 0" class="text-body-small text-medium-emphasis">No checks recorded in this step.</div>

      <v-expansion-panels class="mt-2" variant="accordion">
        <v-expansion-panel v-for="check in current.checks" :key="check.id">
          <v-expansion-panel-title>
            <v-icon class="mr-2" :color="check.result === false ? 'error' : 'success'" :icon="check.result === false ? 'mdi-close-circle' : 'mdi-check-circle'" size="16" />
            {{ check.check }} · {{ check.result === false ? 'false' : 'true' }} · {{ check.polls ?? 1 }} {{ (check.polls ?? 1) === 1 ? 'poll' : 'polls' }} · {{ seconds((check.duration ?? 0) / 1000, 2) }}
          </v-expansion-panel-title>

          <v-expansion-panel-text>
            <pre class="query">{{ check.fields.query }}</pre>

            <v-table v-if="check.evidence.length > 0" density="compact">
              <thead><tr><th>Subject</th><th>Variable</th><th>Value</th><th>Written by</th><th>Source</th><th>At</th></tr></thead>

              <tbody>
                <tr v-for="(row, i) in check.evidence" :key="i">
                  <td :title="row.subject">{{ shortName(row.subject) }}</td>
                  <td :title="row.property">{{ shortName(row.property) }}</td>

                  <td :title="String(row.value)">
                    <a v-if="isTask(row.value)" href="#" @click.prevent="$emit('open-task', String(row.value))">{{ shortName(String(row.value)) }}</a>
                    <template v-else>{{ typeof row.value === 'string' ? shortName(row.value) : row.value }}</template>
                  </td>

                  <td :title="row.writer">{{ shortName(row.writer) }}</td>
                  <td :title="row.source">{{ shortName(row.source) }}</td>
                  <td>{{ row.time ? new Date(row.time).toLocaleTimeString() : '' }}</td>
                </tr>
              </tbody>
            </v-table>

            <div v-else class="text-body-small text-medium-emphasis">No evidence: the check held, or the executor recorded none.</div>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card>
  </div>
</template>

<script setup lang="ts">
  import type { Check, PhaseGroup, Planned, Span, TaskView } from './trace'
  import { groupOf, phaseGroups, seconds, shortName, statusColor, statusIcon } from './trace'

  const props = defineProps<{ view: TaskView, tasks: string[] }>()
  defineEmits<{ 'open-task': [task: string] }>()
  const mode = ref<'chart' | 'table'>('chart')
  const selected = ref('')

  interface Row { id: string, label: string, title: string, span?: Span, phases: Span[], checks: Check[], status: string, outcome: string, capability: string, resource: string, error: string, planned?: Planned }
  const rows = computed<Row[]>(() => {
    const out: Row[] = props.view.nodes.map(node => ({
      id: node.id, label: node.node, title: `${node.node}\n${node.tags.capability ?? ''}`, span: node, phases: node.phases, checks: node.checks,
      status: String(node.fields.status ?? 'running'), outcome: String(node.fields.outcome ?? ''), capability: shortName(node.tags.capability),
      resource: node.tags.resource ?? '', error: [node.fields.error, node.fields.message].filter(Boolean).join(': '), planned: node.planned,
    }))
    // What the schedule planned and the task never ran: a branch not taken, or steps after a failure.
    for (const plan of props.view.unrun ?? []) {
      out.push({ id: `planned:${plan.node}`, label: plan.node, title: `${plan.node}: planned, not run`, phases: [], checks: [], status: 'not run', outcome: '', capability: '', resource: plan.resource ?? '', error: '', planned: plan })
    }
    const loose = props.view.loose
    if (loose.phases.length > 0 || loose.checks.length > 0) {
      out.push({ id: 'loose', label: 'outside a step', title: 'Phases and checks recorded outside a Step node', phases: loose.phases, checks: loose.checks, status: '', outcome: '', capability: '', resource: '', error: '' })
    }
    return out
  })
  watch(() => props.view.task, () => {
    // Open the step that waited longest, the usual question.
    const longest = props.view.causes.filter(cause => cause.node).toSorted((a, b) => b.seconds - a.seconds)[0]
    selected.value = rows.value.find(row => row.label === longest?.node)?.id ?? rows.value[0]?.id ?? ''
  }, { immediate: true })
  const current = computed(() => rows.value.find(row => row.id === selected.value))
  const currentDevice = computed(() => (current.value?.phases ?? []).flatMap(phase => phase.device ?? []))
  function operationFields (fields: Record<string, unknown>) {
    return Object.entries(fields)
      .filter(([key]) => key.startsWith('Operation.'))
      .map(([key, value]) => `${key.slice('Operation.'.length)} = ${typeof value === 'string' ? shortName(value) : value}`)
      .join(', ')
  }
  const currentCauses = computed(() => props.view.causes.filter(cause => cause.seconds > 0.05 && (cause.node ?? '') === (current.value?.id === 'loose' ? '' : current.value?.label) && cause.bone !== 'Method'))
  const critical = computed(() => new Set(props.view.critical))
  const known = computed(() => new Set(props.tasks))
  const isTask = (value: unknown) => typeof value === 'string' && known.value.has(value)

  const hasPlan = computed(() => props.view.nodes.some(node => node.planned) || (props.view.unrun ?? []).length > 0)
  const plans = computed(() => [...props.view.nodes.flatMap(node => node.planned ?? []), ...(props.view.unrun ?? [])])
  // The axis covers the run and what was planned for it.
  const origin = computed(() => Math.min(props.view.start, ...plans.value.map(plan => plan.start)))
  const end = computed(() => Math.max(props.view.end ?? props.view.start + (props.view.duration ?? 0), ...plans.value.map(plan => plan.end)))
  const total = computed(() => Math.max(1, end.value - origin.value))
  const x = (time: number) => ((time - origin.value) / total.value) * 100
  const pw = (plan: Planned) => Math.max(0, ((plan.end - plan.start) / total.value) * 100)
  const signed = (ms: number | undefined) => ms === undefined ? '' : `${ms > 0 ? '+' : (ms < 0 ? '−' : '±')}${seconds(Math.abs(ms) / 1000, 1)}`
  // The scheduler's reason names leaves by path and tasks and instances by IRI: their last segments read better.
  const reasonText = (reason: string) => reason ? reason.split(' ').map(word => /[/#]/.test(word) ? shortName(word) : word).join(' ') : 'no reason given'
  const plannedTitle = (plan: Planned) => `planned ${seconds((plan.end - plan.start) / 1000, 2)}${plan.resource ? ` on ${shortName(plan.resource)}` : ''}: ${reasonText(plan.reason)}`
  const endAgainstPlan = computed(() => `${signed((props.view.end ?? 0) - (props.view.plannedEnd ?? 0))} against the plan`)
  const w = (span: Span) => Math.max(0, (((span.end ?? end.value) - span.start) / total.value) * 100)
  const ticks = computed(() => {
    const s = total.value / 1000, step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(item => s / item <= 8) ?? 1200
    return Array.from({ length: Math.floor(s / step) + 1 }, (_, i) => Number((i * step).toFixed(1)))
  })
  const sum = (phases: Span[], group: PhaseGroup) => phases.filter(phase => groupOf(phase.tags.phase) === group).reduce((a, phase) => a + (phase.duration ?? 0), 0)
  const breakdown = computed(() => {
    const totals: Record<PhaseGroup, number> = { device: 0, waiting: 0, observing: 0, controller: 0 }
    for (const [phase, ms] of Object.entries(props.view.breakdown)) {
      totals[groupOf(phase)] += ms
    }
    const all = Object.values(totals).reduce((a, b) => a + b, 0) || 1
    return phaseGroups.map(group => ({ ...group, ms: totals[group.group], share: totals[group.group] / all })).filter(part => part.ms > 0)
  })
  const breakdownLabel = computed(() => breakdown.value.map(part => `${part.label} ${Math.round(part.share * 100)} %`).join(', '))
</script>

<style scoped>
.unit-trace {
  --seg-device: #257de0;
  --seg-waiting: #f47230;
  --seg-observing: #00b894;
  --seg-controller: #b5b5b5;
  --critical: #191919;
}
:global(.v-theme--dark) .unit-trace {
  --seg-device: #338ced;
  --seg-waiting: #e76624;
  --seg-observing: #00a888;
  --seg-controller: #6b6b6b;
  --critical: #efefef;
}
.seg-device { background: var(--seg-device); }
.seg-waiting { background: var(--seg-waiting); }
.seg-observing { background: var(--seg-observing); }
.seg-controller { background: var(--seg-controller); }
.breakdown { display: flex; gap: 2px; height: 14px; }
.breakdown .seg { height: 100%; min-width: 2px; }
.breakdown .seg:first-child { border-radius: 4px 0 0 4px; }
.breakdown .seg:last-child { border-radius: 0 4px 4px 0; }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 2px; }
.gantt { font-variant-numeric: tabular-nums; }
.axis, .row { display: grid; grid-template-columns: 200px 1fr; align-items: center; }
.axis .plot { position: relative; height: 18px; }
.tick { position: absolute; transform: translateX(-50%); font-size: 11px; color: rgb(var(--v-theme-on-surface), 0.6); }
.row { min-height: 30px; cursor: pointer; border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.row:hover, .row.selected { background: rgba(var(--v-theme-on-surface), 0.05); }
.label-col { display: flex; align-items: center; gap: 4px; padding-right: 8px; overflow: hidden; }
.row .plot { position: relative; height: 30px; }
.node-bar { position: absolute; top: 6px; height: 18px; border: 1px solid rgba(var(--v-theme-on-surface), 0.35); border-radius: 4px; }
.planned-bar { position: absolute; top: 3px; height: 24px; border-radius: 4px; border: 1px dashed rgba(var(--v-theme-on-surface), 0.45); background: repeating-linear-gradient(135deg, rgba(var(--v-theme-on-surface), 0.08) 0 4px, transparent 4px 8px); }
.planned-bar.legend { position: static; display: inline-block; width: 18px; height: 12px; }
.node-bar.failed { border: 2px solid rgb(var(--v-theme-error)); }
.phase { position: absolute; top: 9px; height: 12px; border-radius: 2px; box-shadow: 0 0 0 1px rgb(var(--v-theme-surface)); }
.check { position: absolute; top: 2px; width: 8px; height: 8px; margin-left: -4px; transform: rotate(45deg); background: rgb(var(--v-theme-on-surface)); box-shadow: 0 0 0 2px rgb(var(--v-theme-surface)); }
.check.waited { background: var(--seg-waiting); }
.check.falsy { background: rgb(var(--v-theme-surface)); border: 2px solid rgb(var(--v-theme-error)); }
.check.legend { position: static; margin: 0 4px; }
.critical { display: inline-block; width: 3px; height: 18px; border-radius: 2px; background: var(--critical); }
.critical.legend { height: 12px; }
.query { white-space: pre-wrap; word-break: break-all; font-size: 12px; max-height: 160px; overflow: auto; margin-bottom: 8px; opacity: 0.8; }
</style>
