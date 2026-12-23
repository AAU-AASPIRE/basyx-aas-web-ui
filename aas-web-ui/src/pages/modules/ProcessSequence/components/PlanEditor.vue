<template>
  <v-empty-state v-if="!product?.id" icon="mdi-package-variant-closed" text="Choose a product above to open or create its process sequence." title="Select a product" />
  <v-progress-linear v-else-if="loading" aria-label="Loading process plan" indeterminate />

  <v-alert v-else-if="error" type="error" variant="tonal">
    {{ error }}
    <v-btn class="ml-2" variant="text" @click="reload">Retry</v-btn>
  </v-alert>

  <div v-else-if="plan && scope">
    <v-toolbar class="mb-2" color="cardHeader" density="compact" rounded="lg">
      <v-toolbar-title class="text-body-large">{{ rootName }}</v-toolbar-title>
      <v-chip class="mr-2" size="small">{{ dirty ? 'Unsaved draft' : `Saved revision ${plan?.revision}` }}</v-chip>
      <v-btn prepend-icon="mdi-download" size="small" @click="download()">Download draft</v-btn>
      <v-btn :disabled="saving" prepend-icon="mdi-refresh" size="small" @click="reload">Reload plans</v-btn>

      <v-btn
        :disabled="saving || matching"
        :loading="matching"
        prepend-icon="mdi-auto-fix"
        size="small"
        title="Bind every step without a resource to the skill that matches its required capabilities; where none does, plan one on a module that can carry it out"
        @click="runMatch"
      >Match and plan</v-btn>

      <v-btn
        :disabled="saving || drawing.length > 0"
        :loading="saving"
        prepend-icon="mdi-content-save-outline"
        size="small"
        :title="drawing.length > 0 ? 'The drawing is not a valid flow yet: fix it to save' : undefined"
        variant="tonal"
        @click="save"
      >Save draft</v-btn>
    </v-toolbar>

    <v-alert
      v-if="message"
      class="mb-2"
      closable
      density="compact"
      type="info"
      variant="tonal"
      @click:close="message = ''"
    >{{ message }}</v-alert>

    <p class="text-body-small mb-2">Editing the plan owned by {{ ownerName }}. Saved assembly changes appear in every parent that uses it.</p>

    <div :inert="saving">
      <SplitPanes
        ref="panes"
        left-label="product structure"
        right-label="selection details"
        storage-key="processPlan.splitSizes"
      >
        <template #left>
          <PlanTree :plan="plan" :selected-id="selectedScopeId" @select="selectedScopeId = $event" />
        </template>

        <v-card border class="h-100 overflow-y-auto" rounded="lg">
          <div class="d-flex align-center flex-wrap px-3 pt-2">
            <template v-for="(item, index) in breadcrumb" :key="item.id">
              <v-icon v-if="index" icon="mdi-chevron-right" size="small" />
              <v-btn size="small" variant="text" @click="selectedScopeId = item.id">{{ item.title }}</v-btn>
            </template>

            <v-spacer />
            <v-btn size="small" variant="text" @click="overview = !overview">{{ overview ? 'Edit sequence' : 'Combined steps' }}</v-btn>
            <v-btn prepend-icon="mdi-folder-plus-outline" size="small" variant="text" @click="dialog = true">New subprocess</v-btn>

            <v-btn
              :aria-label="panes?.focused ? 'Show the side panels' : 'Hide the side panels'"
              :icon="panes?.focused ? 'mdi-arrow-collapse-horizontal' : 'mdi-arrow-expand-horizontal'"
              size="small"
              :title="panes?.focused ? 'Show the product structure and the details again' : 'Hide the product structure and the details: the sequence gets the whole width'"
              variant="text"
              @click="panes?.focus(!panes.focused)"
            />
          </div>

          <v-card-text>
            <v-text-field
              v-model="scope.name"
              density="compact"
              hide-details
              label="Sequence name"
              variant="underlined"
            />

            <p class="text-body-small text-medium-emphasis mt-2">Follow the arrows from start to complete. Select a node to view its parameters; open a subprocess to explore its steps.</p>
          </v-card-text>

          <PlanOverview v-if="overview" :plan="plan" :scope-id="selectedScopeId" />

          <component
            :is="graph ?? PlanGraph"
            v-else
            :key="selectedScopeId"
            v-model="scope.nodes"
            :label="`${scope.name} sequence`"
            :material-scopes="plan.scopes"
            :processes="availableProcesses"
            :selected-id="selectedNodeId"
            :targets="targets"
            @change-type="(id: string, kind: PlanNode['kind']) => { selectedNodeId = id; changeType(kind) }"
            @issues="drawing = $event"
            @open="selectedScopeId = $event"
            @select="selectedNodeId = $event"
          />

        </v-card>

        <template #right>
          <PlanInspector
            v-model="selectedNode"
            :can-undo="canUndoType"
            :material-scopes="plan.scopes"
            :nodes="scope.nodes"
            :processes="availableProcesses"
            :resources="resources"
            :targets="targets"
            @change-type="changeType"
            @undo-type="undoTypeChange"
            @unwrap="removeCondition"
          />
        </template>
      </SplitPanes>
    </div>

    <PlanMatchResults v-model="showMatched" :outcomes="matched ?? []" />

    <v-dialog v-model="dialog" max-width="480">
      <v-card title="Create subprocess">
        <v-card-text>
          <p class="text-body-small mb-3">Create a reusable sequence under {{ scope.name }}. Add a call where it should run.</p>
          <v-text-field v-model="subprocessName" autofocus label="Subprocess name" @keydown.enter="createSubprocess" />
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialog = false">Cancel</v-btn>
          <v-btn color="primary" :disabled="!subprocessName.trim()" @click="createSubprocess">Create</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
  import type { PlanNode } from '../types/plan'
  import type { Component } from 'vue'
  import { usePlanWorkspace } from '../composables/usePlanWorkspace'
  import PlanGraph from './PlanGraph.vue'
  import PlanInspector from './PlanInspector.vue'
  import PlanMatchResults from './PlanMatchResults.vue'
  import PlanOverview from './PlanOverview.vue'
  import PlanTree from './PlanTree.vue'
  import SplitPanes from './SplitPanes.vue'

  /** What draws the sequence, with PlanGraph's props and events (the BPMN notation's PlanBpmnGraph). */
  defineProps<{ graph?: Component }>()

  const panes = useTemplateRef<InstanceType<typeof SplitPanes>>('panes')
  const dialog = ref(false)
  const subprocessName = ref('')
  const overview = ref(false)
  /** What keeps the graph's drawing from being a flow (a graph that is drawn freely says so): nothing to save yet. */
  const drawing = ref<string[]>([])
  const {
    plan, product, scope, selectedScopeId, selectedNodeId, selectedNode, loading, saving,
    error, message, dirty, targets, availableProcesses, resources, breadcrumb, ownerName,
    reload, addSubprocess, save, download, changeType, undoTypeChange, canUndoType, removeCondition,
    matching, matched, matchAll,
  } = usePlanWorkspace()
  const showMatched = ref(false)

  async function runMatch (): Promise<void> {
    await matchAll()
    showMatched.value = (matched.value?.length ?? 0) > 0
  }
  watch([selectedScopeId, overview], () => {
    drawing.value = []
  })

  const rootName = computed(() => plan.value?.scopes.find(item => item.id === plan.value?.rootScopeId)?.name)

  function createSubprocess (): void {
    if (!subprocessName.value.trim()) {
      return
    }
    addSubprocess(subprocessName.value)
    subprocessName.value = ''
    dialog.value = false
  }
</script>
