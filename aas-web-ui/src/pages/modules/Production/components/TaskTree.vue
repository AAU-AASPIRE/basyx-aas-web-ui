<template>
  <div>
    <div class="top">
      <div class="box box--control"><b>→ Sequence</b><span>one {{ noun }}</span></div>

      <div class="top__row">
        <div class="top__child"><div class="box" :class="unit.began === undefined ? 'box--to-come' : 'box--ran'"><b>Admit the {{ noun }}</b><span>writes it into the state store</span></div></div>
        <div class="top__child top__child--open"><div class="box box--control"><b>⇉ Parallel: the graph</b><span>all {{ count }} branches at once; the first that fails ends it</span></div></div>
      </div>
    </div>

    <div ref="scroller" class="groups">
      <section
        v-for="group in shown"
        :key="group.key"
        :ref="element => columns.set(group.key, element as HTMLElement | null)"
        class="group"
        :class="{ 'group--skipped': group.state === 'skipped' }"
      >
        <h3 class="group__name" :class="{ 'group__name--now': group.key === active }">{{ group.label }}</h3>

        <div v-for="branch in group.branches" :key="branch.key" class="branch" :class="{ 'branch--skipped': branch.steps.every(step => step.state === 'skipped') }">
          <div class="when"><div v-for="line in branch.when" :key="line">{{ line }}</div></div>
          <div v-if="branch.steps.length > 1" class="box box--control box--line"><b>→ Sequence</b></div>

          <button
            v-for="step in branch.steps"
            :key="step.name"
            :aria-pressed="step.name === chosen"
            class="step"
            :class="[`step--${step.state.replace(' ', '-')}`, { 'step--chosen': step.name === chosen }]"
            :title="step.title"
            type="button"
            @click="emit('choose', step.name)"
          >
            <span class="step__name">{{ step.number }} {{ step.name }}</span>
            <span class="step__line"><span>{{ step.on && `on ${step.on}` }}</span><b>{{ step.time }}</b></span>
            <i v-if="step.notBefore.length > 0">ends no earlier than {{ step.notBefore.join(', ') }}</i>
          </button>
        </div>
      </section>
    </div>

    <div class="d-flex flex-wrap ga-4 mt-3 text-body-small text-medium-emphasis">
      <span v-for="item in LEGEND" :key="item.text" class="d-inline-flex align-center ga-1"><span class="swatch" :class="`step--${item.state}`" />{{ item.text }}</span>
      <span>15.8 + 10.7 s: it began 15.8 s after the {{ noun }}'s first step and took 10.7 s</span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import type { Group, Standing } from '../tree'
  import type { Unit, UnitsView } from '../units'
  import { groupState, standingOf } from '../tree'
  import { lasting, nounOf, short } from '../units'

  /** The behaviour tree of one task: its branches in groups, one column for each step of the process, live. */
  const props = defineProps<{ view: UnitsView, unit: Unit, groups: Group[], chosen?: string }>()
  const emit = defineEmits<{ choose: [step: string] }>()

  const LEGEND = [
    { state: 'ran', text: 'ran' },
    { state: 'runs', text: 'runs now' },
    { state: 'waits', text: 'waits' },
    { state: 'to-come', text: 'to come' },
    { state: 'skipped', text: 'on a branch it does not take' },
    { state: 'failed', text: 'failed or halted' },
  ]

  const noun = computed(() => nounOf(props.view))
  const count = computed(() => props.groups.reduce((sum, group) => sum + group.branches.length, 0))
  const standing = (step: string) => standingOf(props.view, props.unit, step)

  function timeOf ({ state, from, took }: Standing): string {
    if (state === 'runs' || state === 'waits') {
      return `${state} ${lasting(took ?? 0)}`
    }
    if (state === 'ran') {
      return from === undefined || took === undefined ? '' : `${from.toFixed(1)} + ${took.toFixed(1)} s`
    }
    return state === 'to come' ? '' : state
  }

  const shown = computed(() => props.groups.map(group => ({
    ...group,
    state: groupState(group, standing),
    branches: group.branches.map(branch => ({
      ...branch,
      steps: branch.steps.map(step => {
        const now = standing(step.name)
        const outcome = props.unit.outcomes[step.name]
        const on = short(props.unit.assigned[step.step.role ?? ''])
        return { ...step, state: now.state, time: timeOf(now), on, title: [`${step.number} ${step.name}`, on && `on ${on}`, outcome && `answered ${outcome}`, 'Click to see what is inside it'].filter(Boolean).join('\n') }
      }),
    })),
  })))

  // Where the task is now stays in sight.
  const active = computed(() => (shown.value.find(group => group.state === 'runs') ?? shown.value.find(group => group.state === 'waits'))?.key)
  const scroller = ref<HTMLElement>()
  const columns = new Map<string, HTMLElement | null>()
  watch([active, () => props.unit.task], async () => {
    await nextTick()
    const [box, column] = [scroller.value, columns.get(active.value ?? '')]
    if (box && column && (column.offsetLeft < box.scrollLeft || column.offsetLeft + column.offsetWidth > box.scrollLeft + box.clientWidth)) {
      box.scrollTo({ left: Math.max(0, column.offsetLeft - column.offsetWidth), behavior: 'smooth' })
    }
  }, { immediate: true })
