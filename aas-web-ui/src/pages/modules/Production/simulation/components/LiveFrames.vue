<template>
  <v-alert
    v-if="layout?.remarks"
    class="mb-3"
    density="compact"
    title="The agents on the places of the shuttles"
    type="warning"
    variant="tonal"
  >
    <div v-for="remark in layout.remarks" :key="remark">{{ remark }}</div>
  </v-alert>

  <p class="text-body-small text-medium-emphasis mb-2">Each module's point, where it works on the product, in the table's frame. The view <em>Plan</em> of the picture draws them.</p>

  <v-table v-if="points.length > 0" density="compact">
    <thead><tr><th>Point</th><th>What it is</th><th>x, y, z (mm)</th><th>Turn</th></tr></thead>

    <tbody>
      <tr v-for="frame in points" :key="frame.id">
        <td>{{ frameLabel(frame) }}</td>
        <td>{{ frame.meaning }} · {{ shortName(frame.owner) }}</td>
        <td>{{ frame.x }}, {{ frame.y }}, {{ frame.z }}</td>
        <td>{{ frame.heading }}°</td>
      </tr>
    </tbody>
  </v-table>

  <p v-else class="text-body-medium">No module on the table has a processing point in its coordinates.</p>
</template>

<script setup lang="ts">
  import { frameLabel, POINT_MEANINGS } from '../../frames'
  import { shortName } from '../../useBoard'
  import { useSimulation } from '../useSimulation'

  /** Where the modules work, in numbers. */
  const { board, table: { layout } } = useSimulation().realLine.value!
  const points = computed(() => board.value.frames.filter(frame => POINT_MEANINGS.includes(frame.meaning)))
</script>
