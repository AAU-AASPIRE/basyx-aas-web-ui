<template>
  <v-dialog v-model="open" max-width="720" :persistent="binding" scrollable>
    <v-card aria-label="Matching resources">
      <v-card-title class="d-flex align-center">
        Matching resources
        <v-spacer />

        <v-btn
          aria-label="Close matching resources"
          :disabled="binding"
          icon="mdi-close"
          size="small"
          variant="text"
          @click="open = false"
        />
      </v-card-title>

      <v-card-text>
        <p class="text-body-small mb-3">Choose one resource for this step. {{ suitable }} within declared limits{{ later ? `, ${later} of them after a reconfiguration` : '' }}.</p>
        <v-progress-linear v-if="loading" class="mb-3" color="blue-darken-2" indeterminate />

        <v-alert
          v-if="error"
          class="mb-3"
          density="compact"
          type="warning"
          variant="tonal"
        >{{ error }}</v-alert>

        <p v-if="visible.length === 0 && !loading && !error" class="text-body-small">No resources offer these capabilities.</p>

        <v-card
          v-for="match in visible"
          :key="match.aasId"
          :aria-label="resourceName(match.aasId)"
          border
          class="mb-3"
          rounded="lg"
          variant="flat"
        >
          <div class="d-flex align-center flex-wrap ga-2 pa-3">
            <span class="text-body-small font-weight-bold">{{ resourceName(match.aasId) }}</span>
            <v-chip :color="status[match.status].color" size="small">{{ status[match.status].title }}</v-chip>

            <v-chip
              v-if="match.availability === 'AfterReconfiguration'"
              color="info"
              prepend-icon="mdi-wrench-clock"
              size="small"
              variant="tonal"
            >After a reconfiguration</v-chip>

            <v-spacer />

            <v-btn
              v-if="match.status === 'match'"
              :aria-label="`Use ${resourceName(match.aasId)}`"
              color="blue-darken-2"
              :disabled="binding"
              size="small"
              variant="flat"
              @click="emit('assign', match)"
            >Use resource</v-btn>
          </div>

          <p v-if="match.availability === 'AfterReconfiguration'" class="text-body-small px-3 pb-2">
            {{ match.reconfigure.join(', ') || 'A skill' }} is described in the resource's AAS but not built yet: the module offers this once
            it is built (modsync reconfigure). The step can be bound to it now.
          </p>

          <v-expansion-panels v-if="match.reasons.length > 0" variant="accordion">
            <v-expansion-panel title="Comparison details">
              <v-expansion-panel-text>
                <p v-for="reason in match.reasons" :key="reason" class="text-body-small mb-1">{{ reason }}</p>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </v-card>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
  import type { CapabilityMatch } from '../utils/capabilityMatching'

  const props = defineProps<{ matches: CapabilityMatch[], resources: { id: string, name: string }[], binding: boolean, error: string, loading?: boolean }>()
  const emit = defineEmits<{ assign: [match: CapabilityMatch] }>()
  const open = defineModel<boolean>({ required: true })
  const status = {
    match: { title: 'Within declared limits', color: 'success' },
    unknown: { title: 'Needs verification', color: 'warning' },
    mismatch: { title: 'Outside requirements', color: 'error' },
  }
  // Matches first, of those the ones offered now.
  const visible = computed(() => props.matches.filter(match => match.capabilities.length > 0).toSorted((a, b) => Number(b.status === 'match') - Number(a.status === 'match')
    || Number(a.availability !== 'Now') - Number(b.availability !== 'Now')))
  const suitable = computed(() => visible.value.filter(match => match.status === 'match').length)
  const later = computed(() => visible.value.filter(match => match.status === 'match' && match.availability === 'AfterReconfiguration').length)

  function resourceName (id: string): string {
    return props.resources.find(item => item.id === id)?.name ?? id
  }
</script>
