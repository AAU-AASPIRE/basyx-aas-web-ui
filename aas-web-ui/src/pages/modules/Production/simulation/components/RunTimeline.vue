<template>
  <div ref="host" class="timeline">
    <svg
      v-if="log"
      aria-label="What each module does over the run"
      :height="rows.length * ROW + 20"
      role="img"
      :width="width"
      @click="jump"
    >
      <rect class="ground" :height="rows.length * ROW + 20" :width="width" />

      <g v-for="tick in ticks" :key="tick">
        <line
          class="grid"
          :x1="x(tick)"
          :x2="x(tick)"
          y1="0"
          :y2="rows.length * ROW"
        />

        <text class="soft" text-anchor="middle" :x="x(tick)" :y="rows.length * ROW + 14">{{ tick }} s</text>
      </g>

      <!-- Not drawn anew while only the time moves on. -->
      <g v-for="(row, i) in rows" :key="row.name" v-memo="[row, i, width, span]" :transform="`translate(0 ${i * ROW})`">
        <text x="0" y="14">{{ row.name }}</text>

        <g v-for="away in row.away" :key="away.t0">
          <title>{{ row.name }}: unplugged or not ready, {{ digits(away.t0, 1) }} to {{ digits(away.t1, 1) }} s{{ away.place ? `, then at ${away.place}` : '' }}</title>

          <rect
            class="away"
            :height="ROW - 5"
            rx="2"
            :width="Math.max(1.5, x(away.t1) - x(away.t0) - 1)"
            :x="x(away.t0)"
            y="2"
          />

          <text v-if="x(away.t1) - x(away.t0) > 60" class="gone" :x="(x(away.t0) + x(away.t1)) / 2" y="14">unplugged</text>
        </g>

        <g v-for="refill in row.refills" :key="refill.t0">
          <title>{{ row.name }}: {{ refill.by }} refills it, {{ digits(refill.t0, 1) }} to {{ digits(refill.t1, 1) }} s ({{ digits(refill.t1 - refill.t0, 1) }} s)</title>

          <rect
            class="refill"
            :height="ROW - 5"
            rx="2"
            :width="Math.max(1.5, x(refill.t1) - x(refill.t0) - 1)"
            :x="x(refill.t0)"
            y="2"
          />

          <text v-if="x(refill.t1) - x(refill.t0) > 32" class="refilled" :x="(x(refill.t0) + x(refill.t1)) / 2" y="14">refill</text>
        </g>

        <g v-for="step in row.steps" :key="`${step.unit} ${step.t0}`">
          <title>{{ row.name }}, vial {{ step.unit }}: {{ step.fault ? 'stopped for a fault, ' : step.cut ? 'broken off, ' : step.open ? 'under way, ' : '' }}{{ step.topUp ? `topped up (${step.topUp}), ` : '' }}{{ digits(step.t0, 1) }} to {{ digits(step.t1, 1) }} s ({{ digits(step.t1 - step.t0, 1) }} s){{ step.rejected ? ', NOK' : '' }}</title>

          <rect
            :class="step.fault || step.cut ? 'fault' : step.open ? 'step open' : 'step'"
            :height="ROW - 5"
            rx="2"
            :width="Math.max(1.5, x(step.t1) - x(step.t0) - 1)"
            :x="x(step.t0)"
            y="2"
          />

          <text v-if="x(step.t1) - x(step.t0) > 16" class="unit" :x="(x(step.t0) + x(step.t1)) / 2" y="14">{{ step.unit }}{{ step.topUp ? '+' : '' }}</text>
        </g>
      </g>

      <line
        class="now"
        :x1="x(time)"
        :x2="x(time)"
        y1="0"
        :y2="rows.length * ROW"
      />
    </svg>
  </div>
</template>

