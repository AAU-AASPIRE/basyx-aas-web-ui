<template>
  <section
    v-for="(window, i) in shown"
    :key="window.id"
    ref="boxes"
    :aria-label="window.title"
    class="window"
    :data-id="window.id"
    :style="{ transform: `translate(${window.x}px, ${window.y}px)`, zIndex: 10 + window.order }"
    @pointerdown="openWindow(window.id)"
  >
    <header @mousedown.prevent @pointerdown="take(window.id, $event)">
      <LinePicture :name="window.title" :size="32" />

      <div class="names">
        <div class="text-title-medium">{{ window.title }}</div>
        <div class="text-body-small text-medium-emphasis">{{ window.where }}</div>
      </div>

      <v-btn
        :aria-label="`Close ${window.title}`"
        density="comfortable"
        icon="mdi-close"
        size="small"
        variant="text"
        @click="closeWindow(window.id)"
        @pointerdown.stop
      />
    </header>

    <div class="inside">
      <StationFacts v-if="window.station" :station="window.station" />

      <v-table v-else density="compact">
        <tbody>
          <tr v-for="[what, value] in window.facts" :key="`${i} ${what}`"><th>{{ what }}</th><td>{{ value }}</td></tr>
        </tbody>
      </v-table>
    </div>
  </section>
</template>

<script setup lang="ts">
  import type { Station } from '../realLine'
  import { useSimulation } from '../useSimulation'
  import StationFacts from './StationFacts.vue'

  /** The windows of the stations and shuttles clicked, over the picture: moved by their heads, the last one touched on top. */
  const { realLine, windows, openWindow, closeWindow } = useSimulation()
  const { stations, table: { message, fresh } } = realLine.value!
  const boxes = useTemplateRef<HTMLElement[]>('boxes')

  interface Open { id: string | number, x: number, y: number, order: number, title: string, where: string, station?: Station, facts: [string, string][] }
  const EDGE = 8
  const HEAD = 56
  const STEP = HEAD + 2
  /** Where they stand, px from the picture's corner. */
  const spots = ref<Record<string, { x: number, y: number }>>({})

  function inside (x: number, y: number, wide: number, high = HEAD) {
    const { clientWidth, clientHeight } = boxes.value?.[0]?.parentElement ?? { clientWidth: Infinity, clientHeight: Infinity }
    return { x: Math.max(EDGE, Math.min(clientWidth - wide - EDGE, x)), y: Math.max(EDGE, Math.min(clientHeight - Math.min(high, clientHeight - 2 * EDGE) - EDGE, y)) }
  }
  const boxOf = (id: string | number) => boxes.value?.find(box => box.dataset.id === String(id))
  /** Beside what was clicked, so that it is still seen; those from the list one below the other. */
  function place (id: string | number, at?: { x: number, y: number }) {
    const box = boxOf(id)
    if (!box) {
      return
    }
    const { offsetWidth: wide, offsetHeight: high } = box
    const width = box.parentElement!.clientWidth
    const i = Object.keys(spots.value).length
    const wished = at ? { x: at.x + 40 + wide < width ? at.x + 40 : at.x - 40 - wide, y: at.y - 60 } : { x: width - wide - 16 - 28 * (i % 5), y: 60 + 28 * (i % 5) }
    let spot = inside(wished.x, wished.y, wide, high)
    const covers = () => Object.values(spots.value).some(({ x, y }) => Math.abs(x - spot.x) < STEP && Math.abs(y - spot.y) < STEP)
    for (let tries = 0; tries < 8 && covers(); tries++) { // the heads of the others stay in sight
      spot = inside(spot.x - STEP, spot.y + STEP, wide, HEAD)
    }
    spots.value = { ...spots.value, [id]: spot }
  }
  watch(windows, async open => {
    await nextTick()
    for (const id of Object.keys(spots.value)) {
      if (open.every(window => String(window.id) !== id)) {
        delete spots.value[id]
      }
    }
    for (const { id, at } of open) {
      if (!spots.value[id]) {
        place(id, at)
      }
    }
  }, { immediate: true })

  function take (id: string | number, event: PointerEvent) {
    const head = event.currentTarget as HTMLElement
    const { clientX: fromX, clientY: fromY } = event
    const spot = spots.value[id] ?? { x: 0, y: 0 }
    const wide = head.offsetWidth
    const move = ({ clientX, clientY }: PointerEvent) => {
      spots.value = { ...spots.value, [id]: inside(spot.x + clientX - fromX, spot.y + clientY - fromY, wide) }
    }
    const end = () => {
      head.removeEventListener('pointermove', move)
      head.removeEventListener('pointerup', end)
      head.removeEventListener('pointercancel', end)
    }
    head.setPointerCapture(event.pointerId)
    head.addEventListener('pointermove', move)
    head.addEventListener('pointerup', end)
    head.addEventListener('pointercancel', end)
  }

  const order = computed(() => new Map(windows.value.map(({ id }, i) => [id, i])))
  /** In an order of their own, for the one that is touched not to be taken out of the page and put in again. */
  const shown = computed(() => windows.value.toSorted((a, b) => String(a.id).localeCompare(String(b.id))).flatMap(({ id }): Open[] => {
    const { x, y } = spots.value[id] ?? { x: -9999, y: 0 }
    const at = { id, x, y, order: order.value.get(id)! }
    if (typeof id === 'string') {
      const station = stations.value.find(({ aas }) => aas === id)
      return station ? [{ ...at, title: station.name, where: station.where, station, facts: [] }] : []
    }
    const shuttle = message.value?.shuttles.find(shuttle => shuttle.id === id)
    const facts: [string, string][] = shuttle
      ? [
        ['State', shuttle.state],
        ['Carries', shuttle.unit ?? 'nothing known'],
        ['Stands at', shuttle.x === undefined ? 'no position yet' : `${shuttle.x.toFixed(1)}, ${shuttle.y?.toFixed(1)} mm`],
        ['Turned', shuttle.rz === undefined ? '–' : `${shuttle.rz.toFixed(1)}°`],
        ['Mover', shuttle.xbot ?? '–'],
      ]
      : [['State', 'not on the table']]
    return [{ ...at, title: `Shuttle ${id}`, where: fresh.value ? 'As the planar controller has it' : 'As it was last heard of', facts }]
  }))
</script>

<style scoped>
.window { position: absolute; top: 0; left: 0; display: flex; flex-direction: column; width: 352px; max-width: calc(100% - 16px); max-height: min(100% - 16px, 440px); border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 8px; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); box-shadow: 0 6px 22px rgba(0, 0, 0, .22); }
header { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 12px; cursor: grab; touch-action: none; border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
header:active { cursor: grabbing; }
.names { flex: 1; min-width: 0; }
.inside { overflow: auto; padding: 12px; }
th { width: 96px; font-weight: 500; }
</style>
