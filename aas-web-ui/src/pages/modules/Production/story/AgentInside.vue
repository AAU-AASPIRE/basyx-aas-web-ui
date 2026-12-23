<template>
  <v-btn-toggle
    v-model="kind"
    aria-label="Agent"
    class="mb-4"
    density="comfortable"
    mandatory
    variant="outlined"
  >
    <v-btn v-for="item in KINDS" :key="item.value" :value="item.value"><img
      alt=""
      class="mr-2"
      height="32"
      :src="item.picture"
      width="32"
    >{{ item.title }}</v-btn>
  </v-btn-toggle>

  <p class="text-body-small text-medium-emphasis d-flex flex-wrap ga-4 mb-4">
    <span v-for="source in sources" :key="source.label"><v-icon class="mr-1" :icon="source.icon" size="small" />{{ source.label }}</span>
  </p>

  <v-card
    v-for="(stage, i) in stages[kind]"
    :key="`${kind} ${i}`"
    border
    class="mb-3"
    flat
    rounded="lg"
  >
    <v-card-item><v-card-title class="text-wrap">{{ i + 1 }}. {{ stage.title }}</v-card-title></v-card-item>

    <v-card-text>
      <v-row>
        <v-col cols="12" md="4">
          <div class="text-title-small mb-1"><v-icon class="mr-1" icon="mdi-book-open-variant-outline" size="small" />Reads</div>
          <FieldTable :rows="stage.reads" />
        </v-col>

        <v-col cols="12" md="4">
          <div class="text-title-small mb-1"><v-icon class="mr-1" icon="mdi-cog-outline" size="small" />Works out</div>
          <p class="text-body-medium mb-2">{{ stage.does }}</p>

          <v-table v-if="stage.checks" density="compact">
            <thead><tr><th>Property</th><th>Wanted</th><th>Offered</th></tr></thead>
            <tbody><tr v-for="check in stage.checks" :key="check.name"><td>{{ check.name }}</td><td>{{ check.wanted }}</td><td>{{ check.offered }}</td></tr></tbody>
          </v-table>

          <pre v-if="stage.sums" class="sums text-body-small">{{ stage.sums.join('\n') }}</pre>
          <OptionChart v-if="stage.options" :chosen="chosen(stage.options)" class="mt-3" :options="stage.options" />
        </v-col>

        <v-col cols="12" md="4">
          <template v-if="stage.sends">
            <div class="text-title-small mb-1"><v-icon class="mr-1" icon="mdi-send-outline" size="small" />Sends {{ stage.sends.type }}</div>
            <p class="text-body-small mb-1"><code>aaspire/lab/{{ stage.sends.key }}</code></p>
            <FieldTable :rows="rowsOf(stage.sends)" />
          </template>

          <p v-else class="text-body-small text-medium-emphasis">Sends nothing: this stays inside the agent.</p>
        </v-col>
      </v-row>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
  import type { AgentKind } from './inside'
  import type { Option, Recording } from './story'
  import FieldTable from './FieldTable.vue'
  import { inside } from './inside'
  import OptionChart from './OptionChart.vue'
  import { pictureOf } from './pictures'
  import { rowsOf, sources } from './story'

  const props = defineProps<{ recording: Recording }>()

  const KINDS: { value: AgentKind, title: string, picture: string }[] = [
    { value: 'product', title: 'Product agent', picture: pictureOf('vial-1') },
    { value: 'resource', title: 'Resource agent', picture: pictureOf('filling') },
    { value: 'transport', title: 'Transport agent', picture: pictureOf('transport') },
  ]

  const kind = ref<AgentKind>('product')
  const stages = computed(() => inside(props.recording))

  function chosen (options: Option[]): string {
    return options.toSorted((a, b) => a.finish - b.finish)[0]!.agent
  }
</script>

<style scoped>
.sums { white-space: pre-wrap; padding: 8px 12px; border-radius: 8px; background: rgba(var(--v-theme-on-surface), 0.05); }
code { overflow-wrap: anywhere; }
</style>
