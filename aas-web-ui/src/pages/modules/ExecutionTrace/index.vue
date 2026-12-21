<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Execution trace</h1>
        <p class="text-body-medium">What the executors did to each unit and why: its steps, their phases and checks, each against the scheduler's plan, and over a batch the causes of its lost time.</p>
      </div>

      <v-spacer />

      <v-select
        v-model="range"
        density="compact"
        hide-details
        :items="ranges"
        label="Range"
        style="max-width: 160px"
        variant="outlined"
      />

      <v-autocomplete
        v-model="batch"
        clearable
        density="compact"
        hide-details
        :items="batches"
        label="Batch"
        style="max-width: 260px"
        variant="outlined"
      />

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="load">Refresh</v-btn>
    </div>

    <v-alert
      v-if="disabled"
      class="mb-3"
      density="compact"
      type="info"
      variant="tonal"
    >The trace is not configured: the web UI's server needs TRACE_INFLUX_TOKEN (or CONFIGURATOR_INFLUX_TOKEN) and InfluxDB's bucket execution.</v-alert>

    <v-alert
      v-if="error"
      class="mb-3"
      closable
      density="compact"
      type="warning"
      variant="tonal"
      @click:close="error = ''"
    >{{ error }}</v-alert>

    <v-tabs v-model="tab" class="mb-4" color="primary">
      <v-tab prepend-icon="mdi-chart-gantt" value="units">Units</v-tab>
      <v-tab :disabled="!batch" prepend-icon="mdi-fish" value="batch">Batch</v-tab>
    </v-tabs>

    <template v-if="tab === 'units'">
      <v-row>
        <v-col cols="12" lg="3">
          <v-card class="task-list">
            <v-list density="compact" :selected="[taskId]" @update:selected="open(($event as string[])[0])">
              <v-list-item v-for="row in shown" :key="row.task" :value="row.task">
                <template #prepend><v-icon :color="statusColor[String(row.status)]" :icon="statusIcon[String(row.status)] ?? 'mdi-help-circle'" size="18" /></template>
                <v-list-item-title>{{ shortName(row.task) }}</v-list-item-title>
                <v-list-item-subtitle>{{ row.kind || 'production' }}<template v-if="row.batch"> · {{ row.batch }}</template> · {{ seconds((row.duration ?? 0) / 1000) }} · {{ new Date(row.start).toLocaleTimeString() }}</v-list-item-subtitle>
              </v-list-item>

              <v-list-item v-if="shown.length === 0 && !loading" subtitle="No tasks traced in this range." />
            </v-list>
          </v-card>
        </v-col>

        <v-col cols="12" lg="9">
          <v-card class="pa-4">
            <v-progress-linear v-if="taskLoading" class="mb-2" indeterminate />
            <UnitTrace v-if="taskView" :tasks="tasks.map(row => row.task)" :view="taskView" @open-task="open" />
            <div v-else class="text-body-medium text-medium-emphasis">Choose a task.</div>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <template v-else>
      <v-progress-linear v-if="batchLoading" class="mb-2" indeterminate />
      <BatchTrace v-if="batchView" :view="batchView" @open-task="openFromBatch" />
    </template>
  </v-container>
</template>

<script setup lang="ts">
  import type { BatchView, TaskRow, TaskView } from './trace'
  import { useRoute } from 'vue-router'
  import BatchTrace from './BatchTrace.vue'
  import { seconds, shortName, statusColor, statusIcon, traceGet } from './trace'
  import UnitTrace from './UnitTrace.vue'
  defineOptions({ inheritAttrs: false, moduleTitle: 'Execution Trace', isDesktopModule: true, isOnlyVisibleWithSelectedAas: false })

  const ranges = [{ title: 'Last hour', value: '-1h' }, { title: 'Last day', value: '-1d' }, { title: 'Last week', value: '-7d' }, { title: 'Last 30 days', value: '-30d' }]
  // An order opens its own trace: ?batch=<the Order AAS id>&range=<-1h, -1d, -7d, -30d> (the Orders module's Trace).
  const route = useRoute()
  const asked = (name: string) => typeof route.query[name] === 'string' ? route.query[name] as string : undefined
  const range = ref(ranges.some(r => r.value === asked('range')) ? asked('range')! : '-1d')
  const batch = ref<string | null>(asked('batch') ?? null)
  const tab = ref<'units' | 'batch'>(batch.value ? 'batch' : 'units')
  const tasks = ref<TaskRow[]>([])
  const taskId = ref('')
  const taskView = ref<TaskView>()
  const batchView = ref<BatchView>()
  const loading = ref(false), taskLoading = ref(false), batchLoading = ref(false)
  const error = ref(''), disabled = ref(false)
  const batches = computed(() => [...new Set([...tasks.value.map(row => row.batch), batch.value].filter(Boolean))])
  const shown = computed(() => tasks.value.filter(row => !batch.value || row.batch === batch.value))

  async function load () {
    loading.value = true
    error.value = ''
    try {
      disabled.value = !(await traceGet<{ enabled: boolean }>('status', {})).enabled
      if (disabled.value) {
        return
      }
      tasks.value = (await traceGet<{ tasks: TaskRow[] }>('tasks', { start: range.value })).tasks
      if (!taskId.value && shown.value[0]) {
        await open(shown.value[0].task)
      } else if (taskId.value) {
        await open(taskId.value)
      }
      if (tab.value === 'batch') {
        await loadBatch()
      }
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      loading.value = false
    }
  }

  async function open (task: string | undefined) {
    if (!task) {
      return
    }
    taskId.value = task
    taskLoading.value = true
    try {
      taskView.value = await traceGet<TaskView>('task', { task, start: range.value })
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      taskLoading.value = false
    }
  }

  async function openFromBatch (task: string) {
    tab.value = 'units'
    await open(task)
  }

  async function loadBatch () {
    if (!batch.value) {
      return
    }
    batchLoading.value = true
    try {
      batchView.value = await traceGet<BatchView>('batch', { batch: batch.value, start: range.value })
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      batchLoading.value = false
    }
  }

  watch(range, load)
  watch([batch, tab], () => {
    if (tab.value === 'batch') {
      loadBatch()
    }
  })
  watch(batch, value => {
    if (!value && tab.value === 'batch') {
      tab.value = 'units'
    }
  })
  onMounted(load)
</script>

<style scoped>
.task-list { max-height: 75vh; overflow: auto; }
</style>
