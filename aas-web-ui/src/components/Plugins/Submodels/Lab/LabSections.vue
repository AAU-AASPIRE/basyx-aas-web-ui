<template>
  <div>
    <v-alert
      v-if="sections.length === 0"
      class="ma-3"
      density="compact"
      type="info"
      variant="tonal"
    >{{ empty }}</v-alert>

    <section v-for="section in sections" :key="section.title" class="px-4 pb-4">
      <h3 class="text-subtitle-2">{{ section.title }}</h3>
      <p v-if="section.note" class="text-body-small text-medium-emphasis mb-1">{{ section.note }}</p>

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

      <dl v-if="section.facts" class="lab-facts">
        <template v-for="fact in section.facts" :key="fact.label">
          <dt class="text-medium-emphasis">{{ fact.label }}</dt>
          <dd :title="fact.hint">{{ fact.value }}</dd>
        </template>
      </dl>

      <template v-if="section.rows && section.columns">
        <v-text-field
          v-if="section.rows.length > LONG"
          v-model="wanted[section.title]"
          class="my-2"
          clearable
          density="compact"
          hide-details
          :label="`Find in ${section.rows.length} rows`"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
        />

        <div class="lab-table">
          <v-table density="compact">
            <thead>
              <tr><th v-for="column in section.columns" :key="column" scope="col">{{ column }}</th></tr>
            </thead>

            <tbody>
              <tr v-for="(row, r) in shown(section)" :key="r">
                <td v-for="(item, c) in row" :key="c" :class="{ 'lab-mono': item.mono }" :title="item.hint">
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
        </div>

        <v-btn
          v-if="found(section).length > shown(section).length"
          class="mt-1"
          size="small"
          variant="text"
          @click="open[section.title] = true"
        >Show all {{ found(section).length }}</v-btn>
      </template>

      <LabRules v-if="section.rules" :rules="section.rules.filter(rule => rule.lines.length > 0)" />
    </section>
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
  .lab-facts {
    display: grid;
    grid-template-columns: minmax(120px, max-content) 1fr;
    gap: 4px 20px;
    font-size: 0.875rem;
  }

  .lab-facts dd {
    margin: 0;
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
    font-family: monospace;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }
</style>
