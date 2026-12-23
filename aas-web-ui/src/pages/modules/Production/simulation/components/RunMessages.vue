<template>
  <v-table class="messages" density="compact" fixed-header height="220">
    <thead><tr><th>Time</th><th>From</th><th>To</th><th>Message</th><th>In words</th><th class="text-right">Under way</th></tr></thead>

    <tbody>
      <tr v-for="message in shown" :key="message.key">
        <td>{{ digits(message.t, 3) }} s</td>
        <td><i :style="{ background: isQuestion(message.type) ? MESSAGE_COLORS.asks : MESSAGE_COLORS.does }" />{{ message.from }}</td>
        <td>{{ message.many > 1 ? 'every resource' : message.to }}</td>
        <td>{{ message.type }}</td>
        <td>{{ SAYS[message.type] }}{{ message.lost ? ' (lost)' : '' }}</td>
        <td class="text-right">{{ digits(1000 * message.delay, 1) }} ms</td>
      </tr>
    </tbody>
  </v-table>
</template>

<script setup lang="ts">
  import type { Message } from '../engine/run'
  import { firstAfter } from '../engine/play'
  import { digits } from '../format'
  import { useSimulation } from '../useSimulation'
  import { isQuestion, MESSAGE_COLORS } from '../view'

  /** The messages of the run played, the latest first. */
  const { played, time } = useSimulation()
  const MOST = 40
  const SAYS: Record<string, string> = {
    queryRef: 'what could you do, and when?', inform: 'its quote', book: 'books a time', agree: 'agreed', makeFirm: 'makes the booking firm', cancel: 'gives the booking back',
    callForProposal: 'calls for a proposal', proposal: 'proposes', refuseProposal: 'cannot do it now', rejectProposal: 'declines', acceptProposal: 'accepts: go', refuse: 'refuses', failure: 'it failed', informConfirm: 'done', order: 'order', accepted: 'taken', done: 'done',
  }

  const messages = computed(() => played.value?.log?.messages ?? [])
  const until = computed(() => firstAfter(messages.value, message => message.t > time.value))
  /** A question to every resource is one row. */
  const shown = computed(() => {
    const rows: (Message & { key: number, many: number })[] = []
    for (let i = until.value - 1; i >= 0 && rows.length < MOST; i--) {
      const message = messages.value[i]!
      const last = rows.at(-1)
      if (last && message.type === 'queryRef' && last.type === 'queryRef' && last.from === message.from && Math.abs(last.t - message.t) < 1e-6) {
        last.many++
      } else {
        rows.push({ ...message, key: i, many: 1 })
      }
    }
    return rows
  })
</script>

<style scoped>
.messages { font-variant-numeric: tabular-nums; }
.messages :deep(td), .messages :deep(th) { white-space: nowrap; }
i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 7px; }
</style>
