<template>
  <v-form :disabled="live.running.value">
    <v-alert
      v-if="live.running.value"
      class="mb-4"
      density="compact"
      type="info"
      variant="tonal"
    >The line is running live with these. They can be changed when that run is over.</v-alert>

    <div class="d-flex align-center flex-wrap ga-2 mb-2">
      <h3 class="text-title-small">Modules</h3>
      <v-spacer />
      <v-btn v-if="measured.size > 0" size="small" variant="tonal" @click="takeMeasured">Take the measured times ({{ measured.size }})</v-btn>
      <v-btn v-if="changed" size="small" variant="text" @click="usualTimes">The usual times</v-btn>
    </div>

    <div class="wide">
      <table>
        <thead>
          <tr><th>Module</th><th>Place</th><th>In a live run it is</th><th>Time per vial, s</th><th>Spread, s</th><th>A fault every</th><th>Back after, s</th><th /></tr>
        </thead>

        <tbody>
          <tr v-for="(module, i) in line.modules" :key="module.place" :class="{ selected: module.place === selected }" @click="selected = module.place">
            <th scope="row">
              {{ names[i] }}
              <div v-if="module.source" class="note">{{ about(field.of(module.aas)) }}</div>
            </th>

            <td>
              <v-select
                :aria-label="`Place of ${names[i]}`"
                density="compact"
                hide-details
                :items="PLACE_NAMES.filter(place => place === module.place || freePlaces.includes(place))"
                :model-value="module.place"
                variant="outlined"
                @update:model-value="moveModule(module.place, $event)"
              />
            </td>

            <td>
              <v-select
                :aria-label="`What ${names[i]} is in a live run`"
                density="compact"
                hide-details
                :items="waysOf(module)"
                :model-value="module.source ? `${module.source} ${module.aas}` : ''"
                variant="outlined"
                @update:menu="followed = true"
                @update:model-value="choose(module, $event)"
              />
            </td>

            <td>
              <AmountField
                bare
                :label="`Time per vial of ${names[i]}`"
                :max="600"
                :min="0.1"
                :places="2"
                :value="timeOf(module).mean"
                @change="set(module, { time: { ...timeOf(module), mean: $event } })"
              />

              <button v-if="measured.has(module.place)" class="link" type="button" @click.stop="set(module, { time: measured.get(module.place)! })">measured {{ digits(measured.get(module.place)!.mean, 1) }}: take it</button>
            </td>

            <td>
              <AmountField
                bare
                :label="`Spread of ${names[i]}`"
                :max="100"
                :min="0"
                :places="2"
                :value="timeOf(module).spread"
                @change="set(module, { time: { ...timeOf(module), spread: $event } })"
              />
            </td>

            <td>
              <AmountField
                bare
                :label="`Vials between the faults of ${names[i]}, 0 for none`"
                :max="10000"
                :min="0"
                unit="vials"
                :value="module.faultEvery ?? 0"
                @change="set(module, { faultEvery: $event })"
              />
            </td>

            <td>
              <AmountField
                bare
                :disabled="!module.faultEvery"
                :label="`Seconds until ${names[i]} is back after a fault`"
                :max="3600"
                :min="1"
                :value="module.repair ?? 60"
                @change="set(module, { repair: $event })"
              />
            </td>

            <td>
              <v-btn
                :aria-label="`Take ${names[i]} away`"
                density="comfortable"
                :disabled="live.running.value"
                icon="mdi-delete-outline"
                size="small"
                title="Take it away"
                variant="text"
                @click.stop="removeModule(module.place)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="note mt-2">{{ fieldSays }}</p>

    <div class="groups mt-5">
      <section>
        <h3 class="text-title-small mb-3">Batch</h3>

        <AmountField
          label="Shuttles"
          :max="MOST_SHUTTLES"
          :min="1"
          :value="line.shuttles"
          @change="change(line => { line.shuttles = $event })"
        />

        <AmountField
          label="Vials in the batch"
          :max="200"
          :min="1"
          :value="line.vials"
          @change="change(line => { line.vials = $event })"
        />

        <AmountField
          label="Rejected by inspection"
          :max="100"
          :min="0"
          :places="1"
          unit="%"
          :value="100 * line.reject"
          @change="change(line => { line.reject = $event / 100 })"
        />

        <AmountField
          :disabled="!stocks"
          label="Fills that come out short"
          :max="100"
          :min="0"
          :places="1"
          unit="%"
          :value="100 * line.short"
          @change="change(line => { line.short = $event / 100 })"
        />

        <v-select
          class="mb-3"
          clearable
          density="compact"
          :hint="line.product ? `Its steps: ${line.recipe.map(kind => KINDS[kind].name.toLowerCase()).join(', ')}` : ''"
          item-title="name"
          item-value="id"
          :items="products ?? (line.product ? [line.product] : [])"
          label="Product"
          :loading="readingProducts"
          :model-value="line.product?.id ?? null"
          no-data-text="No products on the AAS server"
          persistent-hint
          persistent-placeholder
          placeholder="Any vial with the steps below"
          variant="outlined"
          @update:menu="$event && showProducts()"
          @update:model-value="makes($event ?? undefined)"
        />

        <v-select
          v-if="!line.product"
          density="compact"
          hide-details
          :items="RECIPE.map(kind => ({ value: kind, title: KINDS[kind].name }))"
          label="The vial's steps"
          :model-value="line.recipe"
          multiple
          variant="outlined"
          @update:model-value="setRecipe"
        />

        <v-select
          v-for="(pack, i) in [packs[0], packs[1]]"
          :key="i"
          class="mt-3"
          :clearable="i === 1"
          density="compact"
          :hint="i === 1 && pack ? 'By turns: every other shuttle has its holder' : ''"
          :items="Object.entries(PACKS).map(([value, title]) => ({ value, title })).filter(({ value }) => i === 0 || value !== packs[0])"
          :label="i === 0 ? 'Packed in (nests W1 and E1)' : 'A second packaging (nests S1 and S3)'"
          :model-value="pack ?? null"
          persistent-hint
          persistent-placeholder
          placeholder="None"
          variant="outlined"
          @update:model-value="pickPack(i, $event ?? undefined)"
        />

        <p class="note mt-1">The packaging is only seen: the steps take as long as set above.</p>
      </section>

      <section>
        <h3 class="text-title-small mb-3">Stoppers and caps</h3>

        <AmountField
          :disabled="!stocks"
          label="A full module holds"
          :max="1000"
          :min="0"
          :value="line.pieces"
          @change="change(line => { line.pieces = $event })"
        />

        <p class="note">{{ stockSays }}</p>

        <template v-if="stocks && line.pieces > 0">
          <AmountField
            v-for="helper in helpers"
            :key="helper.label"
            :label="helper.label"
            :max="3600"
            :min="0"
            :step="10"
            unit="s"
            :value="helper.value"
            @change="helper.set($event)"
          />

          <v-checkbox
            density="compact"
            hide-details
            label="Called before it is empty"
            :model-value="line.ahead"
            @update:model-value="change(line => { line.ahead = Boolean($event) })"
          />
        </template>
      </section>

      <section>
        <h3 class="text-title-small mb-3">Table and robots</h3>
        <AmountField v-for="amount in moves" :key="amount.label" v-bind="amount" @change="amount.set($event)" />
        <button v-if="fastest" class="link" type="button" @click="setMotion({ speed: fastest })">Take the {{ digits(fastest / 1000, 2) }} m/s that a real shuttle was seen to reach</button>
        <button v-if="Object.keys(line.motion).length > 0" class="link" type="button" @click="change(line => { line.motion = {} })">The usual motion</button>
      </section>

      <section>
        <h3 class="text-title-small mb-3">The agents' ways</h3>
        <p v-if="ownWay" class="note mb-3">The scheduler plans the whole batch and takes none of these. Its calls to the modules take as long as measured in the lab on 24 Dec 2026.</p>

        <v-select
          density="compact"
          :disabled="ownWay || live.running.value"
          hide-details
          :items="items(POLICIES)"
          label="Module chosen by"
          :model-value="line.policy"
          variant="outlined"
          @update:model-value="change(line => { line.policy = $event })"
        />

        <v-select
          density="compact"
          :disabled="ownWay || live.running.value"
          hide-details
          :items="items(RULES)"
          label="Who goes first"
          :model-value="line.rule"
          variant="outlined"
          @update:model-value="change(line => { line.rule = $event })"
        />

        <AmountField
          :disabled="ownWay || live.running.value"
          label="Looks ahead"
          :max="3"
          :min="0"
          unit="steps"
          :value="line.lookAhead"
          @change="change(line => { line.lookAhead = $event })"
        />

        <v-select
          density="compact"
          :disabled="ownWay || live.running.value"
          :hint="NETWORKS[line.network].note"
          :items="networks"
          label="Messages"
          :model-value="line.network"
          persistent-hint
          variant="outlined"
          @update:model-value="change(line => { line.network = $event })"
        />
      </section>
    </div>
  </v-form>
