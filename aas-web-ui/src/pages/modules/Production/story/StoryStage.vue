<template>
  <svg aria-label="The agents, their messages over Zenoh, and the table" class="story-stage" role="img" :viewBox="`0 0 ${WIDTH} ${HEIGHT}`">
    <!-- The agents, each on the wire to Zenoh. -->
    <g v-for="card in cards" :key="card.agent.id">
      <line
        class="wire"
        :class="{ active: card.active }"
        :x1="card.x + card.w / 2"
        :x2="card.x + card.w / 2"
        :y1="CARD"
        :y2="BAND"
      />

      <rect
        class="card"
        :class="{ active: card.active }"
        height="86"
        rx="12"
        :width="card.w"
        :x="card.x"
        y="10"
      />

      <image
        :height="card.picture"
        :href="pictureOf(card.agent.id)"
        :width="card.picture"
        :x="card.x + 4"
        :y="53 - card.picture / 2"
      />

      <text class="name" :x="card.x + card.picture + 8" y="40">{{ nameOf(card.agent.id) }}</text>
      <text class="role" :x="card.x + card.picture + 8" y="58">{{ ROLES[card.agent.kind] }}</text>
      <text class="status" :class="{ busy: card.busy }" :x="card.x + card.picture + 8" y="80">{{ card.status }}</text>
    </g>

    <!-- Zenoh: every message goes over it, to whoever serves or subscribes its key. -->
    <rect
      class="band"
      height="42"
      rx="21"
      :width="WIDTH - 20"
      x="10"
      :y="BAND"
    />

    <text class="band-name" x="34" :y="BAND + 27">Zenoh</text>
    <text class="band-key" :x="WIDTH / 2" :y="BAND + 62">{{ key }}</text>
    <text class="band-side" :x="WIDTH - 34" :y="BAND + 27">web UI</text>

    <!-- The table, the shuttles on it and the modules' tools over them. -->
    <g :transform="`translate(${(WIDTH - STAGE.width * SCALE) / 2} ${BAND + TABLE}) scale(${SCALE})`">
      <image
        :height="STAGE.height"
        :href="stages[scene]"
        :width="STAGE.width"
        x="0"
        y="0"
      />

      <image
        v-for="shuttle in shuttlesNow"
        :key="shuttle.id"
        height="100"
        :href="shuttle.picture"
        width="100"
        :x="shuttle.x - 50"
        :y="shuttle.y - 70"
      />

      <text
        v-for="shuttle in shuttlesNow"
        :key="`name ${shuttle.id}`"
        class="vial-name"
        :x="shuttle.x + 38"
        :y="shuttle.y + 26"
      >{{ shuttle.name }}</text>

      <image
        v-for="tool in tools"
        :key="tool.id"
        :height="tool.height"
        :href="tool.picture"
        :width="tool.width"
        :x="tool.x"
        :y="tool.y"
      />
    </g>

    <!-- The messages on their way. -->
    <g v-for="(pill, i) in pills" :key="i" :opacity="pill.opacity" :transform="`translate(${pill.x} ${pill.y})`">
      <rect
        :fill="pill.color"
        height="22"
        rx="11"
        :width="pill.w"
        :x="-pill.w / 2"
        y="-11"
      />

      <text class="pill" y="4.5">{{ pill.text }}</text>
    </g>
  </svg>
</template>

