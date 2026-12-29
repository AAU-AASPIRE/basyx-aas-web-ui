<template>
  <v-card
    border
    class="mb-4"
    flat
    rounded="lg"
    title="Write a Process AAS"
  >
    <v-card-text>
      <p class="text-body-small text-medium-emphasis mb-4">Choose a saved product and line to publish the assignments prepared in the Process Sequence editor.</p>

      <div class="d-flex ga-3 flex-wrap align-start">
        <v-autocomplete
          v-model="productId"
          :disabled="working || dirty"
          item-title="name"
          item-value="id"
          :items="products.map(item => ({ name: label(item.shell), id: item.shell.id }))"
          label="Product AAS"
        />

        <v-autocomplete
          v-model="systemId"
          :disabled="working || dirty"
          item-title="name"
          item-value="id"
          :items="systems.map(item => ({ name: label(item.shell), id: item.shell.id }))"
          label="Production system AAS"
        />

        <v-btn
          class="mt-2"
          :disabled="working || dirty || needsReload || !editable || !uploading || !productId || !systemId"
          :loading="writing"
          prepend-icon="mdi-file-link-outline"
          @click="$emit('write')"
        >Write</v-btn>
      </div>
    </v-card-text>
  </v-card>

  <v-card
    v-for="process in processes"
    :key="process.shell.id"
    border
    class="mb-3"
    flat
    rounded="lg"
    :subtitle="process.shell.id"
    :title="label(process.shell)"
  >
    <v-card-text class="d-flex flex-wrap ga-2">
      <v-chip
        v-for="reference in children(submodel(process, 'ProcessInformation')).filter(node => node.modelType === 'ReferenceElement')"
        :key="reference.idShort"
        label
        size="small"
        :title="reference.value?.keys?.map((key: Element) => key.value).join(' / ')"
        variant="tonal"
      >{{ reference.idShort }}: {{ pointsAt(reference) }}</v-chip>
    </v-card-text>

    <v-card-actions><v-btn @click="$emit('inspect', process)">Inspect assignments and validation</v-btn></v-card-actions>
  </v-card>

  <v-empty-state v-if="processes.length === 0" title="No Process AASs found" />
</template>
<script setup lang="ts">
  import type { Element, Model } from './model'
  import { base64Decode } from '@/utils/EncodeDecodeUtils'
  import { children, label, submodel } from './model'
  const props = defineProps<{ products: Model[], systems: Model[], processes: Model[], working: boolean, dirty: boolean, needsReload: boolean, editable: boolean, uploading: boolean, writing: boolean }>()
  defineEmits<{ write: [], inspect: [model: Model] }>()
  const productId = defineModel<string>('productId')
  const systemId = defineModel<string>('systemId')

  /** What a reference points at, by its AAS's name; an id made from another one (a plan's) by the one it was made from. */
  function pointsAt (reference: Element): string {
    const id = String(reference.value?.keys?.at(-1)?.value ?? '')
    const known = [...props.products, ...props.systems].find(item => item.shell.id === id)
    if (known) return label(known.shell)
    const last = id.split('/').findLast(Boolean) ?? id
    const from = last.startsWith('aHR0c') ? base64Decode(last) : last
    return from.split('/').findLast(Boolean) ?? from
  }
</script>
