<template>
  <ModulePage
    text="The orders, and the chosen one: release it, follow its units, and see to what went wrong."
    title="Orders"
  >
    <template #actions>
      <v-chip
        v-if="manager"
        :color="manager.status === 'ok' ? 'success' : 'warning'"
        prepend-icon="mdi-lan-connect"
        size="small"
        variant="tonal"
      >{{ manager.backend }}</v-chip>

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="load">Refresh</v-btn>
      <v-btn color="primary" prepend-icon="mdi-plus" @click="router.push({ path: `${BASE}/new-order`, query: route.query })">New order</v-btn>
    </template>

    <v-alert
      v-if="unreachable"
      class="mb-3"
      density="compact"
      type="info"
      variant="tonal"
    >The order manager does not answer at /api/order-manager: run aaspire-tools' modorder and set the web UI's ORDER_MANAGER_URL to it ({{ unreachable }}).</v-alert>

    <v-alert
      v-if="error"
      class="mb-3"
      closable
      density="compact"
      type="warning"
      variant="tonal"
      @click:close="error = ''"
    >{{ error }}</v-alert>

    <v-row>
      <v-col cols="12" lg="4">
        <v-card class="pa-4">
          <div class="d-flex align-center ga-3 mb-2 flex-wrap">
            <v-card-title class="px-0 pt-0">Orders</v-card-title>
            <v-spacer />

            <v-btn-toggle v-model="filter" density="compact" mandatory variant="outlined">
              <v-btn value="active">Active</v-btn>
              <v-btn value="all">All</v-btn>
            </v-btn-toggle>
          </div>

          <v-list v-if="shown.length > 0" class="orders" density="compact" lines="two">
            <v-list-item
              v-for="order in shown"
              :key="order.number"
              :active="order.number === selected"
              color="primary"
              rounded="lg"
              @click="choose(order.number)"
            >
              <v-list-item-title><strong>{{ order.idShort }}</strong></v-list-item-title>
              <v-list-item-subtitle>{{ order.quantity }} × {{ productName(order.product) }}<template v-if="order.due">, due {{ when(order.due) }}</template></v-list-item-subtitle>

              <v-progress-linear
                v-if="WORKING.has(order.state)"
                class="mt-1"
                :color="order.progress.failed ? 'warning' : 'success'"
                height="6"
                :indeterminate="order.state === 'Planning'"
                :model-value="done(order)"
                rounded
              />

              <template #append>
                <div class="d-flex flex-column align-end ga-1">
                  <v-chip :color="stateColor[order.state]" :prepend-icon="stateIcon[order.state]" size="small" variant="tonal">{{ order.state }}</v-chip>

                  <v-chip
                    v-if="openDeviations(order).length > 0"
                    color="error"
                    prepend-icon="mdi-alert"
                    size="x-small"
                    variant="tonal"
                  >{{ openDeviations(order).length }} open</v-chip>

                  <span v-else-if="order.outcome" class="text-body-small" :class="order.outcome === 'Fulfilled' ? 'text-success' : 'text-error'">{{ order.outcome === 'Fulfilled' ? 'Fulfilled' : 'Not fulfilled' }}<template v-if="order.late">, late</template></span>
                </div>
              </template>
            </v-list-item>
          </v-list>

          <v-empty-state
            v-else
            icon="mdi-clipboard-text-outline"
            :text="filter === 'active' ? 'Orders being planned, checked or run, and those with an open deviation, show here; All shows the rest.' : 'Place one under New order.'"
            :title="filter === 'active' ? 'No active orders' : 'No orders yet'"
          />
        </v-card>
      </v-col>

      <v-col cols="12" lg="8">
        <QueuePanel :configurations="configurationList ?? []" :product-name="productName" :view="queue" @changed="load" />

        <v-card v-if="current" class="pa-4">
          <div class="d-flex align-center ga-3 flex-wrap mb-3">
            <v-card-title class="px-0 py-0">{{ current.idShort }}</v-card-title>
            <v-chip :color="stateColor[current.state]" :prepend-icon="stateIcon[current.state]" size="small" variant="tonal">{{ current.state }}</v-chip>
            <v-spacer />

            <v-btn
              v-if="current.state === 'Checked'"
              color="primary"
              :loading="busy === current.number"
              size="small"
              variant="tonal"
              @click="run(current, 'release')"
            >Release</v-btn>

            <v-btn
              v-if="current.state === 'Checked' && current.controller !== 'mas'"
              :disabled="busy !== undefined"
              size="small"
              title="It runs when its turn comes, once the line is ready for it"
              variant="text"
              @click="enqueue(current)"
            >Queue</v-btn>

            <v-btn
              v-if="current.state === 'Running'"
              :loading="busy === current.number"
              prepend-icon="mdi-pause"
              size="small"
              variant="tonal"
              @click="run(current, 'hold')"
            >Hold</v-btn>

            <v-btn
              v-if="current.state === 'Held'"
              :loading="busy === current.number"
              prepend-icon="mdi-play"
              size="small"
              variant="tonal"
              @click="run(current, 'unhold')"
            >Unhold</v-btn>

            <v-btn
              v-if="!ENDED.has(current.state)"
              color="error"
              prepend-icon="mdi-stop"
              size="small"
              variant="tonal"
              @click="aborting = current"
            >Abort</v-btn>
          </div>

          <div class="d-flex ga-1 flex-wrap mb-3">
            <v-btn prepend-icon="mdi-file-tree" size="small" variant="text" @click="open(current.id)">Order AAS</v-btn>

            <v-btn
              v-if="current.process"
              prepend-icon="mdi-sitemap-outline"
              size="small"
              variant="text"
              @click="open(current.process)"
            >Process AAS</v-btn>

            <v-btn
              v-if="ran(current)"
              prepend-icon="mdi-chart-timeline-variant"
              size="small"
              variant="text"
              @click="openTrace(current)"
            >Trace</v-btn>
          </div>

          <div class="text-body-medium mb-3">
            {{ current.quantity }} × {{ productName(current.product) }}, {{ current.sampled }} sampled ({{ samplingText(current.sampling) }})<template v-if="current.priority">, priority {{ current.priority }}</template><template v-if="current.due">, due {{ when(current.due) }}</template>.
            Done when {{ goalText(current.goal) }}.
            <template v-if="current.controller">Run by: {{ controllerName[current.controller] }}.</template>
            <template v-if="current.configuration">On the layout {{ configurationList?.find(item => item.id === current!.configuration)?.name ?? shortName(current.configuration) }}.</template>
          </div>

          <div v-if="ran(current)" class="mb-3">
            <v-progress-linear :color="current.progress.failed ? 'warning' : 'success'" height="8" :model-value="done(current)" rounded />
            <div class="text-body-small text-medium-emphasis"><template v-if="current.progress.delivered !== undefined">{{ current.progress.delivered }} delivered, {{ current.progress.rejected ?? 0 }} rejected</template><template v-else>{{ current.progress.finished ?? 0 }} finished</template><template v-if="current.progress.failed">, {{ current.progress.failed }} failed</template><template v-if="current.progress.running">, {{ current.progress.running }} running</template></div>
          </div>

          <v-alert
            v-if="current.outcome"
            class="mb-2"
            density="compact"
            :type="current.outcome === 'Fulfilled' ? 'success' : 'error'"
            variant="tonal"
          >{{ current.outcome === 'Fulfilled' ? 'Fulfilled its goal' : 'Did not fulfil its goal' }}<template v-if="current.late">, and ended after its due date</template><template v-else-if="current.late === false">, in time</template>.</v-alert>

          <v-alert
            v-for="reason in current.reasons"
            :key="reason"
            class="mb-2"
            density="compact"
            type="error"
            variant="tonal"
          >{{ reason }}</v-alert>

          <v-alert
            v-for="warning in current.warnings"
            :key="warning"
            class="mb-2"
            density="compact"
            type="warning"
            variant="tonal"
          >{{ warning }}</v-alert>

          <div v-if="current.changeover?.startedAt" class="mb-3">
            <div class="text-title-small mb-1">Changeover <v-chip :color="RESULTS[current.changeover.result ?? 'Running'].color" size="x-small" variant="tonal">{{ RESULTS[current.changeover.result ?? 'Running'].text }}</v-chip></div>
            <div class="text-body-small text-medium-emphasis">Approved {{ when(current.changeover.approvedAt) }}, begun {{ when(current.changeover.startedAt) }}<template v-if="current.changeover.endedAt">, ended {{ when(current.changeover.endedAt) }}</template></div>
            <ul class="ps-5 text-body-medium"><li v-for="s in current.changeover.steps" :key="s">{{ s }}</li></ul>
            <div v-if="current.state === 'ChangingOver'" class="text-body-medium mt-1">The operator's page has these steps.</div>
          </div>

          <RecoveryPanel
            v-if="current.controller !== 'mas'"
            :key="current.number"
            :allowed="idle"
            :order="current"
            @changed="load"
          />

          <DeviationsPanel :order="current" @changed="load" />

          <v-row>
            <v-col cols="12" md="5">
              <div class="text-title-small mb-2">History</div>

              <v-timeline align="start" density="compact" side="end">
                <v-timeline-item
                  v-for="(entry, i) in current.history.toReversed()"
                  :key="i"
                  :dot-color="stateColor[entry.state]"
                  size="x-small"
                >
                  <div class="text-body-medium"><strong>{{ entry.state }}</strong> <span class="text-body-small text-medium-emphasis">{{ when(entry.at) }}</span></div>
                  <div v-if="entry.note" class="note text-body-small">{{ entry.note }}</div>
                </v-timeline-item>
              </v-timeline>
            </v-col>

            <v-col cols="12" md="7">
              <div class="text-title-small mb-2">Units <span class="text-body-small text-medium-emphasis">{{ current.tasks.length > 0 ? '(its control recipe)' : '(to be released)' }}</span></div>

              <v-table class="units" density="compact" fixed-header height="320">
                <thead><tr><th>Unit</th><th>Sampled</th><th>Status</th><th>Task</th></tr></thead>

                <tbody>
                  <tr v-for="unit in unitList" :key="`${unit.line}-${unit.index}`">
                    <td>{{ unit.index + 1 }}</td>

                    <td><v-icon
                      v-if="unit.sampled"
                      color="primary"
                      icon="mdi-magnify"
                      size="18"
                      title="Sampled"
                    /></td>

                    <td><v-chip
                          v-if="unit.status"
                          :color="unitColor[unit.status]"
                          size="x-small"
                          variant="tonal"
                        >{{ unit.status }}</v-chip>

                      <template v-else>–</template></td>

                    <td class="text-body-small">{{ unit.task ? shortName(unit.task) : '–' }}</td>
                  </tr>
                </tbody>
              </v-table>

              <div v-if="current.tasks.length > 0 && ACTIVE.has(current.state) && !current.tasks.some(t => t.unit)" class="text-body-small text-medium-emphasis mt-2">No unit reported yet: each unit's status follows from the state store once it is admitted (the manager needs <code>--store</code>).</div>
            </v-col>
          </v-row>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="abortOpen" max-width="420">
      <v-card :title="`Abort ${aborting?.idShort}?`">
        <v-card-text>{{ aborting?.state === 'Interrupted' ? `The ${toCome(aborting)} units still to be made are not made` : 'Its units still running are stopped' }}, and the order ends Aborted.</v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="aborting = null">Keep</v-btn>
          <v-btn color="error" :loading="busy === aborting?.number" variant="tonal" @click="aborting && run(aborting, 'abort').then(() => (aborting = null))">Abort</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </ModulePage>
