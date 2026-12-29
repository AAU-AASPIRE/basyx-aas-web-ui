<template>
  <v-row>
    <v-col class="catalog-column" cols="12" md="3">
      <v-text-field v-model="search" density="compact" label="Search module catalog" prepend-inner-icon="mdi-magnify" />

      <section v-for="group in groups" :key="group.id" class="mt-4">
        <h3 class="text-title-small text-medium-emphasis mb-2">{{ group.name }}</h3>

        <v-card
          v-for="module in group.models"
          :key="module.shell.id"
          border
          class="mb-2 px-3 py-2 catalog-module"
          :color="picked === module.shell.id ? 'primary' : undefined"
          :draggable="!readonly"
          flat
          rounded="lg"
          tabindex="0"
          :variant="picked === module.shell.id ? 'tonal' : undefined"
          @click="picked = module.shell.id"
          @dragstart="start($event, module)"
          @keydown.enter="picked = module.shell.id"
        >
          <div class="d-flex align-center ga-3">
            <LinePicture :name="label(module.shell)" :size="48" />

            <div class="flex-grow-1">
              <div class="text-title-small">{{ named(module) }}</div>
              <div class="text-body-small text-medium-emphasis">{{ (capabilities.get(module.shell.id) ?? []).some(cap => cap.availability === 'AfterReconfiguration') ? 'Planned capability' : 'Drag or select to place' }}</div>
            </div>

            <v-btn
              :aria-label="`AAS details of ${label(module.shell)}`"
              icon="mdi-information-outline"
              size="small"
              title="AAS details"
              variant="text"
              @click.stop="$emit('inspect', module)"
            />
          </div>
        </v-card>
      </section>
    </v-col>

    <v-col cols="12" md="9">
      <v-select
        v-if="tables.length > 1"
        v-model="tableId"
        item-title="name"
        item-value="id"
        :items="tables.map(item => ({ name: label(item.shell), id: item.shell.id }))"
        label="Planar table"
      />

      <v-btn-toggle
        v-if="geometry && table"
        v-model="view"
        class="mb-3"
        color="primary"
        density="compact"
        divided
        mandatory
        variant="outlined"
      >
        <v-btn prepend-icon="mdi-floor-plan" value="modules">Modules</v-btn>
        <v-btn prepend-icon="mdi-vector-polyline" value="routing">Shuttle routing</v-btn>
      </v-btn-toggle>

      <RoutingEditor
        v-if="view === 'routing' && frame"
        :frame="frame"
        :modules="placed.map(item => ({ name: label(item.model.shell), pose: item.pose }))"
        :readonly="readonly"
        :system="system"
        :xbots="shuttles"
        @change="$emit('change', $event)"
      />

      <p v-if="view === 'modules'" class="text-body-medium text-medium-emphasis mb-3">Drag a module onto a zone around the table, or select it and click an empty zone. Coordinates are in millimetres relative to the table base.</p>

      <div v-if="view === 'modules' && geometry && service" class="d-flex align-center ga-3 mb-3 flex-wrap">
        <v-btn
          :color="movingService ? 'primary' : undefined"
          :disabled="readonly"
          prepend-icon="mdi-account-wrench-outline"
          size="small"
          variant="tonal"
          @click="movingService = !movingService"
        >{{ movingService ? 'Click a slot on the table' : 'Move the service point' }}</v-btn>

        <span class="text-body-small">Service point: {{ service.x }}, {{ service.y }} mm. Shuttles enter the line and are emptied or taken out there.</span>
      </div>

      <div
        v-if="view === 'modules' && geometry && table"
        ref="board"
        aria-label="Production line layout"
        class="line-board"
        :style="{ aspectRatio: `${geometry.width + 2 * geometry.pitch} / ${geometry.height + 2 * geometry.pitch}`, maxWidth: `calc(max(360px, 100vh - 440px) * ${(geometry.width + 2 * geometry.pitch) / (geometry.height + 2 * geometry.pitch)})` }"
        @click="dropAt($event, picked)"
        @dragend="over = ''"
        @dragleave="leaveBoard"
        @dragover="hoverAt"
        @drop.prevent="dropAt($event, $event.dataTransfer?.getData(dragType) ?? '')"
      >
        <svg aria-label="Magnet table" class="table-surface" :viewBox="`${-geometry.pitch} ${-geometry.pitch} ${geometry.width + 2 * geometry.pitch} ${geometry.height + 2 * geometry.pitch}`">
          <rect
            class="table-frame"
            :height="geometry.height"
            :width="geometry.width"
            x="0"
            y="0"
          />

          <rect
            v-for="cell in geometry.cells"
            :key="`${cell.x}:${cell.y}`"
            class="magnet-cell"
            :height="geometry.pitch"
            stroke-width="1"
            :width="geometry.pitch"
            :x="cell.x - geometry.pitch / 2"
            :y="geometry.height - cell.y - geometry.pitch / 2"
          />

          <g v-if="service" class="service-point">
            <rect
              :height="geometry.pitch / 2 - 12"
              :width="geometry.pitch / 2 - 12"
              :x="service.x - geometry.pitch / 4 + 6"
              :y="geometry.height - service.y - geometry.pitch / 4 + 6"
            />

            <text :x="service.x" :y="geometry.height - service.y">Service</text>
          </g>
        </svg>

        <button
          v-for="zone in zones"
          :key="zone.id"
          :aria-disabled="readonly || !picked"
          :aria-label="`Place selected module in ${zone.name}`"
          class="drop-zone"
          :class="{ 'zone-active': over === zone.id, 'zone-blocked': over === zone.id && (blocked(zone.pose, picked) || misplaced(zone, picked)) }"
          :style="box(zone.pose)"
          @click.stop="movingService ? (message = 'Click a slot on the table.') : placeIn(zone, picked)"
        >
          <span>{{ mark(zone.name) }}</span><v-icon v-if="picked && !blocked(zone.pose, picked) && !misplaced(zone, picked)" icon="mdi-plus" size="small" />
        </button>

        <button
          v-for="item in placed"
          :key="item.model.shell.id"
          :aria-label="`Move ${label(item.model.shell)}`"
          class="placed-module"
          :class="{ selected: picked === item.model.shell.id }"
          :disabled="readonly"
          :draggable="!readonly"
          :style="box(item.pose)"
          :title="`${label(item.model.shell)}: ${item.pose.x}, ${item.pose.y} mm, ${item.pose.yaw}°`"
          @click.stop="picked = item.model.shell.id"
          @dragstart="start($event, item.model)"
        >
          <LinePicture :name="label(item.model.shell)" :size="40" />
          <span>{{ named(item.model) }}</span>
        </button>
      </div>

      <v-alert v-else-if="!geometry || !table" type="info" variant="tonal">This line needs a planar table with TableBase and regular Flyway coordinates to open the layout.</v-alert>

      <v-alert
        v-if="message"
        class="mt-3"
        density="compact"
        role="status"
        type="info"
        variant="tonal"
      >{{ message }}</v-alert>

      <v-card
        v-if="active"
        border
        class="mt-3"
        flat
        rounded="lg"
        :subtitle="poseText(active)"
        :title="label(active.shell)"
      >
        <v-card-actions><v-btn :disabled="readonly" @click="remove(active)">Remove from line</v-btn><v-btn @click="$emit('inspect', active)">Inspect resource AAS</v-btn></v-card-actions>
      </v-card>

      <v-expansion-panels v-if="view === 'modules' && geometry" class="mt-4">
        <v-expansion-panel :title="`Available module positions (${zones.length})`">
          <v-expansion-panel-text>
            <p class="text-body-small mb-3">ModuleBase relative to TableBase; X/Y in mm and yaw in degrees. Z, roll and pitch retain their AAS values.</p>

            <v-table density="compact"><thead><tr><th>Position</th><th>X</th><th>Y</th><th>Yaw</th><th>Occupancy</th><th>Placement</th></tr></thead>

              <tbody><tr v-for="zone in zones" :key="zone.id">
                <td>{{ zone.name }}</td><td>{{ zone.pose.x }}</td><td>{{ zone.pose.y }}</td><td>{{ zone.pose.yaw }}</td>
                <td>{{ occupants(zone.pose) || 'Available' }}</td>

                <td><v-btn
                  :aria-label="`Place module at ${zone.name}`"
                  :disabled="readonly || !picked || blocked(zone.pose, picked)"
                  size="small"
                  variant="text"
                  @click="applyPlacement(zone.pose, picked)"
                >Place here</v-btn></td>
              </tr></tbody>
            </v-table>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <v-expansion-panels class="mt-4"><v-expansion-panel :title="`Composition (${members.length} assets)`"><v-expansion-panel-text>
        <v-list-item v-for="member in members" :key="member.idShort" :subtitle="member.globalAssetId" :title="label(member)">
          <template #append><v-chip size="small">{{ models.some(model => isAsset(member, model)) ? 'Resolved' : 'Unresolved · preserved' }}</v-chip></template>
        </v-list-item>
      </v-expansion-panel-text></v-expansion-panel></v-expansion-panels>

      <p class="text-body-small mt-3">Module squares are schematic footprints. Saving changes the line composition and the placed modules’ AAS coordinates; it does not command the equipment.</p>
    </v-col>
  </v-row>
