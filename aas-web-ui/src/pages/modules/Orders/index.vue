<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Orders</h1>
        <p class="text-body-medium">Order a product and follow it: the order manager plans its process, runs it on the line, and keeps it in its Order AAS.</p>
      </div>

      <v-spacer />

      <v-chip
        v-if="manager"
        :color="manager.status === 'ok' ? 'success' : 'warning'"
        prepend-icon="mdi-lan-connect"
        size="small"
        variant="tonal"
      >{{ manager.backend }}</v-chip>

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="load">Refresh</v-btn>
    </div>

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
          <v-card-title class="px-0 pt-0">New order</v-card-title>

          <v-form @submit.prevent="place">
            <v-autocomplete
              v-model="form.product"
              density="compact"
              item-title="name"
              item-value="id"
              :items="productList"
              label="Product"
              :no-data-text="unreachable ? 'No order manager' : 'No product type AASs on its AAS server'"
              variant="outlined"
            />

            <v-text-field
              v-model.number="form.quantity"
              density="compact"
              label="Quantity"
              min="1"
              type="number"
              variant="outlined"
            />

            <v-select
              v-if="configurationList"
              v-model="form.configuration"
              :class="{ 'mb-3': configurationList.length === 0 }"
              clearable
              density="compact"
              :hint="configurationList.length > 0 ? '' : 'None kept yet: make one on the Simulation page'"
              :item-props="item => ({ title: item.name, subtitle: item.problems[0] ?? item.note, disabled: item.problems.length > 0 })"
              item-title="name"
              item-value="id"
              :items="configurationList"
              label="Line configuration"
              no-data-text="None kept yet"
              persistent-hint
              persistent-placeholder
              placeholder="The line as it is by then"
              variant="outlined"
            />

            <v-select
              v-model="form.kind"
              density="compact"
              :items="samplingKinds"
              label="Sampled units"
              variant="outlined"
            />

            <div v-if="form.kind === 'Every'" class="d-flex ga-3">
              <v-text-field
                v-model.number="form.every"
                density="compact"
                label="Every n-th"
                min="1"
                type="number"
                variant="outlined"
              />

              <v-text-field
                v-model.number="form.offset"
                density="compact"
                label="From unit"
                min="0"
                type="number"
                variant="outlined"
              />
            </div>

            <div v-if="form.kind === 'Rate'" class="d-flex ga-3">
              <v-text-field
                v-model.number="form.percent"
                density="compact"
                label="Share"
                max="100"
                min="0"
                suffix="%"
                type="number"
                variant="outlined"
              />

              <v-select
                v-model="form.method"
                density="compact"
                :items="['Systematic', 'Random']"
                label="Picked"
                variant="outlined"
              />

              <v-text-field
                v-if="form.method === 'Random'"
                v-model.number="form.seed"
                density="compact"
                label="Seed"
                type="number"
                variant="outlined"
              />
            </div>

            <v-expansion-panels class="mb-4" variant="accordion">
              <v-expansion-panel title="Due date, priority, units at once">
                <v-expansion-panel-text>
                  <v-text-field
                    v-model="form.due"
                    density="compact"
                    label="Due"
                    type="datetime-local"
                    variant="outlined"
                  />

                  <v-text-field
                    v-model.number="form.priority"
                    density="compact"
                    hint="Higher goes first"
                    label="Priority"
                    min="0"
                    persistent-hint
                    type="number"
                    variant="outlined"
                  />

                  <v-text-field
                    v-model.number="form.instances"
                    class="mt-3"
                    density="compact"
                    hint="0: the backend's choice"
                    label="Units at once"
                    min="0"
                    persistent-hint
                    type="number"
                    variant="outlined"
                  />
                </v-expansion-panel-text>
              </v-expansion-panel>

              <v-expansion-panel title="Goal">
                <v-expansion-panel-text>
                  <v-select
                    v-model="form.target"
                    density="compact"
                    hint="bt-controller runs 'every unit ended' only"
                    :items="[{ title: 'Every unit ended (rejects count)', value: 'AllUnitsEnded' }, { title: 'As many delivered as ordered', value: 'GoodUnits' }]"
                    label="Done when"
                    persistent-hint
                    variant="outlined"
                  />

                  <v-text-field
                    v-model="form.maxReject"
                    class="mt-3"
                    density="compact"
                    hint="Above it the order is not fulfilled; empty: any"
                    label="Rejects at most"
                    max="100"
                    min="0"
                    persistent-hint
                    suffix="%"
                    type="number"
                    variant="outlined"
                  />

                  <v-select
                    v-model="form.objective"
                    class="mt-3"
                    clearable
                    density="compact"
                    hint="What the scheduler minimizes"
                    :items="[{ title: 'The shortest run', value: 'Makespan' }, { title: 'Lateness against the due date', value: 'Tardiness' }]"
                    label="Schedule for"
                    persistent-hint
                    variant="outlined"
                  />
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>

            <div class="text-body-small text-medium-emphasis mb-3">The order names no nests: the loading module's supply nest must hold the material the product's bill of material names. Placing the order plans its process; nothing runs until it is released.</div>

            <v-btn
              block
              color="primary"
              :disabled="!!formError || !!unreachable"
              :loading="placing"
              type="submit"
            >Place order</v-btn>

            <div v-if="formError && form.product" class="text-body-small text-error mt-2">{{ formError }}</div>
          </v-form>
        </v-card>
      </v-col>

      <v-col cols="12" lg="8">
        <QueuePanel :configurations="configurationList ?? []" :product-name="productName" :view="queue" @changed="load" />

        <v-card class="pa-4">
          <div class="d-flex align-center ga-3 mb-2 flex-wrap">
            <v-card-title class="px-0 pt-0">Orders</v-card-title>
            <v-spacer />

            <v-btn-toggle v-model="filter" density="compact" mandatory variant="outlined">
              <v-btn value="active">Active</v-btn>
              <v-btn value="all">All</v-btn>
            </v-btn-toggle>
          </div>

          <v-table v-if="shown.length > 0" class="orders" density="comfortable" hover>
            <thead>
              <tr><th>Order</th><th class="text-end">Quantity</th><th>Sampled</th><th>State</th><th style="min-width: 160px">Progress</th><th>Due</th><th /></tr>
            </thead>

            <tbody>
              <tr
                v-for="order in shown"
                :key="order.number"
                :class="{ chosen: order.number === selected }"
                @click="choose(order.number)"
              >
                <td><strong>{{ order.idShort }}</strong><div class="text-body-small text-medium-emphasis">{{ productName(order.product) }}</div></td>
                <td class="text-end">{{ order.quantity }}</td>
                <td>{{ order.sampled }} <span class="text-body-small text-medium-emphasis">({{ samplingText(order.sampling) }})</span></td>

                <td>
                  <v-chip :color="stateColor[order.state]" :prepend-icon="stateIcon[order.state]" size="small" variant="tonal">{{ order.state }}</v-chip>

                  <v-chip
                    v-if="openDeviations(order).length > 0"
                    class="ms-1"
                    color="error"
                    prepend-icon="mdi-alert"
                    size="small"
                    variant="tonal"
                  >{{ openDeviations(order).length }} open</v-chip>

                  <div v-if="order.outcome" class="text-body-small mt-1" :class="order.outcome === 'Fulfilled' ? 'text-success' : 'text-error'">
                    {{ order.outcome === 'Fulfilled' ? 'Fulfilled' : 'Not fulfilled' }}<template v-if="order.late">, late</template>
                  </div>
                </td>

                <td>
                  <v-progress-linear
                    :color="order.progress.failed ? 'warning' : 'success'"
                    height="8"
                    :indeterminate="order.state === 'Planning'"
                    :model-value="done(order)"
                    rounded
                  />

                  <div class="text-body-small text-medium-emphasis"><template v-if="order.progress.delivered !== undefined">{{ order.progress.delivered }} delivered, {{ order.progress.rejected ?? 0 }} rejected</template><template v-else>{{ order.progress.finished ?? 0 }} finished</template><template v-if="order.progress.failed">, {{ order.progress.failed }} failed</template><template v-if="order.progress.running">, {{ order.progress.running }} running</template></div>
                </td>

                <td class="text-body-small">{{ order.due ? when(order.due) : '–' }}</td>

                <td class="text-no-wrap" @click.stop>
                  <v-btn
                    v-if="order.state === 'Checked'"
                    color="primary"
                    :loading="busy === order.number"
                    size="small"
                    variant="tonal"
                    @click="run(order, 'release')"
                  >Release</v-btn>

                  <v-btn
                    v-if="order.state === 'Checked'"
                    class="ms-1"
                    :disabled="busy !== undefined"
                    size="small"
                    title="It runs when its turn comes, once the line is ready for it"
                    variant="text"
                    @click="enqueue(order)"
                  >Queue</v-btn>

                  <v-btn
                    v-if="order.state === 'Running'"
                    icon="mdi-pause"
                    :loading="busy === order.number"
                    size="small"
                    title="Hold"
                    variant="text"
                    @click="run(order, 'hold')"
                  />

                  <v-btn
                    v-if="order.state === 'Held'"
                    icon="mdi-play"
                    :loading="busy === order.number"
                    size="small"
                    title="Unhold"
                    variant="text"
                    @click="run(order, 'unhold')"
                  />

                  <v-btn
                    v-if="!ENDED.has(order.state)"
                    color="error"
                    icon="mdi-stop"
                    size="small"
                    title="Abort"
                    variant="text"
                    @click="aborting = order"
                  />
                </td>
              </tr>
            </tbody>
          </v-table>

          <v-empty-state
            v-else
            icon="mdi-clipboard-text-outline"
            :text="filter === 'active' ? 'Orders being planned, checked or run, and those with an open deviation, show here; All shows the rest.' : 'Place an order to start.'"
            :title="filter === 'active' ? 'No active orders' : 'No orders yet'"
          />
        </v-card>

        <v-card v-if="current" class="pa-4 mt-4">
          <div class="d-flex align-center ga-3 flex-wrap mb-3">
            <v-card-title class="px-0 py-0">{{ current.idShort }}</v-card-title>
            <v-chip :color="stateColor[current.state]" :prepend-icon="stateIcon[current.state]" size="small" variant="tonal">{{ current.state }}</v-chip>
            <v-spacer />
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

          <RecoveryPanel :key="current.number" :allowed="idle" :order="current" @changed="load" />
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
  </v-container>