<script setup lang="ts">
  import type { Flight, Step, StoryAgent, StoryCase } from './story'
  import { onStage, pictureOf, shuttles, STAGE, stages, toolOf } from './pictures'
  import { nameOf, poseAt, vialAt, working } from './story'

  /** ``progress``: how far the step is shown, 0 to 1. */
  const props = defineProps<{ story: StoryCase, scene: 'one' | 'choice', step: Step, progress: number }>()

  const WIDTH = 1000
  const CARD = 96
  const BAND = 128
  const SCALE = 0.92
  const TABLE = 72
  const HEIGHT = BAND + TABLE + STAGE.height * SCALE
  const ROLES = { product: 'product agent', resource: 'resource agent', transport: 'transport agent' }
  const COLORS: Record<string, string> = { quoting: '#3F6E99', booking: '#8C6710', biddingprotocol: '#C2560F', event: '#56708A' }

  const now = computed(() => props.step.t + (props.step.until - props.step.t) * props.progress)
  const busy = computed(() => working(props.story, props.step.kind === 'pass' ? props.step.t : props.step.t - 0.001))

  // The agents ------------------------------------------------------------------------------------------------------

  const phase = computed(() => {
    const n = props.step.flights.length
    return n === 0 ? -1 : Math.min(n - 1, Math.floor(props.progress * n))
  })
  const flying = computed<Flight[]>(() => props.step.flights[phase.value] ?? [])

  const cards = computed(() => {
    const agents = props.story.agents
    const w = (WIDTH - 20 - (agents.length - 1) * 12) / agents.length
    const talking = new Set(flying.value.flatMap(flight => [flight.from, ...flight.to]))
    return agents.map((agent, i) => ({
      agent, w, picture: w < 180 ? 46 : 66, x: 10 + i * (w + 12), ...statusOf(agent),
      active: talking.has(agent.id) || (props.step.kind === 'decision' && props.step.messages[0]?.from === agent.id),
    }))
  })

  function statusOf (agent: StoryAgent): { status: string, busy: boolean } {
    if (props.step.kind === 'decision' && props.step.messages[0]?.from === agent.id) return { status: 'decides', busy: true }
    if (agent.kind === 'product') {
      const work = busy.value.find(item => item.by === agent.id)
      if (props.step.kind !== 'pass' && props.step.messages[0]?.from === agent.id && props.step.kind === 'ask') return { status: 'asks', busy: true }
      if (!work) return { status: '', busy: false }
      return { status: work.agent === 'transport' ? 'on its way' : `at ${nameOf(work.agent)}`, busy: false }
    }
    const vials = busy.value.filter(item => item.agent === agent.id).map(item => nameOf(item.by).replace('Vial ', ''))
    if (vials.length === 0) return { status: 'free', busy: false }
    return { status: `${agent.kind === 'transport' ? 'carries' : 'works on'} vial ${vials.join(', ')}`, busy: true }
  }

  const key = computed(() => {
    const one = flying.value[0]?.message
    return one?.key ? `aaspire/lab/${one.key}` : ''
  })

  // The messages ----------------------------------------------------------------------------------------------------

  const pills = computed(() => {
    const n = props.step.flights.length
    if (n === 0 || props.progress >= 1) return []
    const local = props.progress * n - phase.value
    // two calls to the same agents at once fly as one
    const all = flying.value.flatMap(flight => (flight.to.length > 0 ? flight.to : ['web UI']).map(to => ({ flight, to })))
      .filter(({ flight, to }, i, list) => list.findIndex(other => other.flight.from === flight.from && other.to === to) === i)
    return all.flatMap(({ flight, to }, i) => {
      const lag = Math.min(0.25, 0.05 * i)
      const share = (local - lag) / (0.72)
      if (share <= 0 || share >= 1.12) return []
      const [x, y] = along(centre(flight.from), to === 'web UI' ? undefined : centre(to), Math.min(1, share))
      const text = flight.message.type
      return [{ x, y, text, w: text.length * 7.2 + 20, color: COLORS[(flight.message.protocol ?? '').split('/').find(part => part in COLORS) ?? 'event'] ?? '#56708A', opacity: Math.min(1, share * 8, Math.max(0, (1.12 - share) * 9)) }]
    })
  })

  function centre (agent: string): number {
    const card = cards.value.find(item => item.agent.id === agent)
    return card ? card.x + card.w / 2 : WIDTH / 2
  }

  /** From a card down to Zenoh, along it, and up to the other card (to its end: to who listens). */
  function along (a: number, b: number | undefined, share: number): [number, number] {
    const middle = BAND + 21
    const path = b === undefined ? [[a, CARD], [a, middle], [WIDTH - 50, middle]] : [[a, CARD], [a, middle], [b, middle], [b, CARD]]
    const lengths = path.slice(1).map(([x, y], i) => Math.hypot(x! - path[i]![0]!, y! - path[i]![1]!))
    let left = share * lengths.reduce((sum, length) => sum + length, 0)
    for (const [i, length] of lengths.entries()) {
      if (left <= length || i === lengths.length - 1) {
        const part = length > 0 ? Math.min(1, left / length) : 1
        return [path[i]![0]! + part * (path[i + 1]![0]! - path[i]![0]!), path[i]![1]! + part * (path[i + 1]![1]! - path[i]![1]!)]
      }
      left -= length
    }
    return [a, CARD]
  }

  // The table -------------------------------------------------------------------------------------------------------

  const shuttlesNow = computed(() => Object.entries(props.story.shuttles).map(([id, path]) => {
    const [px, py] = poseAt(path, now.value)
    const [x, y] = onStage(px, py)
    const vial = props.story.agents.find(agent => String(agent.shuttle) === id)?.id ?? ''
    const state = vialAt(props.story, vial, now.value - (props.step.kind === 'message' && props.progress < 0.7 ? 0.001 : 0))
    return { id, x, y, picture: shuttles[state], name: state === 'none' ? '' : nameOf(vial) }
  }).toSorted((a, b) => a.y - b.y))

  const tools = computed(() => props.story.agents.flatMap(agent => {
    const tool = agent.station && toolOf(agent.id, agent.station)
    if (!tool) return []
    const work = busy.value.find(item => item.agent === agent.id)
    // down in the first fifth of its work, up again in the last
    const share = work ? (now.value - work.from) / Math.max(0.1, work.until - work.from) : 0
    const down = work ? Math.max(0, Math.min(1, share * 5, (1 - share) * 5)) : 0
    return [{ ...tool, id: agent.id, y: tool.y + down * tool.travel }]
  }))
</script>

<style scoped>
.story-stage { width: 100%; display: block; }
text { fill: rgb(var(--v-theme-on-surface)); font-size: 13px; }
.card { fill: rgb(var(--v-theme-surface)); stroke: rgba(var(--v-border-color), 0.3); stroke-width: 1.5; }
.card.active { stroke: #F07D2E; stroke-width: 3; }
.wire { stroke: rgba(var(--v-border-color), 0.35); stroke-width: 2.5; }
.wire.active { stroke: #F07D2E; }
.name { font-size: 16px; font-weight: 700; }
.role { opacity: .7; }
.status { opacity: .8; }
.status.busy { opacity: 1; font-weight: 700; }
.band { fill: rgba(var(--v-theme-on-surface), 0.07); stroke: rgba(var(--v-border-color), 0.3); }
.band-name { font-weight: 700; font-size: 15px; }
.band-key { text-anchor: middle; font-family: ui-monospace, Consolas, monospace; font-size: 14px; }
.band-side { text-anchor: end; opacity: .7; }
.pill { fill: #fff; text-anchor: middle; font-size: 12.5px; font-weight: 700; }
.vial-name { font-size: 15px; font-weight: 700; fill: #FFFFFF; stroke: #2B3134; stroke-width: 3px; paint-order: stroke; }
</style>
