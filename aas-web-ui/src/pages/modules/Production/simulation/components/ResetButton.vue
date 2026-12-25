<template>
  <span v-if="asking" class="asking">
    <span class="text-body-small">Its axis moves. Somebody stands at it?</span>
    <v-btn color="error" size="small" variant="flat" @click="answer(true)">Yes, reset it</v-btn>
    <v-btn size="small" variant="text" @click="answer(false)">No</v-btn>
  </span>

  <v-btn
    v-else
    color="primary"
    size="small"
    variant="flat"
    @click="real ? asking = true : emit('reset')"
  >Reset</v-btn>
</template>

<script setup lang="ts">
  /** A module's reset. A real one moves, so it is asked first, in place: a dialog would not be seen on the full screen. */
  defineProps<{ real: boolean }>()
  const emit = defineEmits<{ reset: [] }>()
  const asking = ref(false)

  function answer (yes: boolean) {
    asking.value = false
    if (yes) {
      emit('reset')
    }
  }
</script>

<style scoped>
.asking { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; }
</style>
