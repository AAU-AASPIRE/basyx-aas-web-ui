<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Operator</h1>
        <p class="text-body-medium">What the line asks of you: accept a task, carry out its steps, and say when each is done.</p>
      </div>

      <v-spacer />

      <v-select
        v-model="chosen"
        density="compact"
        hide-details
        item-title="id"
        item-value="id"
        :items="operators"
        label="You are"
        max-width="240"
        no-data-text="No operator AAS is connected"
        variant="outlined"
      />

      <v-switch
        color="success"
        density="compact"
        :disabled="!me || busy"
        hide-details
        label="Takes tasks"
        :model-value="me?.available ?? false"
        @update:model-value="run(() => setAvailable(me!.id, $event === true))"
      />
    </div>

    <v-alert
      v-if="error"
      class="mb-3"
      closable
      density="compact"
      type="warning"
      variant="tonal"
      @click:close="error = ''"
    >{{ error }}</v-alert>

    <v-alert
      v-if="me?.occupiedBy"
      class="mb-3"
      density="compact"
      icon="mdi-account-hard-hat-outline"
      type="info"
      variant="tonal"
    >
      You are on task {{ shortName(me.occupiedBy) }}.

      <template #append>
        <v-btn :disabled="busy" size="small" variant="text" @click="leaving = true">Leave it</v-btn>
      </template>
    </v-alert>

    <v-card v-for="call in mine" :key="call.id" class="pa-4 mb-3">
      <div class="d-flex align-center ga-3 flex-wrap">
        <v-icon color="primary" :icon="instruction(call).icon" size="32" />

        <div>
          <div class="text-title-medium">{{ instruction(call).title }}</div>
          <div class="text-body-medium">{{ instruction(call).text }}</div>
          <div class="text-body-small text-medium-emphasis">Task {{ shortName(call.session) }}, asked at {{ new Date(call.since).toLocaleTimeString() }}</div>
        </div>

        <v-spacer />

        <v-btn :disabled="busy" variant="text" @click="reply(call, { done: false })">{{ call.skill === 'Occupy' ? 'Decline' : 'Could not be done' }}</v-btn>

        <template v-if="SKILLS[call.skill]?.results">
          <v-btn
            v-for="result in SKILLS[call.skill]!.results"
            :key="result"
            color="primary"
            :disabled="busy"
            variant="tonal"
            @click="reply(call, { done: true, result })"
          >{{ result }}</v-btn>
        </template>

        <v-btn
          v-else
          color="primary"
          :disabled="busy || (call.skill === 'Occupy' && !!me?.occupiedBy)"
          @click="reply(call, { done: true })"
        >{{ call.skill === 'Occupy' ? 'Accept' : 'Done' }}</v-btn>
      </div>
    </v-card>

    <v-empty-state
      v-if="mine.length === 0"
      icon="mdi-check-circle-outline"
      :text="me ? 'What the line needs of you shows here.' : 'Choose who you are to see your tasks.'"
      title="Nothing to do"
    />

    <v-dialog v-model="leaving" max-width="420">
      <v-card title="Leave this task?">
        <v-card-text>What it still asks of you counts as not done, and the task fails if the line is still on it.</v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="leaving = false">Stay</v-btn>
          <v-btn color="error" variant="tonal" @click="run(() => leave(me!.id)).then(() => (leaving = false))">Leave</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script setup lang="ts">
  import type { Call, Operator, Reply } from './worklist'
  import { answer, instruction, leave, read, setAvailable, shortName, SKILLS } from './worklist'

  defineOptions({ inheritAttrs: false, moduleTitle: 'Operator', isDesktopModule: true, isOnlyVisibleWithSelectedAas: false })

  const operators = ref<Operator[]>([])
  const calls = ref<Call[]>([])
  const chosen = ref(localStorage.getItem('operator'))
  const busy = ref(false)
  const leaving = ref(false)
  const error = ref('')

  const me = computed(() => operators.value.find(operator => operator.id === chosen.value))
  const mine = computed(() => calls.value.filter(call => call.operator === chosen.value))

  async function load () {
    try {
      const list = await read()
      operators.value = list.operators
      calls.value = list.calls
    } catch (error_) {
      error.value = (error_ as Error).message
    }
  }

  async function run (action: () => Promise<unknown>) {
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (error_) {
      error.value = (error_ as Error).message
    }
    await load()
    busy.value = false
  }

  const reply = (call: Call, given: Reply) => run(() => answer(call, given))

  watch(chosen, id => localStorage.setItem('operator', id ?? ''))

  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    load()
    timer = setInterval(() => {
      if (!busy.value) load()
    }, 2000)
  })
  onBeforeUnmount(() => clearInterval(timer))
</script>
