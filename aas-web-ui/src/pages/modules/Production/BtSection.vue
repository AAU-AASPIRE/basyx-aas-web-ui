<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">BT orchestrator</h1>
        <p class="text-body-medium">The tasks the behaviour tree runs, what each does or waits for, and the tree of the one chosen. What each one did, and when, is in the <router-link :to="{ path: `${BASE}/trace`, query: traced }">execution trace</router-link>.</p>
      </div>

      <v-spacer />

      <div class="d-flex align-center ga-2 flex-wrap">
        <v-chip :color="connected ? stateColor(line?.state) : 'grey'" size="small" variant="flat">Line: {{ connected ? line?.state : 'not connected' }}</v-chip>
        <v-chip v-if="view?.product" size="small" variant="tonal">{{ view.product.name }}</v-chip>
        <v-chip v-if="order" size="small" :to="`${BASE}/orders`" variant="tonal">{{ order }}</v-chip>
        <v-chip v-if="batch" size="small" variant="tonal">{{ batch }}</v-chip>
      </div>
    </div>

    <v-card
      v-if="questions.length > 0"
      border
      class="mb-4"
      flat
      rounded="lg"
      title="To be looked at"
    >
      <v-card-text class="pb-0">What came of these calls is not known. Look at the machine: once it stands still and is safe, confirm. What has failed then lets go of what it holds.</v-card-text>

      <v-list density="compact" lines="two">
        <v-list-item v-for="call in questions" :key="call.call" :title="questionTitle(call)">
          <template #prepend><v-icon color="warning" icon="mdi-help-circle-outline" /></template>

          <v-list-item-subtitle>{{ call.answered ? 'Answered, but what followed was not recorded' : 'No answer: it may be lost, or the machine may still be at it' }}</v-list-item-subtitle>

          <details v-if="call.message || call.error" class="text-body-small">
            <summary>What was reported</summary>
            <div class="reported">{{ call.message || call.error }}</div>
          </details>

          <template #append><v-btn v-if="!call.answered" size="small" variant="tonal" @click="asked = call">Confirm</v-btn></template>
        </v-list-item>
      </v-list>
    </v-card>

    <v-alert
      v-model="held"
      class="mb-4"
      closable
      density="compact"
      type="info"
      variant="tonal"
    >Confirmed. The batch that made the call has ended, so what it held stays occupied until somebody releases it: the operation Release in each machine's AAS.</v-alert>

    <v-empty-state
      v-if="line && line.orchestrator !== 'bt'"
      icon="mdi-account-network-outline"
      text="The agents run the line now. The behaviour tree is put in charge on the Live page, with the line Idle or Stopped."
      title="The behaviour tree is not in charge"
    />

    <v-alert
      v-else-if="error"
      density="compact"
      type="warning"
      variant="tonal"
    >What the behaviour tree does is not known: {{ error }}</v-alert>

    <template v-else-if="view && (process.steps.size > 0 || view.units.length > 0)">
      <v-card
        border
        class="mb-4"
        flat
        rounded="lg"
        title="Tasks"
      >
        <v-card-text>
          <p v-if="view.units.length === 0" class="text-body-medium">None has started yet.</p>
          <TaskList :chosen="task?.task" :process="process" :view="view" @choose="picked = $event" />
        </v-card-text>
      </v-card>

      <v-card
        v-if="task"
        border
        class="mb-4"
        flat
        rounded="lg"
        :title="`The tree of ${unitName(view, task.task)}`"
      >
        <v-card-text v-if="groups.length > 0">
          <TaskTree
            :chosen="stepShown?.name"
            :groups="groups"
            :unit="task"
            :view="view"
            @choose="stayed = stayed === $event ? undefined : $event"
          />

          <StepInside
            v-if="stepShown"
            class="mt-4"
            :following="stayed === undefined"
            :process="process"
            :step="stepShown"
            :unit="task"
            :view="view"
            @follow="stayed = undefined"
          />
        </v-card-text>

        <v-card-text v-else>This bt-controller does not tell its trees: it is older than this page, or the process was not compiled from a graph.</v-card-text>
      </v-card>

      <v-card
        v-if="process.stops.length > 0"
        border
        class="mb-4"
        flat
        rounded="lg"
        title="The process"
      >
        <v-card-text><ProcessStrip :process="process" :view="view" /></v-card-text>
      </v-card>

      <v-row>
        <v-col cols="12" lg="6">
          <v-card border flat rounded="lg" title="The last schedules">
            <v-table density="compact">
              <thead><tr><th>When</th><th>Why</th><th>What became of it</th><th>Computed in</th></tr></thead>

              <tbody>
                <tr v-for="solve in solves" :key="solve.at">
                  <td class="text-no-wrap">{{ clock(solve.at) }}</td>
                  <td>{{ solve.why }}</td>
                  <td>{{ solve.result }}<div v-for="change in solve.changes" :key="change" class="text-medium-emphasis">{{ change }}</div></td>
                  <td class="text-no-wrap">{{ solve.took.toFixed(1) }} s</td>
                </tr>
              </tbody>
            </v-table>

            <v-card-text v-if="solves.length === 0">This batch runs without a schedule: each {{ nounOf(view) }} takes a resource as soon as it is free.</v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" lg="6">
          <v-card border flat rounded="lg" title="Resources">
            <v-table density="compact">
              <thead><tr><th>Resource</th><th>There now</th><th>Next</th><th>State</th><th /></tr></thead>

              <tbody>
                <tr v-for="row in rows" :key="row.id">
                  <td><span class="text-no-wrap">{{ row.name }}</span><div v-if="row.handed" class="text-medium-emphasis">{{ row.handed.given ? 'with' : 'goes to' }} {{ row.handed.by }}</div></td>
                  <td class="text-no-wrap">{{ row.on ?? '–' }}<span v-if="row.doing" class="text-medium-emphasis"> · {{ row.doing }}</span></td>
                  <td>{{ row.next.join(', ') || '–' }}<span v-if="row.later > 0" class="text-medium-emphasis"> and {{ row.later }} more</span></td>

                  <td><v-chip
                        v-if="row.machine"
                        :color="row.machine.connected === false ? 'error' : stateColor(row.machine.state ?? undefined)"
                        size="x-small"
                        :title="row.machine.why"
                        variant="tonal"
                      >{{ machineState(row.machine) }}</v-chip>

                    <span v-else class="text-medium-emphasis">not known</span></td>

                  <td class="text-no-wrap text-right">
                    <v-btn
                      v-if="row.handed"
                      :loading="sending === row.id"
                      size="x-small"
                      variant="tonal"
                      @click="takeBack(row.id)"
                    >Take back</v-btn>

                    <v-btn v-else-if="row.kept" size="x-small" variant="text" @click="handing = row">Hand over</v-btn>
                  </td>
                </tr>
              </tbody>
            </v-table>

            <v-alert
              v-if="notTaken"
              class="ma-3"
              density="compact"
              type="error"
              variant="tonal"
            >{{ notTaken }}</v-alert>

            <v-card-text v-if="view.keeps?.length">The order has its modules until it ends. One that somebody has to work at is handed over: what is there is finished first, and the others wait for it.</v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <v-empty-state
      v-else-if="view"
      icon="mdi-file-tree-outline"
      title="No batch"
    >
      <template #text>The behaviour tree runs no batch now. An order is placed and released on the <router-link :to="`${BASE}/orders`">Orders</router-link> page.</template>
    </v-empty-state>

    <v-dialog v-model="handingOver" max-width="460">
      <v-card v-if="handing" :title="`Hand over ${handing.name}`">
        <v-card-text>
          <p class="mb-3">The order goes on. {{ handing.on ? `Once ${handing.on} is done there,` : 'Then' }} the module is released and can be used by hand. Each {{ nounOf(view!) }} that needs it waits until it is taken back.</p>

          <v-text-field
            v-model="who"
            autofocus
            class="mb-3"
            density="compact"
            hide-details
            label="Who gets it"
            variant="outlined"
          />

          <v-text-field
            v-model="why"
            density="compact"
            hint="Journaled with the hand-over."
            label="What for"
            variant="outlined"
          />

          <v-alert v-if="refused" density="compact" type="error" variant="tonal">{{ refused }}</v-alert>
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn @click="handing = undefined">Cancel</v-btn>

          <v-btn
            color="primary"
            :disabled="!who.trim() || !why.trim()"
            :loading="sending !== ''"
            variant="flat"
            @click="handedOver"
          >Hand over</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="asking" max-width="460">
      <v-card v-if="asked" :title="questionTitle(asked)">
        <v-card-text>
          <p class="mb-3">You have looked at the machine, it stands still and is safe. The line goes on from there.</p>

          <v-text-field
            v-model="why"
            autofocus
            density="compact"
            hint="Journaled with your confirmation."
            label="What you saw"
            variant="outlined"
          />

          <v-alert v-if="refused" density="compact" type="error" variant="tonal">{{ refused }}</v-alert>
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn @click="asked = undefined">Cancel</v-btn>

          <v-btn
            color="primary"
            :disabled="!why.trim()"
            :loading="sending !== ''"
            variant="flat"
            @click="confirmed"
          >Confirm</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script setup lang="ts">
  import type { CallInQuestion } from './gateway'
  import type { ResourceRow } from './units'
  import ProcessStrip from './components/ProcessStrip.vue'
  import StepInside from './components/StepInside.vue'
  import TaskList from './components/TaskList.vue'
  import TaskTree from './components/TaskTree.vue'
  import { batchLabel, machineState } from './gateway'
  import { stateColor } from './health'
  import { BASE } from './sections'
  import { groupsOf, stepNow } from './tree'
  import { nounOf, resourceRows, route as routeOf, short, solveLabel, unitName } from './units'
  import { useGateway } from './useGateway'
  import { useUnits } from './useUnits'

  const { view: line, connected, url, sending, confirm, handOver } = useGateway()
  const { view, error } = useUnits(url)

  // The process stays the same while a batch runs: made anew only for another one.
  const key = computed(() => `${view.value?.run} ${view.value?.process} ${view.value?.steps?.length ?? 0}`)
  const process = shallowRef(routeOf())
  const groups = shallowRef(groupsOf(process.value))
  watch(key, () => {
    process.value = routeOf(view.value?.steps, view.value?.edges)
    groups.value = groupsOf(process.value, view.value?.branches)
  }, { immediate: true })

  // The task whose tree is shown: the one picked, else the first that runs, until it has ended; then it stays until another runs.
  const picked = ref<string>()
  const task = computed(() => {
    const units = view.value?.units ?? []
    return units.find(unit => unit.task === picked.value) ?? units.find(unit => unit.state === 'running' || unit.state === 'releasing') ?? units.at(-1)
  })
  // The step whose inside is shown: what the task does now, or the one a person clicked, until they follow again or take another task.
  const stayed = ref<string>()
  const now = ref<string>()
  watch(() => task.value?.task, () => {
    stayed.value = undefined
    now.value = undefined
  })
  watch(task, unit => {
    now.value = unit && stepNow(unit, process.value, now.value)
  }, { immediate: true })
  const stepShown = computed(() => process.value.steps.get(stayed.value ?? now.value ?? ''))

  const order = computed(() => short(view.value?.order) || undefined)
  const batch = computed(() => batchLabel(line.value?.controller))
  const traced = computed(() => view.value?.order ? { batch: view.value.order } : {})
  const rows = computed(() => view.value ? resourceRows(view.value, process.value, line.value?.machines) : [])
  const solves = computed(() => (view.value?.solves ?? []).toReversed().map(solve => ({ ...solve, ...solveLabel(solve, view.value!) })))
  const clock = (at: number) => new Date(at * 1000).toLocaleTimeString()

  const questions = computed(() => line.value?.controller?.in_question?.calls ?? [])
  const asked = ref<CallInQuestion>()
  const asking = computed({ get: () => asked.value !== undefined, set: open => {
    if (!open) asked.value = undefined
  } })
  const why = ref('')
  const refused = ref('')
  const held = ref(false) // confirmed, but nothing lets go of what the unit holds
  // A module of the running order that somebody is to work at, and who.
  const handing = ref<ResourceRow>()
  const handingOver = computed({ get: () => handing.value !== undefined, set: open => {
    if (!open) handing.value = undefined
  } })
  const who = ref('')
  const notTaken = ref('')
  watch([asked, handing], () => {
    why.value = ''
    refused.value = ''
    notTaken.value = ''
  })

  async function handedOver () {
    try {
      const answer = await handOver(handing.value!.id, why.value.trim(), who.value.trim())
      if (answer.accepted) {
        handing.value = undefined
      } else {
        refused.value = answer.refused ?? 'It was not taken.'
      }
    } catch (error_) {
      refused.value = String(error_)
    }
  }

  async function takeBack (resource: string) {
    try {
      const answer = await handOver(resource, 'taken back on the page')
      notTaken.value = answer.accepted ? '' : answer.refused ?? 'It was not taken.'
    } catch (error_) {
      notTaken.value = String(error_)
    }
  }

  function questionTitle (call: CallInQuestion): string {
    const unit = view.value?.units.find(unit => unit.unit === call.unit)
    const machine = short((call.capability || call.operation || '').split('/submodels/', 1)[0])
    return `${short(call.capability) || 'A call'}${machine ? ` on ${machine}` : ''}${unit ? ` for ${unitName(view.value!, unit.task)}` : ''}`
  }

  async function confirmed () {
    try {
      const answer = await confirm(asked.value!.call, why.value.trim())
      if (answer.accepted) {
        asked.value = undefined
        held.value = answer.release?.startsWith('none') ?? false
      } else {
        refused.value = answer.refused ?? 'It was not taken.'
      }
    } catch (error_) {
      refused.value = String(error_)
    }
  }
</script>

<style scoped>
  .reported {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
