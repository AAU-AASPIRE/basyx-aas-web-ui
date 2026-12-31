<template>
  <div>
    <v-card border class="mb-4 pa-4" flat rounded="lg"><LineControls /></v-card>

    <div class="tiles mb-4">
      <v-card
        v-for="tile in tiles"
        :key="tile.name"
        border
        class="tile"
        flat
        rounded="lg"
      >
        <div class="text-body-small text-medium-emphasis">{{ tile.name }}</div>
        <div class="figure">{{ tile.value }}<span v-if="tile.unit" class="unit"> {{ tile.unit }}</span></div>

        <div class="note">
          <v-icon v-if="tile.mark" :color="tile.mark" :icon="tile.mark === 'error' ? 'mdi-alert-octagon-outline' : 'mdi-alert-outline'" size="x-small" />
          {{ tile.note }}
        </div>
      </v-card>
    </div>
  </div>
</template>

<script setup lang="ts">
  import LineControls from '../../components/LineControls.vue'
  import { digits } from '../format'
  import { ago } from '../realLine'
  import { createRealLine } from '../useRealLine'
  import { useSimulation } from '../useSimulation'

  /** The real line in a few figures, over its picture; it gathers what the live view shows as long as that is open. */
  const simulation = useSimulation()
  const { realLine } = simulation
  const real = createRealLine(simulation)
  realLine.value = real
  onBeforeUnmount(() => {
    realLine.value = undefined
  })
  const { modules, cycle, slowest, now, tableSays, shape, table: { message, fresh } } = real

  /** What the line makes, as the table last said; without a word of it, vials. */
  const product = ref('vial')
  watch(message, table => {
    product.value = table?.shuttles.find(({ unit, product }) => unit && product)?.product ?? product.value
  }, { immediate: true })
  const products = computed(() => `${product.value.charAt(0).toUpperCase()}${product.value.slice(1)}s`)

  interface Tile { name: string, value: string, unit?: string, note: string, mark?: 'warning' | 'error' }
  /** Nothing came for so long as three of them take: the line stands. */
  const stands = computed(() => cycle.value.last !== undefined && now.value - cycle.value.last > Math.max(60, 3 * (cycle.value.every ?? 0)))

  const tiles = computed<Tile[]>(() => {
    const { every, last, count, at } = cycle.value
    const ready = modules.value.filter(({ real }) => real?.connected && real.state === 6)
    const look = modules.value.filter(({ troubles }) => troubles.length > 0)
    const table = message.value
    return [
      every === undefined
        ? { name: 'Cycle time', value: '–', note: count > 0 ? `Known from the second ${product.value} on` : `No ${product.value} since this view was opened` }
        : { name: 'Cycle time', value: digits(every, 1), unit: `s a ${product.value}`, note: stands.value ? `The line stands: the last ${product.value} ${ago(now.value - last!)}` : `The last few out of ${at}` },
      { name: products.value, value: String(count), note: last === undefined ? 'Counted while somebody watches' : `${at}: the last ${ago(now.value - last)}` },
      slowest.value
        ? { name: 'Slowest step', value: digits(slowest.value.seconds, 1), unit: `s a ${product.value}`, note: slowest.value.shared > 1 ? `${slowest.value.name}, shared by ${slowest.value.shared}` : slowest.value.name }
        : { name: 'Slowest step', value: '–', note: 'No step seen yet' },
      { name: 'Modules in Execute', value: `${ready.length} of ${modules.value.length}`, note: modules.value.filter(module => !ready.includes(module)).map(({ name, state }) => `${name} ${state.toLowerCase()}`).join(', ') || 'All of them' },
      { name: 'Need a look', value: String(look.length), note: look.map(({ name }) => name).join(', ') || 'Nothing', ...(look.length > 0 && { mark: 'warning' as const }) },
      table && fresh.value
        ? { name: 'Planar table', value: table.table.state, note: `${table.shuttles.length} shuttles${shape.value.source === 'lab' ? ', the lab\'s layout assumed' : ''}`, ...(table.table.state === 'Aborted' && { mark: 'error' as const }) }
        : { name: 'Planar table', value: 'Quiet', note: tableSays.value, mark: 'warning' },
    ]
  })
</script>

<style scoped>
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(178px, 1fr)); gap: 12px; }
.tile { padding: 10px 14px; min-width: 0; }
.figure { font-size: 24px; line-height: 1.3; font-weight: 600; white-space: nowrap; }
.unit { font-size: 14px; font-weight: 400; }
.note { font-size: 12px; line-height: 1.35; color: rgba(var(--v-theme-on-surface), .7); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