</template>

<script setup lang="ts">
  import type { Model, Pose } from './model'
  import { words } from '@/utils/StringUtils'
  import { addMember, atNoPlace, children, coordinate, cornerBase, cornerModule, entry, install, inStorage, isAsset, kind, label, moduleBase, moduleCenter, moveServicePoint, offers, place, pose, processingPoints, registeredPort, servicePoint, shuttleMount, tableFrame, tableGeometry, uninstall } from './model'
  import { hasSlot, slotCenter } from './routing'
  import RoutingEditor from './RoutingEditor.vue'
  const models = defineModel<Model[]>({ required: true })
  const props = defineProps<{ system: Model, readonly: boolean }>()
  const emit = defineEmits<{ inspect: [model: Model], change: [ids: string[]] }>()
  const dragType = 'application/x-basyx-configurator-module'
  const search = ref('')
  const picked = ref('')
  const tableId = ref('')
  const message = ref('')
  const over = ref('')
  const board = ref<HTMLElement>()
  const members = computed(() => children(entry(props.system)).filter(node => node.modelType === 'Entity'))
  const tables = computed(() => models.value.filter(model => coordinate(model, 'TableBase') && members.value.some(member => isAsset(member, model))))
  const table = computed(() => tables.value.find(model => model.shell.id === tableId.value) ?? tables.value[0])
  const geometry = computed(() => table.value ? tableGeometry(table.value) : undefined)
  const frame = computed(() => table.value ? tableFrame(table.value) : undefined)
  // The table's shuttles: its self-managed parts (its flyways are co-managed).
  const shuttles = computed(() => table.value ? children(entry(table.value)).filter(node => node.entityType === 'SelfManagedEntity').length : 0)
  const view = ref<'modules' | 'routing'>('modules')
  const modules = computed(() => models.value.filter(model => kind(model) === 'Module' && coordinate(model, 'ModuleBase')))
  const capabilities = computed(() => new Map(modules.value.map(model => [model.shell.id, offers(model)])))
  const active = computed(() => modules.value.find(model => model.shell.id === picked.value))
  const groups = computed(() => {
    const grouped = new Map<string, { id: string, name: string, models: Model[] }>()
    for (const model of modules.value) {
      const available = capabilities.value.get(model.shell.id) ?? []
      if (!`${label(model.shell)} ${available.map(cap => cap.name).join(' ')}`.toLowerCase().includes(search.value.toLowerCase())) continue
      for (const cap of available.length > 0 ? available : [{ semanticIds: [kind(model)], name: 'Other modules' }]) {
        const id = cap.semanticIds.toSorted().join('|') || cap.name
        if (!grouped.has(id)) grouped.set(id, { id, name: cap.name, models: [] })
        grouped.get(id)!.models.push(model)
      }
    }
    return [...grouped.values()]
  })
  const placed = computed(() => table.value
    ? modules.value.flatMap(model => {
      const position = pose(model, table.value!)
      return position && !inStorage(model) && members.value.some(member => isAsset(member, model)) ? [{ model, pose: position }] : []
    })
    : [])
  // Where the shuttles hold the unit: the points in the AASs are the unit's, the board's slots the shuttle's centre.
  const mount = computed(() => table.value ? shuttleMount(table.value, models.value) : undefined)
  const service = computed(() => table.value && servicePoint(props.system, table.value, mount.value))
  const movingService = ref(false)
  /** Whether a shuttle standing at (x, y) would be in the way of one at the module's process. */
  function inTheWay (module: Model, base: Pose, x: number, y: number) {
    const slot = frame.value?.slot ?? 0
    return processingPoints(module, base, mount.value).some(p => Math.abs(p.x - x) < slot - 0.01 && Math.abs(p.y - y) < slot - 0.01)
  }
  /** The service point moved to the slot at (x, y), unless a shuttle standing there would be in the way of a module. */
  function applyService (x: number, y: number) {
    const f = frame.value
    if (props.readonly || !f) return
    const slot: [number, number] = [Math.floor(x / f.slot), Math.floor(y / f.slot)]
    if (!hasSlot(f, slot)) {
      message.value = 'Click a slot on a flyway.'
      return
    }
    const [sx, sy] = slotCenter(f, slot)
    const module = placed.value.find(item => inTheWay(item.model, item.pose, sx, sy))
    if (module) {
      message.value = `A shuttle there would block ${label(module.model.shell)}.`
      return
    }
    moveServicePoint(props.system, sx, sy, mount.value)
    movingService.value = false
    emit('change', [props.system.shell.id])
    message.value = `The service point is at ${sx}, ${sy} mm. Save to publish the AAS change.`
  }
  function start (event: DragEvent, model: Model) {
    picked.value = model.shell.id
    event.dataTransfer?.setData(dragType, model.shell.id)
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  }
  function box (position: Pose) {
    const g = geometry.value!
    const center = moduleCenter(position, g.pitch)
    return { left: `${(center.x + g.pitch / 2) / (g.width + 2 * g.pitch) * 100}%`, top: `${(g.height - center.y + g.pitch / 2) / (g.height + 2 * g.pitch) * 100}%`, width: `${g.pitch / (g.width + 2 * g.pitch) * 100}%`, height: `${g.pitch / (g.height + 2 * g.pitch) * 100}%` }
  }
  /** A module by its name alone: on a page of modules "Module" says nothing. */
  const named = (model: Model): string => words(label(model.shell)).replace(/(?<=.) module$/i, '')
  /** A place as the table's print has it: "West 4" is W4, "North east" NE. */
  const mark = (name: string): string => name.split(' ').map(part => /\d/.test(part) ? part : part[0]!.toUpperCase()).join('')
  const zones = computed(() => {
    const g = geometry.value
    if (!g) return []
    const result: { id: string, name: string, pose: Pose, corner?: boolean }[] = []
    // A zone's pose is the base of a module there (its back right corner, X towards the table), from where its front meets the edge.
    const at = (front: Pose) => moduleBase(front, g.pitch)
    for (let x = g.pitch / 2, i = 1; x < g.width; x += g.pitch, i++) {
      result.push({ id: `north-${i}`, name: `North ${i}`, pose: at({ x, y: g.height, yaw: 180 }) }, { id: `south-${i}`, name: `South ${i}`, pose: at({ x, y: 0, yaw: 0 }) })
    }
    for (let y = g.pitch / 2, i = 1; y < g.height; y += g.pitch, i++) {
      result.push({ id: `west-${i}`, name: `West ${i}`, pose: at({ x: 0, y, yaw: -90 }) }, { id: `east-${i}`, name: `East ${i}`, pose: at({ x: g.width, y, yaw: 90 }) })
    }
    // In a corner a module stands the way its point is on the table (a robot's module).
    for (const [id, name] of [['southwest', 'South west'], ['southeast', 'South east'], ['northwest', 'North west'], ['northeast', 'North east']] as const) {
      result.push({ id, name, corner: true, pose: cornerBase(active.value, id, g.width, g.height, g.pitch) })
    }
    return result
  })
  /** Where on the table's frame the pointer is, in mm. */
  function pointAt (event: MouseEvent | DragEvent) {
    if (!geometry.value || !board.value) return
    const g = geometry.value, rect = board.value.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width * (g.width + 2 * g.pitch) - g.pitch
    const y = g.height + g.pitch - (event.clientY - rect.top) / rect.height * (g.height + 2 * g.pitch)
    return { x, y }
  }
  function zoneAt (event: MouseEvent | DragEvent) {
    const at = pointAt(event)
    if (!geometry.value || !at) return
    const g = geometry.value, { x, y } = at
    return zones.value.find(zone => {
      const center = moduleCenter(zone.pose, g.pitch)
      return Math.abs(center.x - x) <= g.pitch / 2 && Math.abs(center.y - y) <= g.pitch / 2
    })
  }
  function hoverAt (event: DragEvent) {
    if (props.readonly || !event.dataTransfer?.types.includes(dragType)) return
    event.preventDefault()
    const zone = zoneAt(event)
    over.value = zone?.id ?? ''
    event.dataTransfer.dropEffect = zone && !blocked(zone.pose, picked.value) && !misplaced(zone, picked.value) ? 'move' : 'none'
  }
  function leaveBoard (event: DragEvent) {
    if (!board.value?.contains(event.relatedTarget as Node | null)) over.value = ''
  }
  function occupants (position: Pose) {
    const pitch = geometry.value?.pitch ?? 0
    const center = moduleCenter(position, pitch)
    return placed.value.filter(item => {
      const other = moduleCenter(item.pose, pitch)
      return Math.abs(other.x - center.x) < pitch - 0.01 && Math.abs(other.y - center.y) < pitch - 0.01
    }).map(item => label(item.model.shell)).join(', ')
  }
  /** Why a module cannot stand in a zone: a corner is for one that reaches the table sideways, an edge for the others. */
  function misplaced (zone: { corner?: boolean }, id: string): string {
    const module = modules.value.find(item => item.shell.id === id)
    if (!module || !geometry.value || cornerModule(module, geometry.value.pitch) === Boolean(zone.corner)) return ''
    return zone.corner ? `${label(module.shell)} stands along an edge of the table, not in a corner.` : `${label(module.shell)} reaches the table from a corner: choose a corner zone.`
  }
  function blocked (position: Pose, id: string) {
    const pitch = geometry.value?.pitch ?? 0
    const center = moduleCenter(position, pitch)
    return placed.value.some(item => {
      const other = moduleCenter(item.pose, pitch)
      return item.model.shell.id !== id && Math.abs(other.x - center.x) < pitch - 0.01 && Math.abs(other.y - center.y) < pitch - 0.01
    })
  }
  function dropAt (event: MouseEvent | DragEvent, id: string) {
    const at = movingService.value && event.type === 'click' ? pointAt(event) : undefined
    if (at) {
      applyService(at.x, at.y)
      return
    }
    const zone = zoneAt(event)
    over.value = ''
    if (zone) placeIn(zone, id)
    else message.value = 'Choose an empty perimeter zone.'
  }
  function placeIn (zone: { pose: Pose, corner?: boolean }, id: string) {
    const why = misplaced(zone, id)
    if (why) message.value = why
    else applyPlacement(zone.pose, id)
  }
  function applyPlacement (next: Pose, id: string) {
    if (props.readonly || !table.value) return
    const module = modules.value.find(item => item.shell.id === id)
    if (!module) return
    if (blocked(next, id)) {
      message.value = 'That zone overlaps another module.'
      return
    }
    if (service.value && inTheWay(module, next, service.value.x, service.value.y)) {
      message.value = `A shuttle at the service point would block ${label(module.shell)} there. Move the service point first.`
      return
    }
    try {
      place(module, table.value, next)
      install(module, props.system, next)
      addMember(props.system, module)
      picked.value = id
      emit('change', [module.shell.id, props.system.shell.id])
      const port = registeredPort(module)
      message.value = `Placed ${label(module.shell)} at ${next.x}, ${next.y} mm. Save to publish the AAS changes.`
        + (port ? ` It is plugged in at ${port}: its registration puts it back there. To move it, plug it into another port.` : '')
        + (atNoPlace(module) ? ' The line has no place of its own there: no order can be given a line configuration while it stands there.' : '')
    } catch (error) {
      message.value = String(error)
    }
  }
  function remove (module: Model) {
    const root = entry(props.system)
    if (root) root.statements = children(root).filter(node => !isAsset(node, module))
    uninstall(module)
    emit('change', [module.shell.id, props.system.shell.id])
    message.value = 'Removed from this line. The resource AAS is retained.'
  }
  function poseText (model: Model) {
    const position = table.value && pose(model, table.value)
    return position ? `${position.x}, ${position.y} mm · ${position.yaw}°` : 'Unplaced or relative to a different coordinate frame'
  }