</template>

<script setup lang="ts">
  import type { Kind, LineModule, Pack, Place, Source, StepTime } from '../engine/config'
  import type { Motion } from '../engine/table'
  import { shortName } from '../../frames'
  import { KINDS, MOST_SHUTTLES, NETWORKS, PACKS, packsOf, PLACE_NAMES, POLICIES, RECIPE, RULES } from '../engine/config'
  import { MOTION } from '../engine/table'
  import { digits } from '../format'
  import { about, candidates } from '../useField'
  import { useSimulation } from '../useSimulation'
  import AmountField from './AmountField.vue'

  /** All that the line on the table is made of and how it goes: its modules in a row each, and what the whole line has. */
  const { line, names, selected, freePlaces, change, changeModule, moveModule, removeModule, field, followed, fieldLacks, services, tracks, live, products, readProducts, makes, say } = useSimulation()
  const readingProducts = ref(false)
  async function showProducts () {
    readingProducts.value = true
    await readProducts().catch(error => say(`The products could not be read: ${(error as Error).message}`, true))
    readingProducts.value = false
  }
  watch(() => line.value.modules.some(({ source }) => source), some => {
    followed.value ||= some
  }, { immediate: true })

  const packs = computed(() => packsOf(line.value))
  function pickPack (i: number, pack?: Pack) {
    const [first, second] = i === 0 ? [pack, packs.value[1]] : [packs.value[0], pack]
    change(line => {
      line.packs = [first, second === first ? undefined : second].filter(pack => pack !== undefined)
    })
  }

  /** Whether the line is run by the lab's scheduler, which takes nothing from the agents' settings. */
  const ownWay = computed(() => line.value.control === 'scheduler')
  /** Whether the line's modules can run out and its fills come out short: the agents only, with a service that knows it. */
  const stocks = computed(() => line.value.control === 'agents' && services.value.agents.stocks)
  const stockSays = computed(() => {
    const { control, pieces, person, robot } = line.value
    if (control !== 'agents') {
      return 'Only the agents have stocks and top-ups.'
    }
    if (!services.value.agents.stocks) {
      return services.value.agents.state === 'there' ? 'The simulation service is an older one, without stocks and top-ups.' : 'Stocks and top-ups need the simulation service.'
    }
    if (pieces === 0) {
      return '0: they never run out.'
    }
    return person || robot ? 'A module asks who can refill it, and takes the cheapest: the price of the trip and the time it would stand empty. 0 s: does not come.' : 'Nobody comes: the line stops once they are used up.'
  })
  const helpers = computed(() => [
    { label: 'A person is there after', value: line.value.person, set: (person: number) => change(line => {
      line.person = person
    }) },
    { label: 'The mobile robot after', value: line.value.robot, set: (robot: number) => change(line => {
      line.robot = robot
    }) },
  ])
  function items<T extends string> (of: Record<T, string>) {
    return (Object.entries(of) as [T, string][]).map(([value, title]) => ({ value, title }))
  }
  const networks = Object.entries(NETWORKS).map(([value, { name }]) => ({ value, title: name }))

  // Modules -----------------------------------------------------------------------------------------------------------------

  const timeOf = ({ kind, time }: LineModule): StepTime => time ?? KINDS[kind].time
  function set (module: LineModule, values: Partial<LineModule>) {
    changeModule(module.place, module => Object.assign(module, values))
  }
  const changed = computed(() => line.value.modules.some(({ time }) => time))
  function usualTimes () {
    change(line => {
      for (const module of line.modules) {
        delete module.time
      }
    })
  }

  /** What the real modules took, of those seen at least three times, where the line has another time. */
  const measured = computed(() => new Map<Place, StepTime>(line.value.modules.flatMap(module => {
    const took = module.source ? field.of(module.aas)?.took : undefined
    const now = timeOf(module)
    return took && took.n >= 3 && (took.mean !== now.mean || took.spread !== now.spread) ? [[module.place, { mean: took.mean, spread: took.spread }] as const] : []
  })))
  function takeMeasured () {
    const found = measured.value
    change(line => {
      for (const module of line.modules) {
        module.time = found.get(module.place) ?? module.time
      }
    }, `${found.size} measured ${found.size === 1 ? 'time' : 'times'} taken`)
  }

  /** What a module can be in a live run: simulated only, simulated as the real one goes, or the real one itself. */
  function waysOf (module: LineModule) {
    const { commands } = services.value.agents
    const found = [{ value: '', title: 'Simulated', props: {} }]
    if (!fieldLacks.value && field.reals.value.length === 0) {
      found.push({ value: 'none', title: 'Reading the real modules …', props: { disabled: true } })
    }
    for (const { aas, name: whole } of candidates(module, line.value.modules, field.reals.value)) {
      const name = shortName(whole)
      found.push(
        { value: `shadow ${aas}`, title: `Follows ${name}`, props: {} },
        { value: `real ${aas}`, title: `The real ${name}`, props: { disabled: !commands, subtitle: commands ? 'Its axis moves' : 'The service was started without --commands' } },
      )
    }
    const now = module.source ? `${module.source} ${module.aas}` : ''
    if (found.every(({ value }) => value !== now)) { // not told of now
      found.push({ value: now, title: module.source === 'real' ? 'The real one' : 'Follows the real one', props: {} })
    }
    return found
  }
  function choose (module: LineModule, value: string) {
    const [source, aas] = value.split(' ')
    set(module, aas ? { source: source as Source, aas } : { source: undefined })
  }
  const fieldSays = computed(() => {
    if (!followed.value) {
      return 'A module can follow the real one, or be it, in a live run. Runs computed ahead only ever simulate.'
    }
    if (fieldLacks.value) {
      return `${fieldLacks.value}.`
    }
    const answer = field.reals.value.filter(({ connected, kind }) => connected && kind in KINDS).length
    return field.reals.value.length === 0 ? 'Reading the real modules …' : `${answer} real modules answer. A time is offered once a followed one was seen to do three vials. Runs computed ahead only ever simulate.`
  })

  // The line -----------------------------------------------------------------------------------------------------------------

  /** The steps in the order of the process, however they were ticked. */
  function setRecipe (kinds: Kind[]) {
    change(line => {
      line.recipe = RECIPE.filter(kind => kinds.includes(kind))
    })
  }
  function setMotion (values: Partial<Motion>) {
    change(line => {
      line.motion = { ...line.motion, ...values }
    })
  }
  const motion = computed(() => ({ ...MOTION, ...line.value.motion }))
  const moves = computed(() => [
    { label: 'Shuttle speed', value: motion.value.speed / 1000, min: 0.05, max: 2, step: 0.05, places: 2, unit: 'm/s', set: (speed: number) => setMotion({ speed: 1000 * speed }) },
    { label: 'Its acceleration', value: motion.value.accel / 1000, min: 0.1, max: 20, step: 0.5, places: 1, unit: 'm/s²', set: (accel: number) => setMotion({ accel: 1000 * accel }) },
    { label: 'Each move adds', value: motion.value.overhead, min: 0, max: 3, step: 0.05, places: 2, unit: 's', set: (overhead: number) => setMotion({ overhead }) },
    { label: 'Loading', value: line.value.load, min: 0, max: 60, places: 1, unit: 's', set: (load: number) => change(line => {
      line.load = load
    }) },
    { label: 'Unloading', value: line.value.unload, min: 0, max: 60, places: 1, unit: 's', set: (unload: number) => change(line => {
      line.unload = unload
    }) },
  ])
  /** The speed a real shuttle was seen to reach, if it says another than the line has; on a short way none gets to it. */
  const fastest = computed(() => {
    const seen = Math.round(tracks.fastest.value / 10) * 10
    return seen >= 50 && seen <= 2000 && seen !== motion.value.speed ? seen : undefined
  })
</script>

<style scoped>
.wide { overflow-x: auto; }
table { width: 100%; min-width: 760px; border-collapse: collapse; }
th, td { padding: 6px 6px 6px 0; text-align: left; vertical-align: top; }
thead th { font-size: 12px; font-weight: 500; color: rgba(var(--v-theme-on-surface), .7); }
tbody th { min-width: 104px; padding: 14px 8px 6px 8px; font-size: 14px; font-weight: 500; }
tbody tr { border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
tbody tr.selected { background: rgba(var(--v-theme-primary), .1); }
td:nth-child(2) { width: 92px; }
td:nth-child(3) { width: 210px; max-width: 210px; }
td:nth-child(n + 4) { width: 92px; }
td:nth-child(6) { width: 108px; }
td:last-child { width: 40px; padding-top: 10px; }
.groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px 24px; }
.groups section { display: grid; gap: 12px; align-content: start; }
.groups h3, .groups .note { margin-bottom: 0 !important; }
.note { font-size: 13px; font-weight: 400; line-height: 1.4; color: rgba(var(--v-theme-on-surface), .7); }
.link { padding: 2px 0 0; border: 0; background: none; font-size: 12px; text-align: left; color: rgb(var(--v-theme-primary)); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
</style>
