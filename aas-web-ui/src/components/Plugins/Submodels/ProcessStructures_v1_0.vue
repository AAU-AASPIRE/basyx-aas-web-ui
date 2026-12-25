<template>
  <v-container class="pa-0" fluid>
    <v-card class="mb-4" variant="outlined">
      <v-card-title class="text-subtitle-1">Process graph</v-card-title>

      <v-card-subtitle class="text-wrap">
        Every process of the unit, side by side. A lane holds the processes one kind of resource runs. A filled card
        realises a step of the product's Bill of Process; an outlined card is one the resources need (a move, a load,
        occupying or releasing). A dashed edge is guarded: it is followed only on the outcome or condition it names.
        A dotted edge lets the two overlap: the second may start with the first, or ends no earlier than it.
        Click a process to follow its edges.
      </v-card-subtitle>

      <v-alert
        v-if="error"
        class="ma-3"
        density="compact"
        type="warning"
        variant="tonal"
      >{{ error }}</v-alert>

      <template v-else>
        <div v-if="structures.length > 1" class="px-4 pb-2">
          <v-select
            v-model="chosen"
            density="compact"
            hide-details
            item-title="title"
            item-value="name"
            :items="structures"
            label="Way to make the product"
            variant="outlined"
          />
        </div>

        <div class="d-flex flex-wrap ga-2 px-4 pb-2">
          <v-chip
            v-for="(lane, i) in graph.lanes"
            :key="lane"
            :color="laneColour(i)"
            label
            size="small"
            variant="tonal"
          >{{ lane }} · {{ graph.processes.filter(p => p.resourceType === lane).length }}</v-chip>

          <v-chip label size="small" variant="flat">Bill of Process · {{ product }}</v-chip>
          <v-chip label size="small" variant="outlined">Resources · {{ graph.processes.length - product }}</v-chip>

          <v-spacer />

          <v-btn
            v-if="selected"
            prepend-icon="mdi-close"
            size="small"
            variant="text"
            @click="selected = ''"
          >{{ selected }}</v-btn>

          <v-btn
            :aria-label="full ? 'Leave full screen' : 'Full screen'"
            :icon="full ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'"
            size="small"
            variant="text"
            @click="toggleFull"
          />
        </div>

        <Teleport :disabled="!full" to=".v-application">
          <div aria-label="Process graph" class="process-canvas" :class="{ 'process-canvas--full': full }" role="region">
            <v-btn
              v-if="full"
              aria-label="Leave full screen"
              class="process-canvas__close"
              icon="mdi-fullscreen-exit"
              size="small"
              @click="toggleFull"
            />

            <VueFlow
              :id="flowId"
              :edges="flowEdges"
              :max-zoom="1.5"
              :min-zoom="0.1"
              :nodes="flowNodes"
              :nodes-connectable="false"
              :nodes-draggable="false"
              @node-click="({ node }) => select(node.id)"
              @nodes-initialized="fit"
              @pane-click="selected = ''"
            >
              <Background :gap="20" pattern-color="#aebbc5" />
              <Controls :show-interactive="false" />

              <template #node-lane="{ data }">
                <div
                  class="process-lane"
                  :class="{ 'process-lane--odd': data.index % 2 === 1 }"
                  :style="{ '--lane-colour': data.colour, height: `${data.height}px`, width: `${data.width}px` }"
                />
              </template>

              <template #node-lane-head="{ data }">
                <div class="process-lane-head" :style="{ height: `${data.height}px`, transform: `translateX(${pinShift}px)` }">
                  <span class="process-lane-head__bar" :style="{ background: data.colour }" />
                  <span class="process-lane-head__label" :style="{ background: data.colour, maxWidth: `${GUTTER - 24}px` }">{{ data.label }}</span>
                </div>
              </template>

              <template #node-process="{ data }">
                <div
                  class="process-node"
                  :class="{ 'process-node--product': data.origin === 'product', 'process-node--dimmed': selected && !near.has(data.name), 'process-node--selected': selected === data.name }"
                  :style="{ borderColor: data.colour, background: data.origin === 'product' ? data.colour : undefined }"
                  :title="data.tooltip"
                >
                  <Handle :position="Position.Left" type="target" />
                  <span class="font-weight-medium text-truncate">{{ data.title }}</span>
                  <span class="text-caption text-truncate">{{ data.capability }} · {{ data.role }}</span>
                  <span v-if="data.refines" class="text-caption text-truncate">refines {{ data.refines }}</span>
                  <Handle :position="Position.Right" type="source" />
                </div>
              </template>
            </VueFlow>

          </div>
        </Teleport>
      </template>
    </v-card>
  </v-container>
</template>