</script>

<style scoped>
.top, .groups { --line: rgba(var(--v-theme-on-surface), 0.35); --control: 33, 96, 170; --decorator: 113, 65, 160; }
.v-theme--dark .top, .v-theme--dark .groups { --control: 120, 175, 235; --decorator: 190, 150, 230; }
.top { display: flex; flex-direction: column; align-items: center; }
.top__row { position: relative; display: grid; grid-template-columns: 1fr 1fr; padding-top: 10px; }
.top__row::before { content: ''; position: absolute; top: 0; left: 50%; height: 10px; border-left: 1.5px solid var(--line); }
.top__child { position: relative; padding: 10px 8px; }
.top__child::before { content: ''; position: absolute; top: 0; left: 50%; height: 10px; border-left: 1.5px solid var(--line); }
.top__child::after { content: ''; position: absolute; top: 0; right: 0; left: 50%; border-top: 1.5px solid var(--line); }
.top__child--open::after { right: 50%; left: 0; }
.top__child--open > .box::after { content: ''; position: absolute; bottom: 0; left: 50%; height: 10px; border-left: 1.5px solid var(--line); }
.box { display: flex; flex-direction: column; align-items: center; padding: 5px 16px; border: 1.5px solid; border-radius: 6px; font-size: 0.75rem; text-align: center; }
.box b { font-size: 0.8125rem; font-weight: 600; }
.box span { opacity: 0.75; }
.box--control { border-color: rgb(var(--control)); background: rgba(var(--control), 0.1); }
.box--control b { color: rgb(var(--control)); }
.box--line { align-items: flex-start; padding: 2px 10px; }

.groups { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(246px, 1fr); overflow-x: auto; padding-bottom: 8px; }
.group { border-top: 1.5px solid var(--line); padding-right: 10px; }
.group__name { margin: 0; padding: 6px 0 6px 12px; border-left: 1.5px solid var(--line); font-size: 0.9375rem; font-weight: 600; }
.group__name--now { color: rgb(var(--v-theme-info)); }
.group--skipped .group__name { opacity: 0.55; }
.branch { position: relative; display: flex; flex-direction: column; gap: 5px; padding: 0 0 12px 14px; border-left: 1.5px solid var(--line); }
.branch:last-child { border-left-color: transparent; }
.branch:last-child::after { content: ''; position: absolute; top: 0; left: -1.5px; height: 13px; border-left: 1.5px solid var(--line); }
.branch::before { content: ''; position: absolute; top: 12px; left: 0; width: 14px; border-top: 1.5px solid var(--line); }
.when { padding: 3px 10px; border: 1.5px solid rgba(var(--decorator), 0.8); border-radius: 12px; background: rgba(var(--decorator), 0.1); color: rgb(var(--decorator)); font-size: 0.75rem; font-weight: 600; line-height: 1.3; }
.branch--skipped .when, .branch--skipped .box--line { border-color: var(--line); background: none; color: inherit; opacity: 0.55; }
.branch--skipped .box--line b { color: inherit; }

.step { display: flex; flex-direction: column; padding: 4px 9px; border: 1.5px solid var(--line, rgba(var(--v-theme-on-surface), 0.35)); border-radius: 5px; background: rgb(var(--v-theme-surface)); font-size: 0.75rem; line-height: 1.4; text-align: left; cursor: pointer; }
.step__name { font-size: 0.8125rem; font-weight: 600; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.step__line { display: flex; justify-content: space-between; gap: 8px; }
.step__line > span { opacity: 0.75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.step__line > b { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.step:hover, .step--chosen { box-shadow: 0 0 0 2px rgb(var(--v-theme-primary)); }
.step--ran, .box--ran { border-color: rgb(var(--v-theme-success)); background: rgba(var(--v-theme-success), 0.12); }
.step--runs { border-color: rgb(var(--v-theme-info)); background: rgba(var(--v-theme-info), 0.22); animation: runs 1.6s ease-in-out infinite; }
.step--waits { border-color: rgb(var(--v-theme-warning)); background: rgba(var(--v-theme-warning), 0.22); }
.step--failed { border-color: rgb(var(--v-theme-error)); background: rgba(var(--v-theme-error), 0.16); }
.step--skipped { border-style: dashed; opacity: 0.55; }
.box--to-come { border-color: var(--line); }
.swatch { width: 20px; height: 13px; border: 1.5px solid rgba(var(--v-theme-on-surface), 0.35); border-radius: 4px; animation: none; }
@keyframes runs { 50% { background: rgba(var(--v-theme-info), 0.08); } }
@media (prefers-reduced-motion: reduce) { .step--runs { animation: none; } }
</style>