</template>

<script setup lang="ts">
  import type { Health, Order, Product, Unit } from './orders'
  import type { Configuration, Queue } from '@/composables/OrderManager'
  import { useRoute, useRouter } from 'vue-router'
  import { useAASHandling } from '@/composables/AAS/AASHandling'
  import * as line from '@/composables/OrderManager'
  import { RESULTS } from '@/composables/OrderManager'
  import { openDeviations } from './deviations'
  import DeviationsPanel from './DeviationsPanel.vue'
  import * as api from './orders'
  import { ACTIVE, done, ENDED, goalText, ran, samplingText, shortName, stateColor, stateIcon, toCome, traceRange, unitColor, when, WORKING } from './orders'
  import QueuePanel from './QueuePanel.vue'
  import { recovering } from './recovery'
  import RecoveryPanel from './RecoveryPanel.vue'

  defineOptions({ inheritAttrs: false, moduleTitle: 'Orders', isDesktopModule: true, isOnlyVisibleWithSelectedAas: false })

  const router = useRouter()
  const route = useRoute()
  const { getAasEndpointById } = useAASHandling()

  const samplingKinds = [
    { title: 'Every unit', value: 'All' },
    { title: 'Every n-th unit', value: 'Every' },
    { title: 'A share of the units', value: 'Rate' },
  ]

  const manager = ref<Health>()
  const productList = ref<Product[]>([])
  const orderList = ref<Order[]>([])
  const unitList = ref<Unit[]>([])
  const queue = ref<Queue>() // none where the order manager is older and has none
  const configurationList = ref<Configuration[]>() // the same
  const selected = ref<number>()
  const filter = ref<'active' | 'all'>('active')
  const loading = ref(false), placing = ref(false)
  const busy = ref<number>()
  const aborting = ref<Order | null>(null)
  const error = ref(''), unreachable = ref('')

  const form = ref({
    product: null as string | null, configuration: null as string | null, quantity: 1, kind: 'All' as 'All' | 'Every' | 'Rate', every: 3, offset: 0, percent: 10,
    method: 'Systematic' as 'Systematic' | 'Random', seed: 0, due: '', priority: 0, instances: 0,
    target: 'AllUnitsEnded' as 'AllUnitsEnded' | 'GoodUnits', maxReject: '' as number | string, objective: null as 'Makespan' | 'Tardiness' | null,
  })

  const abortOpen = computed({ get: () => aborting.value !== null, set: open => {
    if (!open) aborting.value = null
  } })
  const shown = computed(() => orderList.value.filter(o => filter.value === 'all' || WORKING.has(o.state) || ['Checked', 'Queued'].includes(o.state) || openDeviations(o).length > 0).toReversed())
  const idle = computed(() => !orderList.value.some(o => (ACTIVE.has(o.state) && o.state !== 'Interrupted') || recovering(o))) // nothing runs
  const current = computed(() => orderList.value.find(o => o.number === selected.value))
  const names = computed(() => new Map(productList.value.map(p => [p.id, p.name])))

  const formError = computed(() => {
    const f = form.value
    if (!f.product) {
      return 'Choose a product.'
    }
    if (!Number.isInteger(f.quantity) || f.quantity < 1) {
      return 'The quantity is a whole number, at least 1.'
    }
    if (f.kind === 'Every' && (!Number.isInteger(f.every) || f.every < 1 || !Number.isInteger(f.offset) || f.offset < 0)) {
      return 'Every n-th: n at least 1, from unit 0 or later.'
    }
    if (f.kind === 'Rate' && !(f.percent >= 0 && f.percent <= 100)) {
      return 'The share is between 0 and 100 %.'
    }
    if (f.maxReject !== '' && !(Number(f.maxReject) >= 0 && Number(f.maxReject) <= 100)) {
      return 'The rejects allowed are between 0 and 100 %.'
    }
    return ''
  })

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

  async function place () {
    if (formError.value) {
      return
    }
    const f = form.value
    placing.value = true
    try {
      const sampling = f.kind === 'All'
        ? { kind: 'All' as const }
        : (f.kind === 'Every'
          ? { kind: 'Every' as const, every: f.every, offset: f.offset }
          : { kind: 'Rate' as const, rate: f.percent / 100, method: f.method, seed: f.seed })
      const placed = await api.submit({
        product: f.product!, quantity: f.quantity, sampling, priority: f.priority, instances: f.instances,
        goal: { target: f.target, max_reject_rate: f.maxReject === '' ? null : Number(f.maxReject) / 100, objective: f.objective },
        ...(f.due ? { due: new Date(f.due).toISOString() } : {}),
        ...(f.configuration ? { configuration: f.configuration } : {}),
      })
      selected.value = placed.number
      filter.value = 'active'
      await load()
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      placing.value = false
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

  // Its trace, in the Production module's Analyze section when the orders are shown there, else the Execution Trace module.
  async function openTrace (order: Order) {
    const path = route.path.startsWith('/modules/production') ? '/modules/production/trace' : '/modules/executiontrace'
    await router.push({ path, query: { batch: order.id, range: traceRange(order) } })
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
    if ((working || ticks % 10 === 0) && !loading.value && !placing.value && busy.value === undefined) {
      await load()
    }
  }

  onMounted(async () => {
    await load()
    timer = setInterval(tick, 3000)
  })
  onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
/* A note names an AAS by its id: it breaks anywhere, else it runs into the units. */
.note { overflow-wrap: anywhere; }
.orders tbody tr { cursor: pointer; }
.orders tbody tr.chosen { background: rgba(var(--v-theme-primary), 0.08); }
.units td { white-space: nowrap; }
</style>
