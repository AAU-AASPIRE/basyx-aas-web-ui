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

    <LineControls class="mb-4" />

    <div class="d-flex align-center ga-2 mb-3 text-body-small flex-wrap">
      <v-icon :color="stream.color" icon="mdi-circle" size="x-small" />
      <span>{{ stream.text }}</span>
      <v-spacer />

      <v-switch
        v-if="layout?.places"
        v-model="showPlaces"
        class="mr-4"
        color="primary"
        density="compact"
        hide-details
        label="Docks, queues and waiting places"
      />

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

    <v-alert
      v-if="layout?.remarks"
      class="mb-3"
      density="compact"
      title="The agents on the places of the shuttles"
      type="warning"
      variant="tonal"
    >
      <div v-for="remark in layout.remarks" :key="remark">{{ remark }}</div>
    </v-alert>

    <v-row>
      <v-col cols="12" lg="8">
        <v-card border flat rounded="lg">
          <TableBoard
            aria-label="The planar table with the modules round it"
            :frames="showFrames ? board.frames : undefined"
            :geometry="shape.geometry"
            :modules="board.modules"
            :places="showPlaces ? layout?.places : undefined"
            :robots="board.robots"
            :selected="selected"
            :shuttles="shuttles"
            @select="selected = $event.id"
          />
        </v-card>
      </v-col>

      <v-col cols="12" lg="4">
        <v-card border flat rounded="lg" title="Modules">
          <v-list density="compact">
            <v-list-item
              v-for="item in board.listed"
              :key="item.id"
              :active="selected === item.id"
              :subtitle="`${item.pose.x}, ${item.pose.y} mm · ${item.pose.yaw}° · ${item.from}`"
              :title="item.name"
              @click="selected = item.id"
            >
              <template #prepend><LinePicture class="mr-3" :name="item.name" /></template>
              <template #append><v-chip :color="item.color" size="small" variant="tonal">{{ item.state ?? 'no state' }}</v-chip></template>
            </v-list-item>
          </v-list>

          <v-card-text v-if="board.listed.length === 0">No module is placed on this table yet.</v-card-text>
        </v-card>

        <StockCard class="mt-4" />

        <v-card
          border
          class="mt-4"
          flat
          rounded="lg"
          title="Robots"
        >
          <v-list density="compact">
            <v-list-item
              v-for="item in board.robots"
              :key="item.id"
              :active="selected === item.id"
              :subtitle="`${item.model} · ${CORNER_NAMES[item.corner]} corner · ${item.ip} · base ${item.base.x}, ${item.base.y} mm`"
              :title="`${item.name} · ${item.role}${item.module ? ` · the ${item.module} module` : ''}`"
              @click="selected = item.id"
            >
              <template #prepend><LinePicture class="mr-3" :name="item.module || item.role" /></template>
              <template v-if="item.module" #append><v-chip :color="item.color" size="small" variant="tonal">{{ item.state ?? 'no state' }}</v-chip></template>
            </v-list-item>
          </v-list>
        </v-card>

        <ShuttlesCard
          class="mt-4"
          :selected="selected"
          :shuttles="message?.shuttles ?? []"
          @select="selected = $event"
        />

        <v-card
          border
          class="mt-4"
          flat
          rounded="lg"
          subtitle="Each module's point, where it works on the product, in the table's frame"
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

          <v-card-text v-if="points.length === 0">No module on the table has a processing point in its coordinates.</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup lang="ts">
  import type { BoardModule, BoardRobot } from './components/TableBoard.vue'
  import type { Placement } from './frames'
  import type { AasRobot, Robot } from './robots'
  import { asset, children, entry, kind, label, TABLE_AAS } from '../Configurator/model'
  import LineControls from './components/LineControls.vue'
  import ShuttlesCard from './components/ShuttlesCard.vue'
  import StockCard from './components/StockCard.vue'
  import TableBoard from './components/TableBoard.vue'
  import { frameLabel, moduleBases, moduleKind, placeFrames, POINT_MEANINGS } from './frames'
  import { stateColor } from './health'
  import { boardShuttles, layoutGeometry } from './live'
  import { CORNER_NAMES, describedRobots, LAB_ROBOTS, robotBase, robotFrame, robotModule } from './robots'
  import { useHealth } from './useHealth'
  import { LAB_TABLE, labGeometry, useLine } from './useLine'
  import { useTable } from './useTable'

  const { models, loading, error, lineId, lines, line, members, table, geometry, refresh } = useLine()
  const { list } = useHealth()
  const { message, layout, connected, error: streamError, broker, age, fresh } = useTable()
  /** Grey once the stream is lost or quiet: where they were last seen. */
  const shuttles = computed(() => fresh.value ? boardShuttles(message.value) : boardShuttles(message.value).map(item => ({ ...item, color: '#9e9e9e' })))
  /** How the table's stream is: live, quiet (the controller stopped publishing) or not connected. */
  const stream = computed(() => {
    if (!connected.value) {
      return { color: 'error', text: `No connection to the table's MQTT broker (${broker.value || 'not set'})${streamError.value ? `: ${streamError.value}` : ''}` }
    }
    if (age.value === undefined) {
      return { color: 'warning', text: `Connected to ${broker.value}; the planar controller has not published` }
    }
    if (!fresh.value) {
      return { color: 'warning', text: `The planar controller last published ${Math.round(age.value)} s ago: the shuttles (grey) are where they were then` }
    }
    return { color: message.value!.table.state === 'Aborted' ? 'error' : 'success', text: `Live from the planar controller: ${message.value!.table.name} ${message.value!.table.state}, ${shuttles.value.length} shuttles` }
  })

  const selected = ref('')
  const showFrames = ref(localStorage.getItem('production.frames') !== 'false')
  watch(showFrames, show => localStorage.setItem('production.frames', String(show)))

  const showPlaces = ref(localStorage.getItem('production.places') !== 'false')
  watch(showPlaces, show => localStorage.setItem('production.places', String(show)))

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

  const short = (name: string) => name.replace(/(Module)?(AAS)?$/, '')

  /** Where the modules' services say they are plugged in (their switch port's place on the table). */
  const ports = computed(() => new Map(list.value.flatMap(reading => reading.position?.pose ? [[reading.service.id, reading.position] as const] : [])))

  /** Every coordinate placed in the table's frame (frames.ts): a module's base where its port is, or
   * where its AAS has it; its points follow it. */
  const frames = computed(() => {
    const placements: Record<string, Placement> = Object.fromEntries([...ports.value].map(([id, position]) => [id, { pose: position.pose, relativeTo: position.relative_to }]))
    return placeFrames(models.value, { table: table.value, rootAas: [TABLE_AAS.id, TABLE_AAS.idShort, TABLE_AAS.asset], placements })
  })

  /** The modules on the table: those plugged into a port, those placed where their robot stands, and
   * those the AAS places that are on the line; each with its state from its module service. A robot
   * module (modpy's: Loading, Unloading) is drawn and listed once, as its robot (17 Dec 2026: no longer also with the modules). */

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
      if (kind(model) !== 'Module' || (!port && (!base || (line.value && !members.value.has(asset(model)) && !members.value.has(id))))) {
        return []
      }
      const pose = base ?? port!.pose
      const from = port?.robot ? `where ${port.robot} stands` : (port ? `port ${port.port ?? '?'}${port.side ? `, ${port.side}` : ''}` : 'its AAS')
      const name = short(label(model.shell))
      const now = state(id)
      const at: [number, number][] = frames.value.filter(frame => frame.aas === id && POINT_MEANINGS.includes(frame.meaning)).map(frame => [frame.x, frame.y])
      return [{ id, name, kind: moduleKind(name), pose, points: at, from, state: now, color: now === 'offline' ? 'error' : stateColor(now) }]
    })
    // The robots the AASs describe (a Robot component of a module on the line, at its RobotBase frame); without any,
    // the lab's own list, each standing for its module by name.
    const described: AasRobot[] = modules.flatMap(item => {
      const model = models.value.find(candidate => candidate.shell.id === item.id)
      const parts = new Set(children(model && entry(model)).map(node => node.globalAssetId))
      return models.value.filter(candidate => String(candidate.shell.assetInformation?.assetType ?? '').endsWith('/Resource/Component/Robot') && (parts.has(asset(candidate)) || parts.has(candidate.shell.id))).flatMap(robot => {
        const frame = frames.value.find(found => found.aas === robot.shell.id && found.meaning === 'RobotBase')
        return frame ? [{ name: short(label(robot.shell)), base: { x: frame.x, y: frame.y, yaw: frame.heading }, module: item }] : []
      })
    })
    const robots: (BoardRobot & Robot)[] = described.length > 0
      ? describedRobots(described, shape.value.geometry.width, shape.value.geometry.height)
      : LAB_ROBOTS.map(robot => {
        const item = robotModule(robot, modules)
        return item ? { ...robot, id: item.id, base: robotBase(robot, item.pose), module: item.name, state: item.state, color: item.color } : { ...robot, module: undefined }
      })
    const isRobot = new Set(robots.filter(robot => robot.module).map(robot => robot.id))
    const shown = new Set(modules.map(item => item.id))
    // A robot module is drawn once, as its robot, with the robot's base (KUKA1_base); its point as any module's.
    const drawn = frames.value.filter(frame => frame.meaning === 'TableBase'
      ? frame.source === 'root'
      : shown.has(frame.aas) && ((frame.meaning === 'ModuleBase' && !isRobot.has(frame.aas)) || POINT_MEANINGS.includes(frame.meaning)))
    const others = modules.filter(item => !isRobot.has(item.id))
    return { modules: others, listed: others, robots, frames: [...drawn, ...robots.map(robot => robotFrame(robot))] }
  })

  const points = computed(() => board.value.frames.filter(frame => POINT_MEANINGS.includes(frame.meaning)))
</script>
