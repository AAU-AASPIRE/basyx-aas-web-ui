<template>
  <v-form class="d-flex align-start ga-3 flex-wrap" @submit.prevent="submit">
    <div v-if="left" class="w-100 text-body-medium">
      It still holds {{ amountText(left, module?.unit) }} of {{ module?.lot ? shortName(module.lot) : 'a lot nobody knows' }}. {{ module?.lot ? 'Top it up from the same lot, or take that out first.' : 'Take that out first.' }}
      <v-checkbox v-model="emptied" density="compact" hide-details label="I took out what was left" />
    </div>

    <v-autocomplete
      v-model="lot"
      density="compact"
      hide-details="auto"
      :item-props="item => ({ title: item.idShort, subtitle: item.note, disabled: !!item.unfit })"
      item-title="idShort"
      item-value="id"
      :items="choices"
      label="Lot"
      max-width="340"
      min-width="240"
      no-data-text="The AAS server has no lot of it"
      variant="outlined"
    />

    <v-text-field
      v-model.number="amount"
      density="compact"
      hide-details="auto"
      :hint="atLeast ? `At least ${amountText(atLeast, module?.unit)}` : ''"
      label="In the module now"
      max-width="200"
      min="0"
      min-width="160"
      persistent-hint
      step="any"
      :suffix="module?.unit"
      type="number"
      variant="outlined"
    />

    <v-btn color="primary" :disabled="busy || !lot || !enough" type="submit">{{ action }}</v-btn>
  </v-form>
</template>

<script setup lang="ts">
  import type { LineModule, Lot } from '@/composables/OrderManager'
  import { amountText, shortName } from '@/composables/OrderManager'

  /** What a module was loaded with: the lot, and how much of it is in the module now. One lot at a time: while something is left, only
   * its own. `material`: only lots of this part. */
  const props = withDefaults(defineProps<{ module?: LineModule, lots: Lot[], material?: string | null, atLeast?: number, busy?: boolean, action?: string }>(), {
    module: undefined, material: undefined, atLeast: undefined, busy: false, action: 'Loaded',
  })
  const emit = defineEmits<{ loaded: [lot: string, amount: number, emptied: boolean] }>()

  const lot = ref<string | null>(null)
  const amount = ref<number | string>('')
  const emptied = ref(false)
  const left = computed(() => props.module?.left || 0)
  const choices = computed(() => props.lots.filter(item => (!props.material || item.material === props.material) && (!left.value || emptied.value || item.id === props.module?.lot))
    .map(item => ({ ...item, note: item.unfit ? `Not to be used: ${item.unfit}` : (item.expires ? `Expires ${item.expires}` : '') })))
  const enough = computed(() => typeof amount.value === 'number' && amount.value >= (props.atLeast ?? 0))

  // The lot that is in it already may be topped up; where there is only one that may be used, it is that one.
  watch(choices, list => {
    const fit = list.filter(item => !item.unfit)
    if (!list.some(item => item.id === lot.value)) {
      lot.value = fit.find(item => item.id === props.module?.lot)?.id ?? (fit.length === 1 ? fit[0]!.id : null)
    }
  }, { immediate: true })

  function submit () {
    if (lot.value && enough.value) {
      emit('loaded', lot.value, Number(amount.value), left.value > 0 && emptied.value)
    }
  }
</script>
