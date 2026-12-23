<template>
  <v-tabs v-model="part" class="mb-4" color="primary" show-arrows>
    <v-tab value="one">One vial, two stations</v-tab>
    <v-tab value="choice">The negotiation</v-tab>
    <v-tab value="inside">Inside the agents</v-tab>
  </v-tabs>

  <p class="text-body-medium mb-4">{{ ABOUT[part] }}</p>

  <AgentStory
    v-if="part === 'one'"
    key="one"
    scene="one"
    :steps="one"
    :story="recording.one"
  />

  <AgentStory
    v-else-if="part === 'choice'"
    key="choice"
    scene="choice"
    :steps="choice"
    :story="recording.choice"
  />

  <AgentInside v-else :recording="recording" />
</template>

<script setup lang="ts">
  import type { Recording } from './story'
  import AgentInside from './AgentInside.vue'
  import AgentStory from './AgentStory.vue'
  import recorded from './recording.json'
  import { negotiation, stepsOf } from './story'

  const ABOUT = {
    one: 'One shuttle takes one vial to filling and to stoppering. The messages were recorded from the real agents with simulated modules; here they are played slowly.',
    choice: 'Two vials and two stoppering stations. Each vial\'s agent asks all stations, weighs their quotes and books the one where it is done first.',
    inside: 'What each kind of agent reads, works out and sends. The signs behind the values show where they come from.',
  }

  const recording = recorded as unknown as Recording
  const part = ref<'one' | 'choice' | 'inside'>('one')
  const one = stepsOf(recording.one)
  const choice = negotiation(recording.choice)
</script>
