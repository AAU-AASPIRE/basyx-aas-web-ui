<template>
  <div ref="panel" class="inside">
    <div class="d-flex align-center ga-3 flex-wrap mb-1">
      <h3 class="text-title-medium">Inside {{ number }} {{ step.name }}<span v-if="on"> on {{ on }}</span></h3>
      <v-spacer />

      <v-btn
        aria-label="Close"
        density="comfortable"
        icon="mdi-close"
        size="small"
        variant="text"
        @click="emit('close')"
      />
    </div>

    <p class="text-body-medium my-1">{{ said }}</p>
    <p v-for="detail in details" :key="detail" class="text-body-small text-medium-emphasis my-1">{{ detail }}</p>

    <div class="inside__tree mt-3"><InsideTree v-for="node in inside.nodes" :key="node.key" :node="node" /></div>
    <p v-if="inside.nodes.length > 0" class="text-body-small text-medium-emphasis my-1">Dashed: nothing to do in this step.<span v-if="inside.left > 0"> {{ inside.left }} small scripts that only set a variable are left out.</span></p>
  </div>
</template>

<script setup lang="ts">
  import type { ProcessStep, Route, Unit, UnitsView } from '../units'
  import { insideOf, standingOf, withoutScripts } from '../tree'
  import { lasting, nounOf, short, waiting } from '../units'
  import InsideTree from './InsideTree.vue'

  /** What is inside a step: its conditions, its call and what comes after, each as it stands now while the step is under way. */
  const props = defineProps<{ view: UnitsView, unit: Unit, process: Route, step: ProcessStep }>()
  const emit = defineEmits<{ close: [] }>()

  const number = computed(() => String(props.step.number ?? '').padStart(2, '0'))
  const on = computed(() => short(props.unit.assigned[props.step.role ?? '']))
  const open = computed(() => props.unit.open.find(item => item.step === props.step.name))
  const standing = computed(() => standingOf(props.view, props.unit, props.step.name))
  const waits = computed(() => waiting(props.view, props.process).find(line => line.key === `${props.unit.task} ${props.step.name}`))
  const inside = computed(() => withoutScripts(insideOf(props.view.leaves?.[props.step.leaf ?? ''], props.step.has, open.value?.nodes)))

  const said = computed(() => {
    const { state, from, took } = standing.value
    const outcome = props.unit.outcomes[props.step.name]
    switch (state) {
      case 'waits': { return `It ${waits.value?.text ?? 'waits'}, for ${lasting(took ?? 0)}.` }
      case 'runs': { return `It runs for ${lasting(took ?? 0)}.` }
      case 'ran': { return `It ran${from === undefined || took === undefined ? '' : ` from ${from.toFixed(1)} s to ${(from + took).toFixed(1)} s after the ${nounOf(props.view)}'s first step`}${outcome ? ` and answered ${outcome}` : ''}. How each node inside went is not kept.` }
      case 'failed': { return 'It failed or was halted.' }
      case 'skipped': { return `It is on a branch this ${nounOf(props.view)} does not take.` }
      default: { return 'It has not begun yet.' }
    }
  })
  const details = computed(() => waits.value?.details ?? [])

  // The tree above can be taller than the window: what was asked for comes into sight.
  const panel = ref<HTMLElement>()
  watch(() => props.step.name, async () => {
    await nextTick()
    panel.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
  onMounted(() => panel.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
</script>

<style scoped>
.inside { padding-top: 16px; border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.inside__tree { display: flex; overflow-x: auto; padding: 10px 10px 12px; }
.inside h3 { margin: 0; }
.inside__tree > * { margin: 0 auto; }
</style>
