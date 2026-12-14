<template>
  <svg
    :aria-label="ariaLabel"
    class="table-board"
    role="img"
    :viewBox="`${-margin} ${-margin} ${geometry.width + 2 * margin} ${geometry.height + 2 * margin}`"
  >
    <defs>
      <marker
        id="board-arrow"
        markerHeight="7"
        markerWidth="7"
        orient="auto-start-reverse"
        refX="8"
        refY="5"
        viewBox="0 0 10 10"
      ><path class="link-head" d="M0,0 L10,5 L0,10 z" /></marker>
    </defs>

    <!-- The table: its frame and flyways (y up in the table, down on the screen). -->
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
      class="flyway"
      :height="geometry.pitch - 4"
      rx="6"
      :width="geometry.pitch - 4"
      :x="cell.x - geometry.pitch / 2 + 2"
      :y="geometry.height - cell.y - geometry.pitch / 2 + 2"
    />

    <!-- The routing: lanes, turn spots, the idle area. -->
    <g v-if="routing" class="routing">
      <polyline v-for="lane in routing.lanes" :key="lane.name" class="lane" :points="lane.points.map(([x, y]) => `${x},${sy(y)}`).join(' ')" />

      <circle
        v-for="([x, y], i) in routing.turnSpots"
        :key="`t${i}`"
        class="turn-spot"
        :cx="x"
        :cy="sy(y)"
        r="14"
      />

      <rect
        v-for="([x, y], i) in routing.idleArea"
        :key="`i${i}`"
        class="idle"
        height="60"
        :width="60"
        :x="x - 30"
        :y="sy(y) - 30"
      />
    </g>

    <!-- The modules round the table. -->
    <g
      v-for="item in placedModules"
      :key="item.id"
      :aria-label="`${item.name}${item.state ? `, ${item.state}` : ''}`"
      class="module"
      :class="{ selected: selected === item.id }"
      role="button"
      tabindex="0"
      @click="$emit('select', { kind: 'module', id: item.id })"
      @keydown.enter="$emit('select', { kind: 'module', id: item.id })"
    >
      <rect
        class="module-body"
        :height="geometry.pitch * 0.86"
        rx="10"
        :style="{ stroke: item.color }"
        :width="geometry.pitch * 0.86"
        :x="item.cx - geometry.pitch * 0.43"
        :y="item.cy - geometry.pitch * 0.43"
      />

      <text class="module-name" :x="item.cx" :y="item.cy - 6">{{ item.name }}</text>

      <text
        v-if="item.state"
        class="module-state"
        :style="{ fill: item.color }"
        :x="item.cx"
        :y="item.cy + 22"
      >{{ item.state }}</text>
    </g>

    <!-- The coordinate frames (the AAS's Coordinates, placed on the table): x red, y green, seen from above. -->
    <g v-if="frames && frames.length > 0" class="frames">
      <g v-for="frame in placedFrames" :key="frame.id" :class="['frame', frame.meaning]">
        <title>{{ frame.title }}</title>

        <line
          class="axis-x"
          :x1="frame.cx"
          :x2="frame.xx"
          :y1="frame.cy"
          :y2="frame.xy"
        />

        <line
          class="axis-y"
          :x1="frame.cx"
          :x2="frame.yx"
          :y1="frame.cy"
          :y2="frame.yy"
        />

        <circle class="origin" :cx="frame.cx" :cy="frame.cy" r="5" />
        <text class="frame-name" :x="frame.cx + 10" :y="frame.cy + frame.dy">{{ frame.name }}</text>
      </g>
    </g>

    <!-- Links: a unit's quotes (dashed) and bookings (solid) from its shuttle to the stations. -->
    <line
      v-for="(link, i) in links ?? []"
      :key="`l${i}`"
      class="link"
      :class="link.kind"
      marker-end="url(#board-arrow)"
      :style="link.color ? { stroke: link.color } : undefined"
      :x1="link.from[0]"
      :x2="link.to[0]"
      :y1="sy(link.from[1])"
      :y2="sy(link.to[1])"
    />

    <!-- The shuttles, as Planar Motor's tool draws them: white, a black edge, a sticker with their number. -->
    <g
      v-for="shuttle in shuttles ?? []"
      :key="shuttle.id"
      :aria-label="`Shuttle ${shuttle.number}${shuttle.product ? ` carrying ${shuttle.product}` : ''}`"
      class="shuttle"
      :class="{ selected: selected === shuttle.id }"
      role="button"
      :style="{ transform: `translate(${shuttle.x}px, ${sy(shuttle.y)}px)` }"
      tabindex="0"
      @click="$emit('select', { kind: 'shuttle', id: shuttle.id })"
      @keydown.enter="$emit('select', { kind: 'shuttle', id: shuttle.id })"
    >
      <polyline v-if="shuttle.route && shuttle.route.length > 0" class="route" :points="routePoints(shuttle)" :style="{ stroke: tone(shuttle) }" />

      <g class="turn" :style="{ transform: `rotate(${-shuttle.rz}deg)` }">
        <rect
          class="shuttle-body"
          :height="xbot"
          rx="8"
          :width="xbot"
          :x="-xbot / 2"
          :y="-xbot / 2"
        />
        <!-- the side that faces a module when docked there -->
        <polygon class="heading" :points="`0,${-xbot * 0.45} ${xbot * 0.1},${-xbot * 0.28} ${-xbot * 0.1},${-xbot * 0.28}`" />
      </g>

      <circle :r="xbot * 0.22" :style="{ fill: tone(shuttle) }" />
      <text class="shuttle-number" y="1">{{ shuttle.number }}</text>
      <text v-if="shuttle.product" class="shuttle-product" :y="xbot / 2 + 22">{{ shuttle.product }}</text>
    </g>
  </svg>
</template>

<script setup lang="ts">
  import type { Pose } from '../../Configurator/model'
  import type { Routing } from '../../Configurator/routing'
  import type { Frame } from '../frames'
  import type { Geometry } from '../useLine'
  import { moduleCenter } from '../../Configurator/model'

  export interface BoardModule { id: string, name: string, pose: Pose, state?: string, color?: string }
  /** A shuttle in the table's coordinates: mm, and rz in degrees counter-clockwise (the PMC's). */
  export interface BoardShuttle { id: string, number: number, x: number, y: number, rz: number, product?: string, route?: [number, number][], color?: string }
  export interface BoardLink { from: [number, number], to: [number, number], kind: 'quote' | 'booking', color?: string }

  const props = defineProps<{
    geometry: Geometry
    modules: BoardModule[]
    shuttles?: BoardShuttle[]
    links?: BoardLink[]
    routing?: Routing
    frames?: Frame[]
    selected?: string
    ariaLabel?: string
  }>()

  defineEmits<{ select: [target: { kind: 'module' | 'shuttle', id: string }] }>()

  // The live window's series colours (planar-controller's demo_planned), by shuttle number.
  const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
  const STATE_COLORS: Record<string, string> = { success: '#00a35b', warning: '#e8a400', error: '#e5484d', info: '#257de0', grey: '#8a8a8a' }

  const margin = computed(() => props.geometry.pitch * 1.15)
  const xbot = computed(() => props.geometry.pitch / 2 - 6)
  const placedModules = computed(() => props.modules.map(item => {
    const center = moduleCenter(item.pose, props.geometry.pitch)
    return { ...item, cx: center.x, cy: sy(center.y), color: item.color ? STATE_COLORS[item.color] ?? item.color : undefined }
  }))

  // Where a frame's name goes (below or above its origin), so a module's base and points that share a place stay legible.
  const LABEL_OFFSET: Record<string, number> = { TableBase: 30, ModuleBase: 30, TransferPoint: -10, ProcessingPoint: -38 }

  /** Each frame's origin and the ends of its x and y axes on the screen (its axes projected on the table). */
  const placedFrames = computed(() => {
    const length = props.geometry.pitch * 0.25
    return (props.frames ?? []).map(frame => {
      const m = frame.world
      const [cx, cy] = [frame.x, sy(frame.y)]
      return {
        id: frame.id,
        meaning: frame.meaning,
        dy: LABEL_OFFSET[frame.meaning] ?? -10,
        name: frame.name,
        title: `${frame.owner} ${frame.name} (${frame.meaning}): ${frame.x}, ${frame.y}, ${frame.z} mm, ${frame.heading}°`,
        cx,
        cy,
        xx: cx + m[0]![0]! * length,
        xy: cy - m[1]![0]! * length,
        yx: cx + m[0]![1]! * length,
        yy: cy - m[1]![1]! * length,
      }
    })
  })

  function sy (y: number): number {
    return props.geometry.height - y
  }

  function tone (shuttle: BoardShuttle): string {
    return shuttle.color ?? SERIES[(shuttle.number - 1 + SERIES.length) % SERIES.length]!
  }

  /** The way ahead, relative to the shuttle's group (which is moved to the shuttle). */
  function routePoints (shuttle: BoardShuttle): string {
    return [[shuttle.x, shuttle.y], ...shuttle.route!].map(([x, y]) => `${x - shuttle.x},${sy(y) - sy(shuttle.y)}`).join(' ')
  }
</script>

<style scoped>
.table-board { width: 100%; height: auto; max-height: calc(100vh - 380px); min-height: 360px; display: block; user-select: none; }
.table-frame { fill: #2b2f36; stroke: #1b1e23; stroke-width: 6; rx: 12; }
.flyway { fill: #3a3f48; stroke: #4a505b; stroke-width: 2; }
.lane { fill: none; stroke: #008a17; stroke-width: 6; stroke-opacity: .55; stroke-linejoin: round; }
.turn-spot { fill: none; stroke: #f2a600; stroke-width: 4; }
.idle { fill: #f2a600; fill-opacity: .18; }
.module { cursor: pointer; }
.module-body { fill: rgb(var(--v-theme-surface)); stroke: rgba(var(--v-theme-on-surface), .45); stroke-width: 6; }
.module.selected .module-body { stroke-width: 10; }
.module-name { font-size: 26px; font-weight: 600; text-anchor: middle; fill: rgb(var(--v-theme-on-surface)); }
.module-state { font-size: 22px; text-anchor: middle; }
.frames { pointer-events: none; }
.frame line { stroke-width: 5; stroke-linecap: round; }
.axis-x { stroke: #e5484d; }
.axis-y { stroke: #00a35b; }
.origin { fill: rgb(var(--v-theme-on-surface)); stroke: rgb(var(--v-theme-surface)); stroke-width: 2; }
.frame-name { font-size: 22px; fill: rgb(var(--v-theme-on-surface)); paint-order: stroke; stroke: rgb(var(--v-theme-surface)); stroke-width: 4px; }
.link { stroke: rgb(var(--v-theme-primary)); stroke-width: 4; }
.link.quote { stroke-dasharray: 10 8; stroke-opacity: .7; }
.link-head { fill: rgb(var(--v-theme-primary)); }
.shuttle { cursor: pointer; transition: transform .25s linear; }
.turn { transition: transform .25s linear; }
.shuttle-body { fill: #fff; stroke: #000; stroke-width: 5; }
.shuttle.selected .shuttle-body { stroke: rgb(var(--v-theme-primary)); stroke-width: 9; }
.heading { fill: #000; }
.route { fill: none; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; stroke-opacity: .8; }
.shuttle-number { font-size: 26px; font-weight: 700; fill: #fff; text-anchor: middle; dominant-baseline: middle; }
.shuttle-product { font-size: 20px; text-anchor: middle; fill: #fff; paint-order: stroke; stroke: #000; stroke-width: 4px; }
</style>