</script>

<style scoped>
.catalog-column { max-height: max(450px, calc(100vh - 340px)); overflow-y: auto; }
.catalog-module { cursor: grab; user-select: none; }
.line-board { position: relative; width: 100%; background: rgb(var(--v-theme-surface)); border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 12px; overflow: hidden; }
.table-surface { position: absolute; width: 100%; height: 100%; pointer-events: none; }
.magnet-cell { fill: #3a3f47; stroke: #59606a; }
.service-point rect { fill: rgba(255, 179, 0, .2); stroke: #ffb300; stroke-width: 3; }
.service-point text { fill: #ffb300; font-size: 22px; text-anchor: middle; dominant-baseline: middle; }
.table-frame { fill: rgba(var(--v-theme-on-surface), .04); stroke: rgba(var(--v-theme-on-surface), .25); stroke-dasharray: 8 6; }
.drop-zone, .placed-module { position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border: 4px solid transparent; border-radius: 12px; background-clip: padding-box !important; padding: 2px; overflow: hidden; font-size: clamp(10px, .85vw, 13px); }
.drop-zone { background: rgba(var(--v-theme-on-surface), .05); color: rgba(var(--v-theme-on-surface), .6); }
.drop-zone.zone-active { z-index: 2; background: rgba(var(--v-theme-primary), .25); color: rgb(var(--v-theme-on-surface)); outline: 3px solid rgb(var(--v-theme-primary)); outline-offset: -3px; }
.drop-zone.zone-blocked { outline-color: rgb(var(--v-theme-error)); background: rgba(var(--v-theme-error), .2); }
.placed-module { background: rgba(var(--v-theme-on-surface), .12); font-weight: 500; color: rgb(var(--v-theme-on-surface)); cursor: grab; user-select: none; }
.placed-module.selected { background: rgba(var(--v-theme-primary), .25); }
.placed-module span { max-width: 100%; text-align: center; line-height: 1.2; }
.placed-module:focus-visible, .drop-zone:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); z-index: 1; }
</style>