<script lang="ts" setup>
  import type { Edge, Node } from '@vue-flow/core'
  import { Background } from '@vue-flow/background'
  import { Controls } from '@vue-flow/controls'
  import { Handle, MarkerType, Position, useVueFlow, VueFlow } from '@vue-flow/core'
  import { columns, drawnEdges, laneColour, layout, PROCESS_STRUCTURES, type ProcessGraph, readProcessStructures, type Relation, type StructureView } from './ProcessStructure/processGraph'
  import '@vue-flow/core/dist/style.css'
  import '@vue-flow/core/dist/theme-default.css'
  import '@vue-flow/controls/dist/style.css'

  // The ProcessStructures of a Process AAS (plan D54, D77), one shown at a time: its processes in lanes by the resource type that runs them,
  // marked by where they come from, with the guarded edges. Later part of the project's unified module page, with all
  // processes selectable (execution plan, D54 (4)).
  defineOptions({
    name: 'ProcessStructures',
    semanticId: PROCESS_STRUCTURES,
  })

  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
  })

  const RELATIONS: Record<Relation, string> = { StartToStart: 'starts with it', EndToEnd: 'ends after it', Overlap: 'overlaps it' }
  const WIDTH = 270 // a column: a card and the room its edges curve in
  const HEIGHT = 92
  const CARD = { width: 180, height: 72 }
  const GUTTER = 170 // the lanes' names, left of the cards
  const flowId = `process-structure-${useId()}`
  const READABLE = 0.6 // the least zoom at which a card's text can be read
  const LANE_GAP = 6 // the space between two lanes' bands
  const { dimensions, fitView, setViewport, viewport } = useVueFlow({ id: flowId })

  const reading = computed((): { structures: StructureView[], error: string } => {
    try {
      return { structures: readProcessStructures(props.submodelElementData ?? {}), error: '' }
    } catch (error_) {
      return { structures: [], error: (error_ as Error).message }
    }
  })
  const structures = computed(() => reading.value.structures)
  const chosen = ref('') // the structure shown, by its name; the first until one is chosen
  const graph = computed((): ProcessGraph =>
    (structures.value.find(s => s.name === chosen.value) ?? structures.value[0])?.graph ?? { processes: [], edges: [], lanes: [] })
  watch(structures, all => {
    if (!all.some(s => s.name === chosen.value)) {
      chosen.value = all[0]?.name ?? ''
    }
  }, { immediate: true })
  const error = computed(() => reading.value.error)
  const product = computed(() => graph.value.processes.filter(p => p.origin === 'product').length)
  const selected = ref('')
  watch(chosen, () => {
    selected.value = ''
  })
  const full = ref(false)
  // The selected process and those its edges reach, one step each way.
  const near = computed(() => new Set([selected.value, ...graph.value.edges.flatMap(e =>
    e.first === selected.value ? [e.second] : (e.second === selected.value ? [e.first] : []))]))

  const laid = computed(() => layout(graph.value, WIDTH, HEIGHT))
  const span = computed(() => Math.max(0, ...columns(graph.value).values()) * WIDTH + CARD.width + GUTTER + 30)

  // Each lane a band tinted in its colour across the whole graph, the bands apart by a gap.
  const flowNodes = computed((): Node[] => {
    const { placed, laneTops, laneHeights } = laid.value
    const lanes: Node[] = graph.value.lanes.map((lane, i) => ({
      id: `lane:${lane}`,
      type: 'lane',
      position: { x: -GUTTER, y: laneTops[i]! + LANE_GAP / 2 },
      selectable: false,
      focusable: false,
      zIndex: -1,
      data: { label: lane, index: i, colour: laneColour(i), height: laneHeights[i]! - LANE_GAP, width: span.value },
    }))
    // A lane's bar and name, above the cards (they slide over them when pinned), letting clicks through.
    const heads: Node[] = graph.value.lanes.map((lane, i) => ({
      id: `lane-head:${lane}`,
      type: 'lane-head',
      position: { x: -GUTTER, y: laneTops[i]! + LANE_GAP / 2 },
      selectable: false,
      focusable: false,
      zIndex: 5,
      style: { pointerEvents: 'none' },
      data: { label: lane, colour: laneColour(i), height: laneHeights[i]! - LANE_GAP },
    }))
    const at = new Map(placed.map(p => [p.name, p]))
    const processes: Node[] = graph.value.processes.map(p => {
      const where = at.get(p.name)!
      return {
        id: p.name,
        type: 'process',
        position: { x: where.x, y: where.y + (HEIGHT - CARD.height) / 2 },
        data: {
          ...p,
          colour: laneColour(where.lane),
          tooltip: `${p.name}: ${p.capability} on ${p.role} (${p.resourceType}); ${p.origin === 'product' ? `the product's step ${p.refines}` : 'needed by the resources'}`,
        },
      }
    })
    return [...lanes, ...processes, ...heads]
  })

  // An edge curves (it does not share a channel with others) in the colour of the lane it leaves; a guarded one is
  // dashed and labelled with its guard, one whose processes may overlap dotted and labelled with how. With a process selected, what does not touch it (edge and label alike) is
  // greyed out, so of a branch's guards only the one into or out of the selection stands out.
  const flowEdges = computed((): Edge[] => {
    const laneOf = new Map(graph.value.processes.map(p => [p.name, graph.value.lanes.indexOf(p.resourceType)]))
    return drawnEdges(graph.value.edges).map(e => {
      const guard = e.outcome ?? (e.condition ? `if ${e.condition}` : undefined)
      const label = guard ?? (e.relation ? RELATIONS[e.relation] : undefined)
      const touched = selected.value !== '' && (e.first === selected.value || e.second === selected.value)
      const colour = laneColour(laneOf.get(e.first) ?? 0)
      return {
        id: e.name,
        source: e.first,
        target: e.second,
        type: 'default',
        markerEnd: { type: MarkerType.ArrowClosed, color: colour },
        zIndex: touched ? 10 : 0,
        style: {
          stroke: colour,
          strokeWidth: touched ? 2.5 : 1.25,
          opacity: selected.value && !touched ? 0.12 : 0.8,
          ...(guard ? { strokeDasharray: '6 4' } : (e.relation ? { strokeDasharray: '2 3' } : {})),
        },
        // Always given (vue-flow keeps a label an update leaves out), greyed out like the edge where it does not touch.
        label: label ?? '',
        labelStyle: { fill: colour, fontSize: touched ? '12px' : '11px', fontWeight: touched ? 600 : 400, opacity: selected.value && !touched ? 0.15 : 1 },
        labelBgStyle: { fillOpacity: selected.value && !touched ? 0.15 : 0.9 },
        labelShowBg: Boolean(label),
      }
    })
  })

  // How far a lane's bar and name slide right so they stay at the canvas's left edge once the gutter is panned out of
  // view (in the graph's units, so they scale with it), and a card's resource stays readable along a wide graph.
  const pinShift = computed(() => Math.max(0, Math.min(span.value - GUTTER, GUTTER - viewport.value.x / viewport.value.zoom)))

  function select (name: string): void {
    if (name.startsWith('lane:') || name.startsWith('lane-head:')) return
    selected.value = selected.value === name ? '' : name
  }

  function toggleFull (): void {
    full.value = !full.value
    fit()
  }

  // The whole graph where it fits readably; else its lanes fill the canvas's height, from its left end, and the rest is
  // panned to (a line's graph is several times wider than tall).
  function fit (): void {
    void nextTick(() => setTimeout(() => {
      const { laneHeights } = laid.value
      const width = span.value
      const height = laneHeights.reduce((sum, h) => sum + h, 0)
      const { width: w, height: h } = dimensions.value
      if (!w || !h || !height) {
        return
      }
      const zoom = Math.min(1, (w - 40) / width, (h - 40) / height)
      if (zoom >= READABLE) {
        void fitView({ padding: 0.05, maxZoom: 1 })
        return
      }
      const readable = Math.max(READABLE, Math.min(1, (h - 40) / height))
      void setViewport({ x: 20 + GUTTER * readable, y: (h - height * readable) / 2, zoom: readable })
    }, 60))
  }
