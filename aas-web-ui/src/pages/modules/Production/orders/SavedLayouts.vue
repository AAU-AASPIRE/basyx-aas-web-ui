<template>
  <v-card v-if="list" class="mt-4" title="Saved layouts">
    <v-card-text>
      <p class="text-body-small text-medium-emphasis mb-3">Layouts to change the line over to, saved on the Simulation page. The board above is the line as it stands; an order that asks for a layout has the line changed over first.</p>

      <v-table v-if="list.length > 0" density="compact">
        <thead><tr><th>Layout</th><th>Modules</th><th /></tr></thead>

        <tbody>
          <tr v-for="layout in list" :key="layout.id">
            <td>{{ layout.name }}<div v-if="layout.note" class="text-body-small text-medium-emphasis">{{ layout.note }}</div></td>
            <td>{{ Object.entries(layout.modules).map(([module, place]) => `${shortName(module)} ${placeText(place)}`).join(', ') }}<div v-for="problem in layout.problems" :key="problem" class="text-body-small text-error">{{ problem }}</div></td>

            <td class="text-end">
              <v-btn
                :disabled="layout.problems.length > 0"
                size="small"
                :to="{ path: `${BASE}/new-order`, query: { ...$route.query, configuration: layout.id } }"
                variant="text"
              >Order on it</v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>

      <p v-else class="text-body-medium">None yet: save one on the Simulation page.</p>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { Configuration } from '@/composables/OrderManager'
  import { configurations, placeText, shortName } from '@/composables/OrderManager'
  import { BASE } from '../sections'

  const list = ref<Configuration[]>() // none where no order manager answers
  onMounted(async () => {
    list.value = await configurations().catch(() => undefined)
  })
</script>
