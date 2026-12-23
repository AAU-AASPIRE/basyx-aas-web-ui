<template>
  <v-card border flat rounded="lg" title="Catalogue">
    <v-card-text class="pt-0">
      <p class="text-body-small text-medium-emphasis mb-3">Drag a module onto the table, or click it to put it at the first free place.</p>

      <div class="catalogue">
        <button
          v-for="(item, kind) in KINDS"
          :key="kind"
          class="item"
          :title="`${item.does}, in about ${digits(item.time.mean, 1)} s`"
          type="button"
          @click="add(kind)"
          @pointerdown="take(kind, $event)"
        >
          <LinePicture :name="item.name" :size="64" />
          <span class="text-body-medium">{{ item.name }}</span>
          <span class="text-body-small text-medium-emphasis">{{ digits(item.time.mean, 1) }} s</span>
        </button>
      </div>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { Kind } from '../engine/config'
  import { KINDS } from '../engine/config'
  import { digits } from '../format'
  import { useSimulation } from '../useSimulation'

  const { addModule, view } = useSimulation()
  let dragged = false

  /** Dragged once the pointer has moved a little; else it is a click. */
  function take (kind: Kind, event: PointerEvent) {
    dragged = false
    if (event.button !== 0) {
      return
    }
    const { clientX, clientY } = event
    const element = event.currentTarget as HTMLElement
    element.releasePointerCapture?.(event.pointerId) // a touch would keep the moves here
    const ended = new AbortController()
    const { signal } = ended
    window.addEventListener('pointermove', move => {
      if (Math.hypot(move.clientX - clientX, move.clientY - clientY) > 5) {
        ended.abort()
        dragged = true
        view.value?.begin(kind, move)
      }
    }, { signal })
    window.addEventListener('pointerup', () => ended.abort(), { signal })
    window.addEventListener('pointercancel', () => ended.abort(), { signal })
  }

  function add (kind: Kind) {
    if (!dragged) {
      addModule(kind)
    }
    dragged = false
  }
</script>

<style scoped>
.catalogue { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.item {
  display: flex; flex-direction: column; align-items: center; padding: 8px 4px; border-radius: 8px; cursor: grab; background: none; color: inherit;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); touch-action: none; user-select: none;
}
.item:hover { border-color: rgb(var(--v-theme-primary)); }
.item:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.item :deep(img) { pointer-events: none; }
</style>