</script>

<style scoped>
  .process-canvas {
    height: 60vh;
    min-height: 420px;
    width: 100%;
    position: relative;
  }

  .process-canvas--full {
    position: fixed;
    inset: 0;
    height: 100vh;
    z-index: 2000;
    background: rgb(var(--v-theme-background));
  }

  .process-canvas__close {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 10;
  }

  .process-lane {
    border: 1px solid color-mix(in srgb, var(--lane-colour) 45%, transparent);
    border-radius: 6px;
    background: color-mix(in srgb, var(--lane-colour) 9%, transparent);
    pointer-events: none;
  }

  .process-lane--odd {
    background: color-mix(in srgb, var(--lane-colour) 15%, transparent);
  }

  .process-lane-head {
    position: relative;
    width: 8px; /* the bar's: vue-flow shows no node it measures as 0 wide */
    pointer-events: none;
  }

  .process-lane-head__bar {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 8px;
    border-radius: 6px 0 0 6px;
  }

  .process-lane-head__label {
    position: absolute;
    top: 8px;
    left: 18px;
    padding: 3px 8px;
    border-radius: 4px;
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .process-node {
    display: flex;
    flex-direction: column;
    justify-content: center;
    width: 180px;
    height: 72px;
    line-height: 1.25;
    padding: 4px 10px;
    border: 2px solid;
    border-radius: 6px;
    background: rgb(var(--v-theme-surface));
    color: rgb(var(--v-theme-on-surface));
  }

  .process-node--product {
    color: #fff;
  }

  .process-node--dimmed {
    opacity: 0.25;
  }

  .process-node--selected {
    box-shadow: 0 0 0 3px rgba(var(--v-theme-primary), 0.5);
  }
</style>