<script setup lang="ts">
  import type { Refill } from '../engine/run'
  import { RECIPE } from '../engine/config'
  import { digits } from '../format'
  import { placeOf } from '../live'
  import { useSimulation } from '../useSimulation'

  /** The run played, as a chart: a row for each module, a bar for each vial it works on. */
  const { log, live, growing, time, span: told, seek } = useSimulation()
  /** The chart of a run that grows is as long as whole minutes, for it not to shrink at every step. */
  const span = computed(() => live.running.value || (growing.value && !live.run.value) ? Math.ceil((told.value + 5) / 60) * 60 : told.value)
  const LEFT = 96
  const ROW = 20

  const host = useTemplateRef<HTMLElement>('host')
  const width = ref(600)
  let watcher: ResizeObserver | undefined
  onMounted(() => {
    watcher = new ResizeObserver(() => {
      width.value = Math.max(480, host.value?.clientWidth ?? 0)
    })
    watcher.observe(host.value!)
  })
  onBeforeUnmount(() => watcher?.disconnect())

  interface Bar { unit: number, t0: number, t1: number, fault?: boolean, cut?: boolean, open?: boolean, rejected?: boolean, topUp?: number }
  interface Away { t0: number, t1: number, place?: string }
  const rows = computed<{ name: string, steps: Bar[], away: Away[], refills: Refill[] }[]>(() => {
    if (!log.value) {
      return []
    }
    const { units, moduleSteps, refills = [] } = log.value
    const topUp = (unit: number, t0: number) => units[unit - 1]?.steps.find(step => step.kind === 'filling' && Math.abs(step.t0 - t0) < 1)?.topUp
    const handled = (what: 'loads' | 'unloads') => units.flatMap(unit => unit[what] ? [{ unit: unit.n, t0: unit[what][0], t1: unit[what][1] }] : [])
    return [
      { name: 'Loading', steps: handled('loads'), away: [], refills: [] },
      ...moduleSteps.toSorted((a, b) => RECIPE.indexOf(a.kind) - RECIPE.indexOf(b.kind)).map(({ id, kind, steps }) => ({
        name: id,
        away: awayOf(id),
        refills: refills.filter(({ at }) => at === id),
        steps: steps.map(step => ({ ...step, topUp: kind === 'filling' ? topUp(step.unit, step.t0) : undefined, rejected: kind === 'inspection' && units[step.unit - 1]?.rejected })),
      })),
      { name: 'Unloading', steps: handled('unloads'), away: [], refills: [] },
    ]
  })
  /** When a module could do nothing: from its unplugging, or its arrival, until it is on. */
  function awayOf (id: string): Away[] {
    const found: Away[] = []
    let since: Away | undefined
    for (const { t, state, id: of, dock } of log.value?.modules ?? []) {
      if (of === id && state !== 'on') {
        if (!since) {
          since = { t0: t, t1: told.value }
          found.push(since)
        }
      } else if (of === id && since) {
        since.t1 = t
        const kind = log.value!.moduleSteps.find(module => module.id === id)!.kind
        since.place = placeOf(kind, dock)
        since = undefined
      }
    }
    return found
  }
  const ticks = computed(() => {
    const step = [10, 20, 30, 60, 120, 300, 600, 1200].find(step => span.value / step <= Math.max(4, width.value / 90)) ?? 3600
    return Array.from({ length: Math.floor(span.value / step) + 1 }, (_, i) => i * step)
  })
  function x (t: number): number {
    return LEFT + t / (span.value || 1) * (width.value - LEFT - 14)
  }
  function jump (event: MouseEvent) {
    const { left } = (event.currentTarget as SVGElement).getBoundingClientRect()
    seek((event.clientX - left - LEFT) / (width.value - LEFT - 14) * span.value)
  }
</script>

<style scoped>
.timeline { overflow-x: auto; }
svg { display: block; cursor: pointer; }
text { font-size: 12px; fill: rgb(var(--v-theme-on-surface)); }
.ground { fill: transparent; }
.soft { font-size: 11px; fill: rgba(var(--v-theme-on-surface), .7); }
.grid { stroke: rgba(var(--v-theme-on-surface), .12); }
.step { fill: #2A918B; }
.open { opacity: .55; }
.fault { fill: #c23b2e; }
.refill { fill: #f2a600; }
.refilled { font-size: 11px; text-anchor: middle; fill: #1c2b33; pointer-events: none; }
.away { fill: rgba(var(--v-theme-on-surface), .06); stroke: rgba(var(--v-theme-on-surface), .45); stroke-dasharray: 3 3; }
.gone { font-size: 11px; text-anchor: middle; fill: rgba(var(--v-theme-on-surface), .75); pointer-events: none; }
.unit { font-size: 11px; text-anchor: middle; fill: #fff; pointer-events: none; }
.now { stroke: #F07D2E; stroke-width: 2; }
</style>
