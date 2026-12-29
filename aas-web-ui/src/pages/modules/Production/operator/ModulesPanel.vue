<template>
  <v-card class="mt-6">
    <v-card-title>The modules</v-card-title>
    <v-card-subtitle>Where each is, and what it holds. Refilled, emptied or moved without being asked: enter it here.</v-card-subtitle>

    <v-table density="comfortable">
      <thead><tr><th>Module</th><th>Place</th><th>Loaded with</th><th class="text-end">Left</th><th><span class="sr-only">Actions</span></th></tr></thead>

      <tbody>
        <template v-for="item in modules" :key="item.id">
          <tr>
            <td><strong>{{ item.idShort }}</strong></td>
            <td>{{ placeText(item.place) }}</td>

            <td>
              <template v-if="item.places">what is delivered into its nest</template>
              <template v-else-if="item.left === undefined">–</template>
              <template v-else-if="item.lot">{{ shortName(item.lot) }}<div v-if="item.loadedAt" class="text-body-small text-medium-emphasis">{{ when(item.loadedAt) }}{{ item.loadedBy ? `, ${item.loadedBy}` : '' }}</div></template>
              <template v-else>nothing known</template>
            </td>

            <td class="text-end">{{ item.places ? placesText(item) : (item.left === undefined ? '' : amountText(item.left, item.unit)) }}</td>

            <td class="text-no-wrap text-end">
              <template v-if="item.left !== undefined">
                <v-btn :disabled="busy" size="small" variant="tonal" @click="open(item, 'load')">Refill</v-btn>
                <v-btn :disabled="busy || !item.lot" size="small" variant="text" @click="open(item, 'count')">Correct</v-btn>

                <v-btn
                  :disabled="busy || (!item.lot && !item.left)"
                  size="small"
                  variant="text"
                  @click="open(item, 'empty')"
                >Emptied</v-btn>
              </template>

              <template v-if="item.places">
                <v-btn :disabled="busy" size="small" variant="text" @click="open(item, 'count')">Correct</v-btn>
                <v-btn :disabled="busy || item.taken === 0" size="small" variant="text" @click="open(item, 'empty')">Emptied</v-btn>
              </template>

              <v-btn
                v-if="item.movable"
                :disabled="busy"
                size="small"
                variant="text"
                @click="open(item, 'place')"
              >Moved</v-btn>
            </td>
          </tr>

          <tr v-if="chosen === item.id">
            <td class="py-3" colspan="5">
              <LoadForm
                v-if="what === 'load'"
                :at-least="item.nest ? item.capacity ?? undefined : undefined"
                :busy="busy"
                :lots="lots"
                :module="item"
                @loaded="(lot, amount, emptied) => $emit('enter', () => line.load(item.id, lot, amount, by, undefined, emptied), close)"
              />

              <div v-else class="d-flex align-center ga-3 flex-wrap">
                <v-text-field
                  v-if="what === 'count'"
                  v-model.number="counted"
                  density="compact"
                  hide-details
                  :label="placesOf(item) ? 'Last place used' : 'Counted in it'"
                  :max="placesOf(item)"
                  max-width="200"
                  min="0"
                  :step="placesOf(item) ? 1 : 'any'"
                  :suffix="placesOf(item) ? `of ${placesOf(item)}` : item.unit"
                  type="number"
                  variant="outlined"
                />

                <v-select
                  v-else-if="what === 'place'"
                  v-model="to"
                  density="compact"
                  hide-details
                  :items="free(item)"
                  label="It is now at"
                  max-width="240"
                  variant="outlined"
                />

                <span v-else-if="item.places">The nest of {{ item.idShort }} is empty.</span>
                <span v-else>All of {{ item.lot ? shortName(item.lot) : 'it' }} was taken out of {{ item.idShort }}.</span>

                <v-btn color="primary" :disabled="busy || !ready" @click="enter(item)">Enter</v-btn>
              </div>
            </td>
          </tr>
        </template>
      </tbody>
    </v-table>
  </v-card>
</template>

<script setup lang="ts">
  import type { LineModule, Lot, Modules } from '@/composables/OrderManager'
  import * as line from '@/composables/OrderManager'
  import { amountText, placeText, shortName, when } from '@/composables/OrderManager'
  import LoadForm from './LoadForm.vue'

  const props = defineProps<{ modules: LineModule[], lots: Lot[], places: Modules['places'], by: string, busy: boolean }>()
  const emit = defineEmits<{ enter: [action: () => Promise<unknown>, entered: () => void] }>()

  const chosen = ref('')
  const what = ref<'load' | 'count' | 'empty' | 'place'>('load')
  const counted = ref<number | string>('')
  const to = ref<string | null>(null)
  const ready = computed(() => what.value === 'empty' || (what.value === 'count' ? typeof counted.value === 'number' && counted.value >= 0 && fits(counted.value) : !!to.value))

  function open (item: LineModule, action: typeof what.value) {
    const again = chosen.value === item.id && what.value === action
    chosen.value = again ? '' : item.id
    what.value = action
    counted.value = item.nest && typeof item.left === 'number' ? item.capacity! - item.left : item.left ?? item.taken ?? ''
    to.value = null
  }
  /** How many places the nest has whose places it takes or fills in turn. It is corrected by the last one used, not by how many
   * containers are there: a place that a failed call left out stays left out. */
  const placesOf = (item?: LineModule) => item?.places ?? (item?.nest ? item.capacity ?? undefined : undefined)
  /** Of a nest: a whole number of its places. */
  function fits (count: number) {
    const places = placesOf(props.modules.find(item => item.id === chosen.value))
    return !places || (Number.isInteger(count) && count <= places)
  }
  function placesText (item: LineModule) {
    return typeof item.taken === 'number' ? `${item.places! - item.taken} of ${item.places} places free` : 'not known'
  }
  /** The places nothing stands at, and the storage. */
  function free (item: LineModule) {
    return props.places.filter(place => place.name !== item.place && (place.storage || !props.modules.some(other => other.place === place.name)))
      .map(place => ({ title: place.storage ? 'The storage' : placeText(place.name), value: place.name }))
  }
  function enter (item: LineModule) {
    if (what.value === 'count') {
      emit('enter', () => line.count(item.id, item.nest ? item.capacity! - Number(counted.value) : Number(counted.value)), close)
    } else if (what.value === 'place') {
      emit('enter', () => line.place(item.id, to.value!, props.by), close)
    } else {
      emit('enter', () => line.empty(item.id, props.by), close)
    }
  }
  function close () {
    chosen.value = ''
  }
</script>

<style scoped>
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
