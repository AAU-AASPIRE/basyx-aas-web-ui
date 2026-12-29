<template>
  <v-card v-if="list" class="mb-4" title="Processes orders share">
    <v-card-text>
      <p class="text-body-small text-medium-emphasis mb-3">A product's process is planned once for the modules a line has, and every order of it runs that one. It is planned anew by itself when the product, a module's capability or its calibration changes.</p>

      <v-alert
        v-if="error"
        class="mb-3"
        closable
        density="compact"
        type="warning"
        variant="tonal"
        @click:close="error = ''"
      >{{ error }}</v-alert>

      <v-table v-if="list.length > 0" density="compact">
        <thead><tr><th>Process</th><th>Product</th><th>Line</th><th>Orders</th><th /><th /></tr></thead>

        <tbody>
          <tr v-for="process in list" :key="process.id">
            <td>{{ process.idShort }}</td>
            <td>{{ shortName(process.product) }}</td>
            <td>{{ process.line ? shortName(process.line) : '–' }}</td>
            <td :title="process.orders.join(', ')">{{ process.orders.length > 0 ? `${process.orders.length}, last ${process.orders.at(-1)}` : 'none' }}</td>

            <td>
              <v-chip v-if="process.status === 'Withdrawn'" size="small" variant="tonal">Withdrawn</v-chip>
              <v-chip v-else-if="process.current" color="success" size="small" variant="tonal">For the line as it stands</v-chip>
              <v-chip v-else size="small" title="The product, the modules on the line or their description were others then" variant="tonal">For another line-up</v-chip>
            </td>

            <td class="text-end">
              <v-btn
                v-if="process.status !== 'Withdrawn'"
                :loading="busy === process.id"
                size="small"
                title="Withdraws it: the next order is planned anew, and the orders that ran it keep it"
                variant="text"
                @click="again(process)"
              >Plan again</v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>

      <p v-else class="text-body-medium">None yet: the first order of a product plans one.</p>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { SharedProcess } from './orders'
  import { processes, shortName, withdraw } from './orders'

  const list = ref<SharedProcess[]>() // none where no order manager answers, or one that shares none
  const error = ref(''), busy = ref('')

  async function load () {
    list.value = await processes().catch(() => undefined)
  }
  async function again (process: SharedProcess) {
    busy.value = process.id
    error.value = ''
    try {
      await withdraw(process.id)
      await load()
    } catch (error_) {
      error.value = (error_ as Error).message
    } finally {
      busy.value = ''
    }
  }
  onMounted(load)
</script>
