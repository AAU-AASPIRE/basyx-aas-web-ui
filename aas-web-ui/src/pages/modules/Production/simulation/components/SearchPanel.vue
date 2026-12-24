<template>
  <div>
    <p class="text-body-medium mb-4">Puts the modules of the line on the table on the places in every way, with each number of shuttles, and runs them all. The better ones are run again, the best {{ SEEDS }} times.{{ checks ? ` The quick model does that; the best ${checks.lines} are then run ${checks.seeds} times on ${ENGINES[by]}.` : '' }}</p>

    <div class="fields">
      <MeasureSelect />

      <div>
        <div class="note">Shuttles</div>

        <v-chip-group v-model="wanted.shuttles" color="primary" column multiple><v-chip
          v-for="n in MOST_SHUTTLES"
          :key="n"
          filter
          size="small"
          :value="n"
        >{{ n }}</v-chip></v-chip-group>
      </div>

      <div>
        <div class="note">Places that may be used</div>

        <v-chip-group v-model="wanted.places" color="primary" column multiple><v-chip
          v-for="place in PLACE_NAMES"
          :key="place"
          filter
          size="small"
          :value="place"
        >{{ place }}</v-chip></v-chip-group>
      </div>

      <v-checkbox
        v-if="line.control !== 'scheduler'"
        v-model="wanted.policies"
        density="compact"
        hide-details
        label="Also every way to choose a station"
      />
    </div>

    <v-alert
      v-if="why"
      class="my-3"
      density="compact"
      type="error"
      variant="tonal"
    >{{ why }}.</v-alert>

    <template v-if="progress">
      <v-progress-linear
        class="mt-4 mb-2"
        color="primary"
        height="6"
        :model-value="100 * progress.done / progress.of"
        rounded
      />

      <div class="d-flex align-center"><span class="note" role="status">{{ digits(progress.done) }} of {{ digits(progress.of) }} runs on {{ ENGINES[progress.by] }}</span><v-spacer /><v-btn size="small" variant="text" @click="stopLooking">Stop</v-btn></div>
    </template>

    <v-btn
      v-else
      class="mt-3"
      color="primary"
      :disabled="candidates.length === 0"
      prepend-icon="mdi-magnify"
      variant="flat"
      @click="look"
    >Try {{ digits(candidates.length) }} lines</v-btn>

    <template v-if="found">
      <h3 class="text-title-small mt-6 mb-1">The best of {{ digits(found.all.length) }}</h3>
      <p class="note mb-3">{{ enough }}{{ digits(found.runs) }} runs in {{ digits(found.seconds) }} s{{ found.failed > 0 ? `; ${found.failed} lines got stuck` : '' }}, on the quick model. Lines less than about 5 % apart are too close for the simulation to order.</p>

      <SearchCloud :found="found" @pick="useFound($event, `Tried: ${$event.shuttles} shuttles`)" />

      <h3 class="text-title-small mt-6 mb-1">The best on {{ ENGINES[found.checked?.now.by ?? 'model'] }}</h3>
      <p v-if="checked" class="note mb-2">{{ checked }}</p>
      <p v-else-if="progress" class="note mb-2">Being run on {{ ENGINES[progress.by] }} now.</p>

      <div v-for="(row, i) in best" :key="i" class="found">
        <PlacesMap :config="row.config" />

        <div>
          <div class="number"><strong>{{ plusMinus(row.value, info.digits) }} {{ info.unit }}</strong><span class="note ml-2">{{ row.gain ? (row.gain.sure ? `${signed(row.gain.mean)} %` : 'no difference') : '' }}</span></div>
          <div v-if="row.quickly" class="note">The quick model says {{ digits(row.quickly.mean, info.digits) }}</div>
          <div class="text-body-medium">{{ row.config.shuttles }} shuttles{{ wanted.policies && row.config.control !== 'scheduler' ? `, ${POLICIES[row.config.policy].toLowerCase()}` : '' }}</div>

          <div class="d-flex ga-1 my-1">
            <v-btn size="small" variant="tonal" @click="useFound(row.config, `Found ${i + 1}: ${row.config.shuttles} shuttles`)">Use</v-btn>
            <v-btn size="small" variant="text" @click="keep({ ...row.config, name: `Found ${i + 1}: ${row.config.shuttles} shuttles` }, row.outcome)">Keep</v-btn>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import type { LineConfig } from '../engine/config'
  import type { Outcome } from '../engine/experiment'
  import { lacks, MOST_SHUTTLES, PLACE_NAMES, POLICIES } from '../engine/config'
  import { against, ENGINES, MEASURES } from '../engine/experiment'
  import { digits, lowerFirst, plusMinus, signed } from '../format'
  import { CHECKS, SEEDS, useSimulation } from '../useSimulation'
  import MeasureSelect from './MeasureSelect.vue'
  import PlacesMap from './PlacesMap.vue'
  import SearchCloud from './SearchCloud.vue'

  /** The search for the best line. */
  const { line, engineFor, wanted, progress, found, candidates, look, stopLooking, use, keep } = useSimulation()

  /** What the best lines will be run on, and how often. */
  const by = computed(() => engineFor(line.value))
  const checks = computed(() => by.value === 'model' ? undefined : CHECKS[by.value])

  const info = computed(() => MEASURES[found.value?.measure ?? 'rate'])
  const why = computed(() => {
    const { modules } = line.value
    return lacks(line.value).join('; ') || (modules.length > wanted.places.length ? `${modules.length} modules need as many places` : '')
  })
  /** The real control's best once they are there: only lines whose every batch came to its end whole. */
  const best = computed(() => {
    const result = found.value
    if (!result) {
      return []
    }
    const { measure, checked, all } = result
    const { now, best } = checked ? { now: checked.now, best: checked.best.filter(outcome => whole(outcome)).slice(0, 6) } : result
    return best.flatMap(outcome => {
      const value = outcome.means?.[measure]
      const quickly = checked && all.find(({ config }) => config === outcome.config)?.means?.[measure]
      return value ? [{ outcome, config: outcome.config, value, quickly, gain: against(now, outcome, measure) }] : []
    })
  })
  const whole = ({ failed, givenUp }: Outcome) => failed === 0 && givenUp === 0
  const checked = computed(() => {
    const { checked } = found.value ?? {}
    if (!checked) {
      return ''
    }
    const { best, now } = checked
    const bad = best.filter(outcome => !whole(outcome))
    const table = now.means ? `The line on the table comes to ${plusMinus(now.means[found.value!.measure], info.value.digits)} ${info.value.unit} there.` : `The line on the table did not come to its end there: ${lowerFirst(now.why)}.`
    return `${best.length} lines run ${now.runs} times each. ${bad.length > 0 ? `${bad.length} of them got stuck or gave vials up and are left out, one because ${lowerFirst(bad[0]!.why || bad[0]!.gaveUp)}. ` : ''}${table}`
  })
  /** The fewest shuttles that come within 2 % of the best. */
  const enough = computed(() => {
    const result = found.value
    const top = result?.best[0]?.means?.[result.measure].mean
    if (!result || !top || new Set(result.all.map(outcome => outcome.config.shuttles)).size < 2) {
      return ''
    }
    const close = result.all.filter(({ means }) => means && (info.value.up ? means[result.measure].mean >= 0.98 * top : means[result.measure].mean <= 1.02 * top))
    return `${Math.min(...close.map(outcome => outcome.config.shuttles))} shuttles are enough to come within 2 % of the best. `
  })

  function useFound (config: LineConfig, name: string) {
    use({ ...config, name })
  }
</script>

<style scoped>
.fields { display: grid; gap: 10px; }
.note { font-size: 13px; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
.number { font-variant-numeric: tabular-nums; }
.found { display: grid; grid-template-columns: 74px 1fr; gap: 12px; padding: 12px 0; border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
</style>
