<template>
  <v-dialog v-model="open" max-width="580">
    <v-card title="Create production line AAS">
      <v-card-text>
        <v-text-field v-model="name" label="Line name" />
        <v-text-field v-model="id" label="Line AAS identifier" />

        <v-select
          v-if="tables.length > 0"
          v-model="tableId"
          item-title="name"
          item-value="id"
          :items="tables.map(table => ({ name: label(table.shell), id: table.shell.id }))"
          label="Planar table"
        />

        <template v-else>
          <v-alert class="mb-4" density="compact" type="info" variant="tonal">The AAS server has no planar table yet. A draft of the table's AAS is made with the line and saved with it: its flyways and their coordinates. When modreg registers the table from its controller, it fills in the rest under the same identifier.</v-alert>

          <div class="d-flex ga-3">
            <v-text-field v-model.number="columns" label="Columns (X)" min="1" type="number" />
            <v-text-field v-model.number="rows" label="Rows (Y)" min="1" type="number" />

            <v-text-field
              v-model.number="pitch"
              label="Flyway size"
              min="1"
              suffix="mm"
              type="number"
            />
          </div>
        </template>

        <p class="mt-4">The line references this table and the modules you add from the catalog. Existing resource identities and their coordinates are shared.</p>
        <v-alert v-if="error" class="mt-3" type="warning" variant="tonal">{{ error }}</v-alert>
      </v-card-text>

      <v-card-actions><v-btn @click="open = false">Cancel</v-btn><v-spacer /><v-btn :disabled="!name.trim() || !id.trim() || (tables.length > 0 && !tableId)" @click="create">Create line draft</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
  import type { Model } from './model'
  import { label, newSystem, newTable, TABLE_AAS } from './model'
  import { uuid } from './uuid'
  const open = defineModel<boolean>({ default: false })
  const props = defineProps<{ tables: Model[], existingIds: string[] }>()
  /** ``table`` is a new table's draft, when the server had none to choose. */
  const emit = defineEmits<{ create: [model: Model, table?: Model] }>()
  const name = ref('')
  const id = ref(`urn:uuid:${uuid()}`)
  const tableId = ref('')
  // The lab's table (deploy's places.yaml): 3 columns by 4 rows of 240 mm flyways.
  const columns = ref(3)
  const rows = ref(4)
  const pitch = ref(240)
  const error = ref('')
  watch(open, active => {
    if (active) {
      name.value = ''
      id.value = `urn:uuid:${uuid()}`
      tableId.value = props.tables[0]?.shell.id ?? ''
      error.value = ''
    }
  })
  function create () {
    try {
      if (props.existingIds.includes(id.value.trim())) throw new Error('That AAS identifier already exists.')
      if (props.tables.length === 0) {
        if (props.existingIds.includes(TABLE_AAS.id)) throw new Error(`${TABLE_AAS.idShort} exists but has no table coordinates; register the table with modreg first.`)
        const table = newTable(Number(columns.value), Number(rows.value), Number(pitch.value))
        emit('create', newSystem(name.value, id.value.trim(), table), table)
      } else {
        const table = props.tables.find(model => model.shell.id === tableId.value)
        if (!table) throw new Error('Select an available table.')
        emit('create', newSystem(name.value, id.value.trim(), table))
      }
      open.value = false
    } catch (error_) {
      error.value = String(error_)
    }
  }
</script>
