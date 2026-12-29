<template>
  <ModulePage
    text="Order a product on a layout of the line. Placing the order finds or plans its process; nothing moves until it is released under Orders."
    title="New order"
  >
    <template #actions>
      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="refresh">Refresh</v-btn>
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

    <v-form @submit.prevent="place">
      <v-row>
        <v-col cols="12" lg="6">
          <v-card class="pa-4">
            <v-card-title class="px-0 pt-0">What is made, and where</v-card-title>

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

            <v-select
              v-if="lineName"
              density="compact"
              hint="The order manager serves one line"
              :items="[lineName]"
              label="Line"
              :model-value="lineName"
              persistent-hint
              readonly
              variant="outlined"
            />

            <v-select
              v-if="configurationList"
              v-model="form.configuration"
              class="mt-3"
              clearable
              density="compact"
              :hint="configurationList.length > 0 ? '' : 'None kept yet: make one on the Simulation page'"
              :item-props="item => ({ title: item.name, subtitle: item.problems[0] ?? item.note, disabled: item.problems.length > 0 })"
              item-title="name"
              item-value="id"
              :items="configurationList"
              label="Layout"
              no-data-text="None kept yet"
              persistent-hint
              persistent-placeholder
              placeholder="The line as it is by then"
              variant="outlined"
            />

            <v-select
              v-model="controller"
              class="mt-3"
              density="compact"
              :hint="controller === 'mas' ? 'Each unit finds its modules itself; the agents make every unit, sampled ones not yet' : 'Each unit follows a behaviour tree made from its process'"
              :item-props="item => ({ title: item.title, disabled: item.disabled })"
              :items="controllers"
              label="Controller"
              persistent-hint
              variant="outlined"
            />
          </v-card>
        </v-col>

        <v-col cols="12" lg="6">
          <v-card class="pa-4">
            <v-card-title class="px-0 pt-0">How it is made</v-card-title>

            <v-text-field
              v-model.number="form.quantity"
              density="compact"
              label="Quantity"
              min="1"
              type="number"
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
                    hint="Both controllers run 'every unit ended' only, for now"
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

            <v-alert
              v-if="form.product && (looking || process !== undefined)"
              class="mb-3"
              density="compact"
              :icon="process ? 'mdi-sitemap' : 'mdi-sitemap-outline'"
              type="info"
              variant="tonal"
            >{{ looking ? 'Looking whether its process is there already' : process ? `Its process is there already: ${shortName(process)}.` : 'No process is kept for this product on these modules: it is planned when the order is placed.' }}</v-alert>

            <div class="text-body-small text-medium-emphasis mb-3">By the time the order is released each module has to hold what it uses up, the empty containers in the loading module too.</div>

            <v-btn
              block
              color="primary"
              :disabled="!!formError || !!unreachable"
              :loading="placing"
              type="submit"
            >Place order</v-btn>

            <div v-if="formError && form.product" class="text-body-small text-error mt-2">{{ formError }}</div>
          </v-card>
        </v-col>
      </v-row>
    </v-form>
  </ModulePage>
</template>

<script setup lang="ts">
  import type { Controller, Product } from './orders'
  import type { Configuration } from '@/composables/OrderManager'
  import { useRoute, useRouter } from 'vue-router'
  import * as line from '@/composables/OrderManager'
  import { BASE } from '../sections'
  import * as api from './orders'
  import { shortName } from './orders'

  const route = useRoute()
  const router = useRouter()

  const samplingKinds = [
    { title: 'Every unit', value: 'All' },
    { title: 'Every n-th unit', value: 'Every' },
    { title: 'A share of the units', value: 'Rate' },
  ]
  const known = ref<Controller[]>(['bt']) // whom the order manager can give an order
  const controllers = computed(() => (['bt', 'mas'] as const).map(value => ({ title: known.value.includes(value) ? api.controllerName[value] : `${api.controllerName[value]}: not set up`, value, disabled: !known.value.includes(value) })))
  const controller = ref<Controller>('bt')

  const productList = ref<Product[]>([])
  const configurationList = ref<Configuration[]>() // none where the order manager is older and has none
  const lineName = ref('')
  const process = ref<string | null>() // null: to be planned; undefined: not known
  const loading = ref(false), placing = ref(false)
  const error = ref(''), unreachable = ref('')

  const form = ref({
    product: null as string | null, configuration: null as string | null, quantity: 1, kind: 'All' as 'All' | 'Every' | 'Rate', every: 3, offset: 0, percent: 10,
    method: 'Systematic' as 'Systematic' | 'Random', seed: 0, due: '', priority: 0, instances: 0,
    target: 'AllUnitsEnded' as 'AllUnitsEnded' | 'GoodUnits', maxReject: '' as number | string, objective: null as 'Makespan' | 'Tardiness' | null,
  })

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
    if (controller.value === 'mas' && (f.kind !== 'All' || f.target === 'GoodUnits')) {
      return 'The agents make every unit alike, until every one ended: no sampled units, and the goal \'every unit ended\'.'
    }
    return ''
  })

  async function load () {
    loading.value = true
    try {
      productList.value = await api.products()
      unreachable.value = ''
      // Each shown as it comes: the modules' amounts take the longest.
      await Promise.all([
        api.health().then(found => known.value = found.controllers ?? ['bt'], () => {}),
        line.configurations().then(found => configurationList.value = found, () => configurationList.value = undefined),
        line.modules().then(found => lineName.value = found.line ? shortName(found.line) : '', () => lineName.value = ''),
      ])
    } catch (error_) {
      unreachable.value = (error_ as Error).message
    } finally {
      loading.value = false
    }
  }

  // Whether the order's process is there already: reading the line takes a few seconds, so only the last answer asked for counts.
  const looking = ref(false)
  let asked = 0
  async function look () {
    const ticket = ++asked
    const { product, configuration } = form.value
    process.value = undefined
    looking.value = !!product
    if (!product) {
      return
    }
    const found = await api.processFor(product, configuration ?? undefined).then(answer => answer.process, () => undefined) // it says no more than it knows
    if (ticket === asked) {
      process.value = found
      looking.value = false
    }
  }
  watch(() => [form.value.product, form.value.configuration], look)
  const refresh = () => Promise.all([load(), look()])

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
        ...(controller.value === 'bt' ? {} : { controller: controller.value }), // (an older order manager does not know the word)
      })
      await router.push({ path: `${BASE}/orders`, query: { ...route.query, order: String(placed.number) } })
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      placing.value = false
    }
  }

  onMounted(() => {
    // From the product's page or a layout's: what was chosen there.
    const { product, configuration, ...rest } = route?.query ?? {}
    if (product || configuration) {
      form.value.product = product ? String(product) : null
      form.value.configuration = configuration ? String(configuration) : null
      void router.replace({ path: route.path, query: rest })
    }
    void load()
  })
</script>
