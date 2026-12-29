<template>
  <v-defaults-provider :defaults="LOOK">
    <v-container class="module-page pa-4 pa-md-6" fluid>
      <header class="module-heading d-flex align-center flex-wrap ga-3 mb-4">
        <div class="module-heading__text">
          <h1 class="text-headline-small">{{ title }}</h1>
          <p class="text-body-medium text-medium-emphasis"><slot name="text">{{ text }}</slot></p>
        </div>

        <div v-if="$slots.actions" class="module-heading__actions d-flex align-center flex-wrap ga-2">
          <slot name="actions" />
        </div>
      </header>

      <slot />
    </v-container>
  </v-defaults-provider>
</template>

<script lang="ts" setup>
  // The frame of a module's page: its name and what it is for, what can be done with it on the right, and one look for the cards,
  // fields and panels in it. A page says only what differs.
  defineProps<{ title: string, text?: string }>()

  const field = { variant: 'outlined', density: 'compact' }
  const LOOK = {
    VCard: { border: true, flat: true, rounded: 'lg' },
    VExpansionPanels: { elevation: 0, class: 'border rounded-lg overflow-hidden' },
    VAutocomplete: field,
    VCombobox: field,
    VNumberInput: field,
    VSelect: field,
    VTextField: field,
    VTextarea: field,
  }
</script>

<style scoped>
  /* The titles of cards, all alike whether given as a prop or in a slot. */
  .module-page :deep(.v-card-title) {
    font-size: 1rem;
    font-weight: 500;
    line-height: 1.5;
    letter-spacing: 0.009375em;
  }

  /* Links in the theme's colour, not the browser's blue. */
  .module-page :deep(p a) {
    color: rgb(var(--v-theme-primary));
  }

  .module-heading__text {
    flex: 1 1 420px;
    min-width: 0;
  }

  .module-heading__text p {
    max-width: 90ch;
  }

  .module-heading__actions {
    flex: 0 1 auto;
  }

  .module-heading__actions :deep(.v-select),
  .module-heading__actions :deep(.v-autocomplete) {
    min-width: 180px;
  }
</style>
