<template>
  <v-container class="pa-0" fluid>
    <v-card class="mb-4" variant="outlined">
      <v-card-title class="text-subtitle-1">Process graph</v-card-title>

      <v-card-subtitle class="text-wrap">
        Every process of the unit, side by side. A lane holds the processes one kind of resource runs. A filled card
        realises a step of the product's Bill of Process; an outlined card is one the resources need (a move, a load,
        occupying or releasing). A dashed edge is guarded: it is followed only on the outcome or condition it names.
      </v-card-subtitle>

      <v-alert
        v-if="error"
        class="ma-3"
        density="compact"
        type="warning"
        variant="tonal"
      >{{ error }}</v-alert>

      <template v-else>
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
        </div>

        <div aria-label="Process graph" class="process-canvas" role="region">
          <VueFlow
            :id="flowId"
            :edges="flowEdges"
            :max-zoom="1.5"
            :min-zoom="0.1"
            :nodes="flowNodes"
            :nodes-connectable="false"
            :nodes-draggable="false"
            @nodes-initialized="fit"
          >
            <Background :gap="20" pattern-color="#aebbc5" />
            <Controls :show-interactive="false" />

            <template #node-lane="{ data }">
              <div class="process-lane" :style="{ borderColor: data.colour, height: `${data.height}px`, width: `${data.width}px` }">
                <span class="process-lane__label" :style="{ color: data.colour }">{{ data.label }}</span>
              </div>
            </template>

            <template #node-process="{ data }">
              <div
                class="process-node"
                :class="{ 'process-node--product': data.origin === 'product' }"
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
      </template>
    </v-card>
  </v-container>
</template>

<script lang="ts" setup>
  import type { Edge, Node } from '@vue-flow/core'
  import { Background } from '@vue-flow/background'
  import { Controls } from '@vue-flow/controls'
  import { Handle, MarkerType, Position, useVueFlow, VueFlow } from '@vue-flow/core'
  import { columns, laneColour, layout, PROCESS_STRUCTURE, type ProcessGraph, readProcessGraph } from './ProcessStructure/processGraph'
  import '@vue-flow/core/dist/style.css'
  import '@vue-flow/core/dist/theme-default.css'
  import '@vue-flow/controls/dist/style.css'

  // The ProcessStructure 2.0 of a Process AAS (plan D54): its processes in lanes by the resource type that runs them,
  // marked by where they come from, with the guarded edges. Later part of the project's unified module page, with all
  // processes selectable (execution plan, D54 (4)).
  defineOptions({
    name: 'ProcessStructure',
    semanticId: PROCESS_STRUCTURE,
  })

  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
  })

  const WIDTH = 220
  const HEIGHT = 90
  const CARD = { width: 190, height: 70 }
  const flowId = `process-structure-${useId()}`
  const { fitView } = useVueFlow({ id: flowId })

  const reading = computed((): { graph: ProcessGraph, error: string } => {
    try {
      return { graph: readProcessGraph(props.submodelElementData ?? {}), error: '' }
    } catch (error_) {
      return { graph: { processes: [], edges: [], lanes: [] }, error: (error_ as Error).message }
    }
  })
  const graph = computed(() => reading.value.graph)
  const error = computed(() => reading.value.error)
  const product = computed(() => graph.value.processes.filter(p => p.origin === 'product').length)

  const flowNodes = computed((): Node[] => {
    const { placed, laneTops, laneHeights } = layout(graph.value, WIDTH, HEIGHT)
    const span = (Math.max(0, ...columns(graph.value).values()) + 1) * WIDTH + 40
    const lanes: Node[] = graph.value.lanes.map((lane, i) => ({
      id: `lane:${lane}`,
      type: 'lane',
      position: { x: -40, y: laneTops[i]! - 10 },
      selectable: false,
      zIndex: -1,
      data: { label: lane, colour: laneColour(i), height: laneHeights[i]! + 0, width: span },
    }))
    const at = new Map(placed.map(p => [p.name, p]))
    const processes: Node[] = graph.value.processes.map(p => {
      const where = at.get(p.name)!
      return {
        id: p.name,
        type: 'process',
        position: { x: where.x, y: where.y + (HEIGHT - CARD.height) / 2 - 10 },
        data: {
          ...p,
          colour: laneColour(where.lane),
          tooltip: `${p.name}: ${p.capability} on ${p.role} (${p.resourceType}); ${p.origin === 'product' ? `the product's step ${p.refines}` : 'needed by the resources'}`,
        },
      }
    })
    return [...lanes, ...processes]
  })

  const flowEdges = computed((): Edge[] => graph.value.edges.map(e => {
    const guard = e.outcome ?? (e.condition ? `if ${e.condition}` : undefined)
    return {
      id: e.name,
      source: e.first,
      target: e.second,
      type: 'smoothstep',
      markerEnd: MarkerType.ArrowClosed,
      ...(guard ? { label: guard, style: { strokeDasharray: '6 4' }, labelBgStyle: { fillOpacity: 0.85 } } : {}),
    }
  }))

  function fit (): void {
    void nextTick(() => fitView({ padding: 0.1, maxZoom: 1 }))
  }
</script>

<style scoped>
  .process-canvas {
    height: 560px;
    width: 100%;
  }

  .process-lane {
    border-left: 4px solid;
    border-radius: 4px;
    background: rgba(127, 127, 127, 0.06);
    pointer-events: none;
  }

  .process-lane__label {
    font-size: 12px;
    font-weight: 600;
    padding: 2px 8px;
  }

  .process-node {
    display: flex;
    flex-direction: column;
    justify-content: center;
    width: 190px;
    height: 70px;
    padding: 4px 10px;
    border: 2px solid;
    border-radius: 6px;
    background: rgb(var(--v-theme-surface));
    color: rgb(var(--v-theme-on-surface));
  }

  .process-node--product {
    color: #fff;
  }
</style>
