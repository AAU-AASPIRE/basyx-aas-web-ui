<template>
  <LabCard
    note="What it can do and what it needs, each capability with its limits, the conditions it runs under and what it changes. A name in brackets says whose property it is."
    title="Capabilities"
  >
    <template #chips>
      <v-chip
        v-for="group in groups"
        :key="group.name"
        label
        size="small"
        variant="tonal"
      >{{ group.title }} · {{ group.capabilities.length }}</v-chip>
    </template>

    <v-alert
      v-if="groups.length === 0"
      class="ma-3"
      density="compact"
      type="info"
      variant="tonal"
    >No capability is described here yet.</v-alert>

    <section v-for="group in groups" :key="group.name" class="px-4 pb-4">
      <h3 class="text-subtitle-2">{{ group.title }}</h3>
      <p class="text-body-small text-medium-emphasis mb-2">{{ group.note }}</p>

      <v-expansion-panels :model-value="group.capabilities.length === 1 ? [0] : []" multiple variant="accordion">
        <v-expansion-panel v-for="capability in group.capabilities" :key="capability.name">
          <v-expansion-panel-title>
            <div class="d-flex align-center flex-wrap ga-2 w-100 pr-2">
              <span class="font-weight-medium">{{ capability.name }}</span>
              <v-chip v-if="capability.later" color="warning" label size="x-small">after reconfiguration</v-chip>
              <span class="text-body-small text-medium-emphasis">{{ summary(capability) }}</span>
            </div>
          </v-expansion-panel-title>

          <v-expansion-panel-text>
            <div class="d-flex flex-wrap ga-2 mb-3">
              <v-chip
                v-for="skill in capability.realizedBy"
                :key="`skill-${skill}`"
                label
                prepend-icon="mdi-cog-outline"
                size="small"
              >skill {{ skill }}</v-chip>

              <v-chip
                v-for="part in capability.composedOf"
                :key="`part-${part}`"
                label
                prepend-icon="mdi-puzzle-outline"
                size="small"
                variant="outlined"
              >made of {{ part }}</v-chip>

              <v-chip
                v-for="kind in capability.kindOf"
                :key="`kind-${kind}`"
                label
                prepend-icon="mdi-shape-outline"
                size="small"
                variant="outlined"
              >a kind of {{ kind }}</v-chip>
            </div>

            <v-table v-if="capability.properties.length > 0" class="mb-4" density="compact">
              <thead><tr><th scope="col">Property</th><th scope="col">Value</th><th scope="col" /></tr></thead>

              <tbody>
                <tr v-for="(row, i) in capability.properties" :key="i">
                  <td v-for="(item, c) in row" :key="c" :class="{ 'text-medium-emphasis': c === 2 }">{{ item.text }}</td>
                </tr>
              </tbody>
            </v-table>

            <LabRules :rules="rules(capability)" />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </section>
  </LabCard>
</template>

<script lang="ts" setup>
  import type { Rule } from './Lab/terms'
  import { type CapabilityView, readCapabilityGroups } from './Lab/capabilities'

  // What an asset offers and needs (IDTA 02020 CapabilityDescription), with the lab's conditions, effects, duration and call written
  // out as text, so a person can check what the planner reads.
  defineOptions({
    name: 'CapabilityDescription',
    semanticId: 'https://admin-shell.io/idta/SubmodelTemplate/CapabilityDescription/1/0',
  })

  const props = defineProps({
    submodelElementData: {
      type: Object as any,
      default: {} as any,
    },
  })

  const groups = computed(() => readCapabilityGroups(props.submodelElementData ?? {}))
  const summary = (capability: CapabilityView): string => capability.properties.filter(row => row[1]!.text !== '—').slice(0, 3).map(([name, value]) => `${name!.text} ${value!.text}`).join(' · ')
  function rules (capability: CapabilityView): Rule[] {
    return [
      { label: 'Who takes part', lines: capability.subjects.map(subject => `${subject.name}: ${subject.stands}`) },
      ...capability.rules,
      { label: 'How long it takes', lines: [capability.duration, ...capability.durationArguments.map(argument => `${argument.name}: ${argument.reads}, of ${argument.of}`)].filter(Boolean) },
      { label: 'What it costs', lines: [capability.cost].filter(Boolean) },
      { label: 'How it is called', lines: [...capability.call.map(input => `${input.input} := ${input.value}`), capability.answer].filter(Boolean) },
    ].filter(rule => rule.lines.length > 0)
  }
</script>
