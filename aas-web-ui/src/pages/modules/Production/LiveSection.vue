<template>
  <v-container class="pa-4 pa-md-6" fluid>
    <div class="d-flex align-center ga-3 mb-4 flex-wrap">
      <div>
        <h1 class="text-headline-medium">Live</h1>
        <p class="text-body-medium">The line as it runs: the table, the modules round it and the shuttles with their products.</p>
      </div>

      <v-spacer />

      <v-select
        v-if="lines.length > 1"
        v-model="lineId"
        density="compact"
        hide-details
        item-title="name"
        item-value="id"
        :items="lines.map(item => ({ name: label(item.shell), id: item.shell.id }))"
        label="Production line"
        max-width="320"
        variant="outlined"
      />

      <v-btn :loading="loading" prepend-icon="mdi-refresh" variant="text" @click="refresh">Read the AAS server again</v-btn>
    </div>

    <LineControls class="mb-4" :connected="false" />

    <div class="d-flex align-center ga-2 mb-3 text-body-small flex-wrap">
      <v-icon :color="stream.color" icon="mdi-circle" size="x-small" />
      <span>{{ stream.text }}</span>
      <v-spacer />

      <v-switch
        v-model="showFrames"
        color="primary"
        density="compact"
        hide-details
        label="Coordinate frames"
      />
    </div>

    <v-alert
      v-if="error"
      class="mb-3"
      density="compact"
      type="warning"
      variant="tonal"
    >{{ error }}</v-alert>

    <v-alert
      v-if="shape.source === 'lab'"
      class="mb-3"
      density="compact"
      type="info"
      variant="tonal"
    >
      Neither the planar controller nor the AAS server has given the table's layout: the lab's table ({{ LAB_TABLE.columns }} by {{ LAB_TABLE.rows }} flyways of {{ LAB_TABLE.pitch }} mm) is drawn.
    </v-alert>

    <v-row>
      <v-col cols="12" lg="8">
        <v-card border flat rounded="lg">
          <TableBoard
            aria-label="The planar table with the modules round it"
            :frames="showFrames ? board.frames : undefined"
            :geometry="shape.geometry"
            :modules="board.modules"
            :robots="robots"
            :selected="selected"
            :shuttles="shuttles"
            :tools="tools"
            @select="selected = $event.id"
          />
        </v-card>
      </v-col>

      <v-col cols="12" lg="4">
        <v-card border flat rounded="lg" title="Modules">
          <v-list density="compact">
            <v-list-item
              v-for="item in board.modules"
              :key="item.id"
              :active="selected === item.id"
              :subtitle="`${item.pose.x}, ${item.pose.y} mm · ${item.pose.yaw}° · ${item.from}`"
              :title="item.name"
              @click="selected = item.id"
            >
              <template #append><v-chip :color="item.color" size="small" variant="tonal">{{ item.state ?? 'no state' }}</v-chip></template>
            </v-list-item>
          </v-list>

          <v-card-text v-if="board.modules.length === 0">No module is placed on this table yet.</v-card-text>
        </v-card>

        <v-card
          border
          class="mt-4"
          flat
          rounded="lg"
          title="Robots"
        >
          <v-list density="compact">
            <v-list-item
              v-for="item in robots"
              :key="item.id"
              :active="selected === item.id"
              :subtitle="`${item.model} · ${CORNER_NAMES[item.corner]} corner · ${item.ip} · base ${item.base.x}, ${item.base.y} mm, ${item.base.yaw}°`"
              :title="`${item.name} · ${item.role}`"
              @click="selected = item.id"
            />
          </v-list>
        </v-card>

        <v-card
          border
          class="mt-4"
          flat
          rounded="lg"
          title="Shuttles"
        >
          <v-list density="compact">
            <v-list-item
              v-for="item in message?.shuttles ?? []"
              :key="item.id"
              :active="selected === item.name"
              :subtitle="item.x === undefined ? 'no position yet' : `${item.x}, ${item.y} mm · ${item.rz}° · ${item.xbot}`"
              :title="`${item.id} · ${item.name}`"
              @click="selected = item.name"
            >
              <template #append><v-chip :color="stateColor(item.state)" size="small" variant="tonal">{{ item.state }}</v-chip></template>
            </v-list-item>
          </v-list>

          <v-card-text v-if="!message">No shuttle data: the planar controller publishes it with MQTT_URL set.</v-card-text>
        </v-card>

        <v-card
          border
          class="mt-4"
          flat
          rounded="lg"
          subtitle="The modules' points in the table's frame, from their coordinates"
          title="Coordinate frames"
        >
          <v-list density="compact">
            <v-list-item
              v-for="frame in points"
              :key="frame.id"
              :active="selected === frame.aas"
              :subtitle="`${frame.meaning} · ${frame.x}, ${frame.y}, ${frame.z} mm · ${frame.heading}°`"
              :title="`${frameLabel(frame)} · ${short(frame.owner)} ${frame.name}`"
              @click="selected = frame.aas"
            />
          </v-list>

          <v-card-text v-if="points.length === 0">No module on the table has a processing or transfer point in its coordinates.</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
  import type { BoardModule, BoardTool } from './components/TableBoard.vue'
  import type { Placement } from './frames'
  import { asset, kind, label, moduleFront, TABLE_AAS } from '../Configurator/model'
  import LineControls from './components/LineControls.vue'
  import TableBoard from './components/TableBoard.vue'
  import { frameLabel, moduleBases, moduleKind, placeFrames } from './frames'
  import { stateColor } from './health'
  import { boardShuttles, layoutGeometry } from './live'
  import { CORNER_NAMES, LAB_ROBOTS, robotFrame } from './robots'
  import { useHealth } from './useHealth'
  import { LAB_TABLE, labGeometry, useLine } from './useLine'
  import { useTable } from './useTable'

  const { models, loading, error, lineId, lines, line, members, table, geometry, refresh } = useLine()
  const { list } = useHealth()
  const { message, layout, connected, error: streamError, broker, age } = useTable()
  const shuttles = computed(() => boardShuttles(message.value))
  /** How the table's stream is: live, quiet (the controller stopped publishing) or not connected. */
  const stream = computed(() => {
    if (!connected.value) {
      return { color: 'error', text: `No connection to the table's MQTT broker (${broker.value || 'not set'})${streamError.value ? `: ${streamError.value}` : ''}` }
    }
    if (age.value === undefined) {
      return { color: 'warning', text: `Connected to ${broker.value}; the planar controller has not published` }
    }
    if (age.value > 10) {
      return { color: 'warning', text: `The planar controller last published ${Math.round(age.value)} s ago` }
    }
    return { color: 'success', text: `Live from the planar controller: ${message.value!.table.name} ${message.value!.table.state}, ${shuttles.value.length} shuttles` }
  })

  const selected = ref('')
  const showFrames = ref(localStorage.getItem('production.frames') !== 'false')
  watch(showFrames, show => localStorage.setItem('production.frames', String(show)))

  /** The table's flyways: as its PMC has them (the planar controller publishes the layout), else as
   * its AAS has them, else the lab's table. */
  const shape = computed(() => {
    if (layout.value) {
      return { geometry: layoutGeometry(layout.value), source: 'controller' }
    }
    if (table.value && geometry.value) {
      return { geometry: geometry.value, source: 'aas' }
    }
    return { geometry: labGeometry(), source: 'lab' }
  })

  const short = (name: string) => name.replace(/(Module)?AAS$/, '')

  /** Where the modules' services say they are plugged in (their switch port's place on the table). */
  const ports = computed(() => new Map(list.value.flatMap(reading => reading.position?.pose ? [[reading.service.id, reading.position] as const] : [])))

  /** Every coordinate placed in the table's frame (frames.ts): a module's base where its port is, or
   * where its AAS has it; its points follow it. */
  const frames = computed(() => {
    const placements: Record<string, Placement> = Object.fromEntries([...ports.value].map(([id, position]) => [id, { pose: position.pose, relativeTo: position.relative_to }]))
    return placeFrames(models.value, { table: table.value, rootAas: [TABLE_AAS.id, TABLE_AAS.idShort, TABLE_AAS.asset], placements })
  })

  /** The modules on the table: those plugged into a port, and those the AAS places that are on the
   * line; each with its state from its module service. */
  const robots = LAB_ROBOTS

  const board = computed(() => {
    const byId = new Map(list.value.map(reading => [reading.service.id, reading]))
    // A module whose service stopped answering is offline, not in the state it last reported; it is asked again every 3 s.
    const state = (id: string) => {
      const reading = byId.get(id)
      return reading?.error ? 'offline' : reading?.health?.module?.state
    }
    const bases = moduleBases(frames.value)
    const modules: (BoardModule & { from: string })[] = models.value.flatMap(model => {
      const id = model.shell.id
      const port = ports.value.get(id)
      const base = bases.get(id)
      if (kind(model) !== 'Module' || (!port && (!base || (line.value && !members.value.has(asset(model)))))) {
        return []
      }
      const pose = base ?? port!.pose
      const from = port ? `port ${port.port ?? '?'}${port.side ? `, ${port.side}` : ''}` : 'its AAS'
      const name = short(label(model.shell))
      const now = state(id)
      return [{ id, name, kind: moduleKind(name), pose, from, state: now, color: now === 'offline' ? 'error' : stateColor(now) }]
    })
    const shown = new Set(modules.map(item => item.id))
    const drawn = frames.value.filter(frame => frame.meaning === 'TableBase' ? frame.source === 'root' : shown.has(frame.aas) && ['ModuleBase', 'ProcessingPoint', 'TransferPoint'].includes(frame.meaning))
    return { modules, frames: [...drawn, ...robots.map(robot => robotFrame(robot))] }
  })

  /** Each module's end effectors (its EndEffector coordinates), with a boom from the module's base on the table's edge. */
  const tools = computed<BoardTool[]>(() => board.value.modules.flatMap(item => frames.value
    .filter(frame => frame.aas === item.id && frame.meaning === 'EndEffector')
    .map(frame => {
      const front = moduleFront(item.pose, shape.value.geometry.pitch)
      return { id: frame.id, kind: item.kind, x: frame.x, y: frame.y, from: [front.x, front.y] as [number, number], title: `${item.name} ${frame.name}: ${frame.x}, ${frame.y}, ${frame.z} mm` }
    })))

  const points = computed(() => board.value.frames.filter(frame => frame.meaning === 'ProcessingPoint' || frame.meaning === 'TransferPoint'))
</script>
