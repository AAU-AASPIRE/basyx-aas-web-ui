<template>
  <div class="plan">
    <div class="switches">
      <v-switch
        v-if="layout?.places"
        v-model="places"
        color="primary"
        density="compact"
        hide-details
        label="Docks, queues and waiting places"
      />

      <v-switch
        v-model="frames"
        color="primary"
        density="compact"
        hide-details
        label="Coordinate frames"
      />
    </div>

    <TableBoard
      aria-label="The planar table with the modules round it"
      class="board"
      :frames="frames ? board.frames : undefined"
      :geometry="shape.geometry"
      :modules="board.modules"
      :places="places ? layout?.places : undefined"
      :robots="board.robots"
      :selected="picked"
      :shuttles="shuttles"
      @select="pick"
    />
  </div>
</template>

<script setup lang="ts">
  import TableBoard from '../../components/TableBoard.vue'
  import { boardShuttles } from '../../live'
  import { useSimulation } from '../useSimulation'

  /** The real line from above, to scale, with the places of the shuttles and the coordinate frames; also for a browser without 3D. */
  const { realLine, windows, openWindow } = useSimulation()
  const { board, shape, table: { message, layout, fresh } } = realLine.value!

  /** Grey once the stream is lost or quiet: where they were last seen. */
  const shuttles = computed(() => boardShuttles(message.value).map(item => fresh.value ? item : { ...item, color: '#9e9e9e' }))
  const picked = computed(() => {
    const id = windows.value.at(-1)?.id
    return typeof id === 'number' ? shuttles.value.find(({ number }) => number === id)?.id : id
  })
  function pick ({ kind, id }: { kind: 'module' | 'shuttle' | 'robot', id: string }) {
    const shuttle = kind === 'shuttle' ? shuttles.value.find(item => item.id === id)?.number : id
    if (shuttle !== undefined) {
      openWindow(shuttle)
    }
  }

  function kept (key: string) {
    const shown = ref(localStorage.getItem(key) !== 'false')
    watch(shown, show => localStorage.setItem(key, String(show)))
    return shown
  }
  const frames = kept('production.frames')
  const places = kept('production.places')
</script>

<style scoped>
.plan { position: absolute; inset: 0; display: flex; flex-direction: column; background: rgb(var(--v-theme-surface)); }
.switches { display: flex; flex-wrap: wrap; gap: 0 24px; padding: 4px 200px 0 16px; }
.plan .board { flex: 1; min-height: 0; max-height: none; }
</style>
