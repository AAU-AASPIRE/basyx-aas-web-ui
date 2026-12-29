<template>
  <div>
    <v-alert
      v-if="sections.length === 0"
      class="mb-4"
      density="compact"
      type="info"
      variant="tonal"
    >{{ empty }}</v-alert>

    <LabGroup v-for="section in sections" :key="section.title" :note="section.note" :title="section.title">
      <template v-if="section.shares">
        <div aria-hidden="true" class="lab-shares">
          <div v-for="share in section.shares" :key="share.label" :class="`bg-${share.colour}`" :style="{ flexGrow: share.count }" />
        </div>

        <div class="d-flex flex-wrap ga-2 mt-2 mb-3">
          <v-chip
            v-for="share in section.shares"
            :key="share.label"
            :color="share.colour"
            label
            size="small"
            variant="tonal"
          >{{ share.label }} · {{ share.count }}</v-chip>
        </div>
      </template>

      <v-sheet v-if="section.facts" border rounded>
        <v-table density="comfortable">
          <tbody>
            <tr v-for="(fact, f) in section.facts" :key="fact.label" :class="f % 2 === 0 ? 'bg-tableEven' : 'bg-tableOdd'">
              <td class="lab-fact text-body-small text-subtitleText">{{ fact.label }}</td>
              <td class="lab-value text-body-small" :title="fact.hint">{{ fact.value }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-sheet>

      <template v-if="section.rows && section.columns">
        <v-text-field
          v-if="section.rows.length > LONG"
          v-model="wanted[section.title]"
          class="mb-3"
          clearable
          density="compact"
          hide-details
          :label="`Find in ${section.rows.length} rows`"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
        />

        <v-sheet border class="lab-table" rounded>
          <v-table density="compact">
            <thead>
              <tr><th v-for="column in section.columns" :key="column" scope="col">{{ column }}</th></tr>
            </thead>

            <tbody>
              <tr v-for="(row, r) in shown(section)" :key="r" :class="r % 2 === 0 ? 'bg-tableEven' : 'bg-tableOdd'">
                <td
                  v-for="(item, c) in row"
                  :key="c"
                  class="text-body-small"
                  :class="{ 'lab-mono': item.mono }"
                  :title="item.hint"
                >
                  <v-chip
                    v-if="item.chip && item.text"
                    :color="item.chip"
                    label
                    size="small"
                    variant="tonal"
                  >{{ item.text }}</v-chip>

                  <template v-else>{{ item.text }}</template>
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-sheet>

        <v-btn
          v-if="found(section).length > shown(section).length"
          class="mt-1"
          size="small"
          variant="text"
          @click="open[section.title] = true"
        >Show all {{ found(section).length }}</v-btn>
      </template>

      <LabRules v-if="section.rules" :rules="section.rules.filter(rule => rule.lines.length > 0)" />
    </LabGroup>
  </div>
</template>

<script lang="ts" setup>
  import type { Cell, Section } from './terms'

  // The sections of a lab submodel's view: facts, tables (a long one with a search, its first rows until asked for more) and rules.
  withDefaults(defineProps<{ sections: Section[], empty?: string }>(), { empty: 'This submodel holds nothing yet.' })

  const LONG = 12 // rows from which a table gets a search
  const FIRST = 100 // rows drawn until all are asked for: an interface can have thousands
  const wanted = reactive<Record<string, string | null>>({})
  const open = reactive<Record<string, boolean>>({})

  function found (section: Section): Cell[][] {
    const text = (wanted[section.title] ?? '').trim().toLowerCase()
    return text ? section.rows!.filter(row => row.some(item => item.text.toLowerCase().includes(text))) : section.rows!
  }

  const shown = (section: Section): Cell[][] => open[section.title] ? found(section) : found(section).slice(0, FIRST)
</script>

<style scoped>
  .lab-fact {
    width: 36%;
    min-width: 120px;
  }

  .lab-value {
    overflow-wrap: anywhere;
  }

  .lab-shares {
    display: flex;
    gap: 2px;
    height: 10px;
    border-radius: 4px;
    overflow: hidden;
  }

  .lab-table {
    max-height: 60vh;
    overflow: auto;
  }

  .lab-mono {
    min-width: 200px;
    font-family: monospace;
    overflow-wrap: anywhere;
  }
</style>