</template>

<script setup lang="ts">
  import type { Health, Order, Product, Unit } from './orders'
  import type { Configuration, Queue } from '@/composables/OrderManager'
  import { useRoute, useRouter } from 'vue-router'
  import { useAASHandling } from '@/composables/AAS/AASHandling'
  import * as line from '@/composables/OrderManager'
  import { RESULTS } from '@/composables/OrderManager'
  import { BASE } from '../sections'
  import { openDeviations } from './deviations'
  import DeviationsPanel from './DeviationsPanel.vue'
  import * as api from './orders'
  import { ACTIVE, controllerName, done, ENDED, goalText, ran, samplingText, shortName, stateColor, stateIcon, toCome, traceRange, unitColor, when, WORKING } from './orders'
  import QueuePanel from './QueuePanel.vue'
  import { recovering } from './recovery'
  import RecoveryPanel from './RecoveryPanel.vue'

  const route = useRoute()
  const router = useRouter()
  const { getAasEndpointById } = useAASHandling()

  const manager = ref<Health>()
  const productList = ref<Product[]>([])
  const orderList = ref<Order[]>([])
  const unitList = ref<Unit[]>([])
  const queue = ref<Queue>() // none where the order manager is older and has none
  const configurationList = ref<Configuration[]>() // the same
  const selected = ref<number>()
  const filter = ref<'active' | 'all'>('active')
  const loading = ref(false)
  const busy = ref<number>()
  const aborting = ref<Order | null>(null)
  const error = ref(''), unreachable = ref('')

  const abortOpen = computed({ get: () => aborting.value !== null, set: open => {
    if (!open) aborting.value = null
  } })
  const shown = computed(() => orderList.value.filter(o => filter.value === 'all' || WORKING.has(o.state) || ['Checked', 'Queued'].includes(o.state) || openDeviations(o).length > 0).toReversed())
  const idle = computed(() => !orderList.value.some(o => (ACTIVE.has(o.state) && o.state !== 'Interrupted') || recovering(o))) // nothing runs
  const current = computed(() => orderList.value.find(o => o.number === selected.value))
  const names = computed(() => new Map(productList.value.map(p => [p.id, p.name])))

  function productName (id: string): string {
    return names.value.get(id) ?? shortName(id)
  }

  async function load () {
    loading.value = true
    try {
      manager.value = await api.health()
      unreachable.value = ''
    } catch (error_) {
      manager.value = undefined
      unreachable.value = (error_ as Error).message
      loading.value = false
      return
    }
    try {
      const [found, listed] = await Promise.all([api.products(), api.orders()])
      productList.value = found
      orderList.value = listed
      const [waiting, layouts] = await Promise.all([line.queue().catch(() => undefined), line.configurations().catch(() => undefined)])
      queue.value = waiting
      configurationList.value = layouts
      if (selected.value === undefined && shown.value[0]) {
        selected.value = shown.value[0].number
      }
      await loadUnits()
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      loading.value = false
    }
  }

  async function loadUnits () {
    unitList.value = selected.value === undefined ? [] : await api.units(selected.value)
  }

  async function choose (number: number) {
    selected.value = number
    try {
      await loadUnits()
    } catch (error_) {
      error.value = (error_ as Error).message
    }
  }

  async function run (order: Order, name: 'release' | 'hold' | 'unhold' | 'abort') {
    busy.value = order.number
    try {
      await api.command(order.number, name)
      await load()
    } catch (error_) {
      error.value = `${order.idShort}: ${(error_ as Error).message}`
    } finally {
      busy.value = undefined
    }
  }

  async function enqueue (order: Order) {
    busy.value = order.number
    try {
      await line.enqueue(order.number)
    } catch (error_) {
      error.value = `${order.idShort}: ${(error_ as Error).message}`
    }
    await load()
    busy.value = undefined
  }

  // Its trace, under Analyze.
  async function openTrace (order: Order) {
    await router.push({ path: `${BASE}/trace`, query: { batch: order.id, range: traceRange(order) } })
  }

  async function open (aasId: string) {
    try {
      await router.push({ path: '/aasviewer', query: { aas: await getAasEndpointById(aasId) } })
    } catch (error_) {
      error.value = String(error_)
    }
  }

  // Follow the orders: every 3 s while one is being planned or run, otherwise every 30 s.
  let ticks = 0
  let timer: ReturnType<typeof setInterval> | undefined
  async function tick () {
    ticks += 1
    const working = orderList.value.some(o => WORKING.has(o.state) || recovering(o)) || queue.value?.running || queue.value?.looking
    if ((working || ticks % 10 === 0) && !loading.value && busy.value === undefined) {
      await load()
    }
  }

  onMounted(async () => {
    const { order, ...rest } = route?.query ?? {}
    if (order) { // the one just placed
      selected.value = Number(order)
      void router.replace({ path: route.path, query: rest })
    }
    await load()
    if (order && !shown.value.some(o => o.number === selected.value)) filter.value = 'all'
    timer = setInterval(tick, 3000)
  })
  onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
/* A note names an AAS by its id: it breaks anywhere, else it runs into the units. */
.note { overflow-wrap: anywhere; }
.orders { max-height: 75vh; overflow-y: auto; }
.units td { white-space: nowrap; }
</style>
