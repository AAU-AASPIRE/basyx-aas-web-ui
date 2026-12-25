<template>
  <v-card border flat rounded="lg" title="Digital shadow">
    <v-card-text class="pt-0">
      <p class="text-body-small text-medium-emphasis mb-3">The modules stand where their AASs place them. States and sensor values come from the modules, the shuttles from the planar controller.</p>

      <v-alert
        v-for="text in troubles"
        :key="text"
        class="mb-3"
        density="compact"
        type="warning"
        variant="tonal"
      >{{ text }}</v-alert>

      <p v-if="asking" class="text-body-medium mb-3">Reading the real modules' AASs and connecting to them …</p>

      <ul class="modules">
        <li v-for="row in rows" :key="row.id">
          <i :class="row.mark" />

          <div>
            <div class="text-body-medium">{{ row.name }}{{ row.place ? ` at ${row.place}` : '' }}</div>
            <div class="text-body-small text-medium-emphasis">{{ about(row.real) }}</div>
          </div>
        </li>
      </ul>

      <v-btn
        class="mt-4"
        color="primary"
        :disabled="field.reals.value.length === 0"
        variant="flat"
        @click="useReal"
      >Simulate with these</v-btn>

      <p class="text-body-small text-medium-emphasis mt-2">Makes this line the simulated one. In a live run the modules that answer then follow the real ones; the others are simulated only, and more can be added.</p>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import { useTable } from '../../useTable'
  import { marked, shadowOf } from '../shadow'
  import { about } from '../useField'
  import { useSimulation } from '../useSimulation'

  /** The real line followed: gathers what is told of it for the picture. */
  const { field, followed, fieldLacks, fromAas, reading, shadow, tracks, shadowSays, realModules, useReal } = useSimulation()
  const { message, connected, age, fresh } = useTable((batch, robot) => robot ? tracks.robotMoved(robot, batch) : tracks.moved(batch))
  followed.value = true

  const found = computed(() => fromAas())
  const placed = computed(() => 'config' in found.value ? found.value.config.modules : [])
  const nameOf = (aas?: string) => field.of(aas)?.name.replace(/(Module)?(AAS)?$/, '')

  const tableSays = computed(() => {
    if (!message.value) {
      return connected.value ? 'The planar controller has published nothing yet: no shuttles are shown' : 'No connection to the table\'s messages: no shuttles are shown'
    }
    return fresh.value ? '' : `The planar controller was last heard of ${Math.round(age.value ?? 0)} s ago: the shuttles stand where they were then`
  })
  const asking = computed(() => !fieldLacks.value && field.reals.value.length === 0)
  const troubles = computed(() => [fieldLacks.value, reading.value || !('problem' in found.value) ? '' : `${found.value.problem}.`, tableSays.value].filter(Boolean))

  watch(message, message => message && tracks.told(message), { immediate: true })
  watch(field.reals, reals => {
    for (const real of reals) {
      tracks.followed(real)
    }
  }, { immediate: true })
  watchEffect(() => {
    shadow.value = shadowOf(placed.value, field.reals.value, message.value)
  })
  // The same list while nothing in it is another: a new one puts every module down anew.
  watch(() => placed.value.map(({ kind, place, aas }) => ({ kind, place, id: nameOf(aas) ?? kind.charAt(0).toUpperCase() + kind.slice(1) })), (next, before) => {
    if (JSON.stringify(next) !== JSON.stringify(before)) {
      realModules.value = next
    }
  }, { immediate: true })

  const rows = computed(() => {
    const stations = placed.value.map(({ kind, place, aas }) => ({ id: aas ?? place, name: nameOf(aas) ?? kind.charAt(0).toUpperCase() + kind.slice(1), place, real: field.of(aas) }))
    const others = field.reals.value.filter(({ aas, kind }) => !kind.startsWith('planar') && stations.every(({ id }) => id !== aas)).map(real => ({ id: real.aas, name: nameOf(real.aas)!, place: undefined, real }))
    return [...stations, ...others].map(row => ({ ...row, mark: row.real?.connected ? marked(row.real).mark || 'good' : 'out' }))
  })
  watchEffect(() => {
    const there = rows.value.filter(({ real }) => real?.connected).length
    const table = message.value && fresh.value ? `table ${message.value.table.state.toLowerCase()}, ${shadow.value?.shuttles.length ?? 0} shuttles` : 'the table is not heard of'
    shadowSays.value = `${there} of ${rows.value.length} modules answer; ${table}`
  })
  onBeforeUnmount(() => {
    shadow.value = undefined
  })
</script>

<style scoped>
.modules { list-style: none; padding: 0; display: grid; gap: 10px; }
.modules li { display: flex; align-items: center; gap: 8px; }
i { flex: none; width: 10px; height: 10px; border-radius: 50%; background: #8a979e; }
i.good, i.busy { background: #2A918B; }
i.fault { background: #c23b2e; }
i.out { background: none; border: 2px solid #8a979e; }
</style>
