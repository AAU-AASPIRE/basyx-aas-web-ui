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

      <!-- Light from the top left of the screen: a shadow down and to the right, lids lighter at the top left. -->
      <filter
        id="board-shadow"
        height="150%"
        width="150%"
        x="-25%"
        y="-25%"
      ><feDropShadow
        dx="6"
        dy="9"
        flood-color="#000"
        flood-opacity=".35"
        stdDeviation="7"
      /></filter>

      <linearGradient
        id="board-lid"
        x1="0"
        x2="1"
        y1="0"
        y2="1"
      >
        <stop offset="0" stop-color="#ffffff" />
        <stop offset="1" stop-color="#d6dbe1" />
      </linearGradient>

      <linearGradient
        id="board-lid-inner"
        x1="0"
        x2="1"
        y1="0"
        y2="1"
      >
        <stop offset="0" stop-color="#f3f5f7" />
        <stop offset="1" stop-color="#e2e6eb" />
      </linearGradient>

      <radialGradient id="board-steel" cx=".38" cy=".35" r=".7">
        <stop offset="0" stop-color="#f7f9fb" />
        <stop offset=".7" stop-color="#c3c9d1" />
        <stop offset="1" stop-color="#8f97a2" />
      </radialGradient>

      <radialGradient id="board-white" cx=".38" cy=".32" r=".75">
        <stop offset="0" stop-color="#ffffff" />
        <stop offset=".75" stop-color="#e6e9ed" />
        <stop offset="1" stop-color="#bfc5cc" />
      </radialGradient>

      <linearGradient
        id="board-link"
        x1="0"
        x2="0"
        y1="0"
        y2="1"
      >
        <stop offset="0" stop-color="#ffffff" />
        <stop offset=".55" stop-color="#eef0f3" />
        <stop offset="1" stop-color="#c4cad1" />
      </linearGradient>

      <radialGradient id="board-glass" cx=".35" cy=".35" r=".7">
        <stop offset="0" stop-color="#9fd0ff" />
        <stop offset="1" stop-color="#0d2238" />
      </radialGradient>
    </defs>

    <!-- The table underneath, the modules fixed to its edge: a slot for a module at every flyway all
         around, and a plate for a robot at every corner. -->
    <rect
      class="carrier"
      :height="geometry.height + 2 * band"
      :rx="geometry.pitch * 0.08"
      :width="geometry.width + 2 * band"
      :x="-band"
      :y="-band"
    />

    <g class="slots">
      <g v-for="slot in slots" :key="slot.id">
        <rect
          class="slot"
          :height="body"
          rx="12"
          :width="body"
          :x="slot.x - body / 2"
          :y="slot.y - body / 2"
        />

        <text class="slot-name" :x="slot.lx" :y="slot.ly">{{ slot.id }}</text>
      </g>

      <g v-for="plate in plates" :key="plate.corner" :transform="`translate(${plate.x}, ${plate.y})`">
        <rect
          class="plate"
          :height="band * 0.8"
          rx="10"
          :width="band * 0.8"
          :x="-band * 0.4"
          :y="-band * 0.4"
        />

        <circle
          v-for="([bx, by], i) in [[-1, -1], [1, -1], [1, 1], [-1, 1]]"
          :key="i"
          class="bolt"
          :cx="bx * band * 0.32"
          :cy="by * band * 0.32"
          r="6"
        />
      </g>
    </g>

    <!-- The planar table: its frame and flyways (y up in the table, down on the screen). -->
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

    <!-- The modules round the table, seen from above: the enclosure in the screen's light, its linear axis and
         equipment in its own frame (its base on the table's edge, y into the table). -->
    <g
      v-for="item in placedModules"
      :key="item.id"
      :aria-label="`${item.name}${item.state ? `, ${item.state}` : ''}`"
      class="module"
      :class="[{ selected: selected === item.id, offline: item.state === 'offline' }, item.kind]"
      role="button"
      tabindex="0"
      @click="$emit('select', { kind: 'module', id: item.id })"
      @keydown.enter="$emit('select', { kind: 'module', id: item.id })"
    >
      <g filter="url(#board-shadow)">
        <rect
          class="module-body"
          :height="body"
          rx="14"
          :width="body"
          :x="item.cx - body / 2"
          :y="item.cy - body / 2"
        />
      </g>

      <rect
        class="module-lid"
        :height="body - 20"
        rx="9"
        :width="body - 20"
        :x="item.cx - body / 2 + 10"
        :y="item.cy - body / 2 + 10"
      />

      <g :transform="item.transform">
        <!-- the kind's colour along the outer edge -->
        <rect
          class="accent"
          :height="p * 0.06"
          rx="4"
          :width="body - 28"
          :x="-(body - 28) / 2"
          :y="-p * 0.9"
        />

        <!-- the linear axis from the back towards the table, its carriage near the edge -->
        <rect
          class="rail"
          :height="p * 0.7"
          rx="5"
          :width="p * 0.1"
          :x="-p * 0.05"
          :y="-p * 0.82"
        />

        <line
          class="rail-groove"
          x1="0"
          x2="0"
          :y1="-p * 0.8"
          :y2="-p * 0.14"
        />

        <rect
          class="carriage"
          :height="p * 0.12"
          rx="5"
          :width="p * 0.17"
          :x="-p * 0.085"
          :y="-p * 0.27"
        />

        <!-- what the module does, beside the axis -->
        <g :transform="`translate(${-p * 0.22}, ${-p * 0.55})`">
          <template v-if="item.kind === 'filling'">
            <rect
              class="box"
              :height="p * 0.1"
              rx="4"
              :width="p * 0.14"
              :x="-p * 0.07"
              :y="p * 0.14"
            />

            <circle class="steel" :r="p * 0.12" />
            <circle class="liquid" :r="p * 0.085" />
          </template>

          <template v-else-if="item.kind === 'stoppering'">
            <circle class="steel" :r="p * 0.14" />
            <circle class="ring" :r="p * 0.1" />
            <circle class="ring" :r="p * 0.055" />

            <circle
              v-for="i in 6"
              :key="i"
              class="part"
              :cx="Math.cos(i * 1.05) * p * 0.1"
              :cy="Math.sin(i * 1.05) * p * 0.1"
              :r="p * 0.022"
            />
          </template>

          <template v-else-if="item.kind === 'capping'">
            <rect
              class="steel-box"
              :height="p * 0.26"
              rx="8"
              :width="p * 0.24"
              :x="-p * 0.12"
              :y="-p * 0.13"
            />

            <circle
              v-for="([u, v], i) in [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]"
              :key="i"
              class="part"
              :cx="u * p * 0.06"
              :cy="v * p * 0.065"
              :r="p * 0.035"
            />
          </template>

          <template v-else-if="item.kind === 'inspection'">
            <rect
              class="camera"
              :height="p * 0.16"
              rx="6"
              :width="p * 0.2"
              :x="-p * 0.1"
              :y="-p * 0.08"
            />

            <circle class="lens" :r="p * 0.05" />
          </template>

          <circle v-else class="steel" :r="p * 0.1" />
        </g>
      </g>

      <!-- the state as a lamp in the lid's corner -->
      <circle
        class="lamp"
        :cx="item.cx + body / 2 - 22"
        :cy="item.cy - body / 2 + 22"
        r="9"
        :style="{ fill: item.color ?? '#8a8a8a' }"
      />

      <text class="module-name" :x="item.cx" :y="item.cy + 4">{{ item.name }}</text>

      <text
        v-if="item.state"
        class="module-state"
        :style="{ fill: item.color }"
        :x="item.cx"
        :y="item.cy + 30"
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

    <!-- The end effectors over the table (above the shuttles): each module's boom from its edge to the tool. -->
    <g v-if="tools && tools.length > 0" class="tools">
      <g v-for="tool in tools" :key="tool.id" :class="['tool', tool.kind]">
        <title>{{ tool.title }}</title>

        <line
          class="boom"
          :x1="tool.from[0]"
          :x2="tool.x"
          :y1="sy(tool.from[1])"
          :y2="sy(tool.y)"
        />

        <g :transform="`translate(${tool.x}, ${sy(tool.y)})`">
          <template v-if="tool.kind === 'filling'">
            <circle class="head" r="18" />
            <circle class="tip" r="6" />
          </template>

          <template v-else-if="tool.kind === 'stoppering'">
            <rect
              class="head"
              height="34"
              rx="4"
              width="34"
              x="-17"
              y="-17"
            />

            <rect
              class="tip"
              height="14"
              width="14"
              x="-7"
              y="-7"
            />
          </template>

          <template v-else-if="tool.kind === 'capping'">
            <polygon class="head" points="20,0 14,14 0,20 -14,14 -20,0 -14,-14 0,-20 14,-14" />
            <circle class="tip" r="9" />
          </template>

          <circle v-else class="head" r="14" />
        </g>
      </g>
    </g>

    <!-- The robots on their corner plates, from above: white KR4s, the arm towards the nearest flyway. -->
    <g
      v-for="robot in placedRobots"
      :key="robot.id"
      :aria-label="`${robot.name}, ${robot.role}`"
      class="robot"
      :class="{ selected: selected === robot.id }"
      role="button"
      tabindex="0"
      @click="$emit('select', { kind: 'robot', id: robot.id })"
      @keydown.enter="$emit('select', { kind: 'robot', id: robot.id })"
    >
      <title>{{ robot.name }} · {{ robot.role }}{{ robot.state ? ` · ${robot.state}` : '' }}</title>

      <g filter="url(#board-shadow)" :transform="`translate(${robot.x}, ${robot.y})`">
        <!-- the base and the turning column (axis 1) -->
        <circle class="robot-base" :r="p * 0.3" />
        <circle class="robot-ring" :r="p * 0.22" />

        <g :transform="`rotate(${robot.angle})`">
          <!-- the upper arm (axes 2 and 3) -->
          <rect
            class="robot-link"
            :height="p * 0.24"
            :rx="p * 0.12"
            :width="p * 0.86"
            :x="-p * 0.12"
            :y="-p * 0.12"
          />

          <circle class="robot-motor" :cy="p * 0.15" :r="p * 0.085" />
          <circle class="robot-cap" :r="p * 0.13" />

          <!-- the forearm (axis 4) to the wrist (axis 5) -->
          <rect
            class="robot-link"
            :height="p * 0.17"
            :rx="p * 0.085"
            :width="p * 0.66"
            :x="p * 0.66"
            :y="-p * 0.085"
          />

          <circle class="robot-joint" :cx="p * 0.7" :r="p * 0.13" />
          <circle class="robot-cap" :cx="p * 0.7" :r="p * 0.065" />
          <circle class="robot-joint" :cx="p * 1.3" :r="p * 0.085" />

          <!-- the flange (axis 6) and the gripper's fingers -->
          <rect
            class="robot-flange"
            :height="p * 0.14"
            rx="3"
            :width="p * 0.07"
            :x="p * 1.37"
            :y="-p * 0.07"
          />

          <rect
            v-for="side in [-1, 1]"
            :key="side"
            class="robot-finger"
            :height="p * 0.03"
            rx="2"
            :width="p * 0.1"
            :x="p * 1.44"
            :y="side * p * 0.045 - p * 0.015"
          />
        </g>
      </g>

      <circle
        v-if="robot.color"
        class="lamp"
        :cx="robot.x + p * 0.21"
        :cy="robot.y - p * 0.21"
        r="9"
        :style="{ fill: robot.color }"
      />

      <text class="robot-name" :x="robot.x" :y="robot.ly">{{ robot.name }} · {{ robot.role }}</text>
    </g>
  </svg>
</template>

<script setup lang="ts">
  import type { Pose } from '../../Configurator/model'
  import type { Routing } from '../../Configurator/routing'
  import type { Frame } from '../frames'
  import type { Corner } from '../robots'
  import type { Geometry } from '../useLine'
  import { moduleCenter, moduleFront } from '../../Configurator/model'
  import { frameLabel } from '../frames'

  /** ``kind``: filling, stoppering, capping or inspection (what is drawn in it), see moduleKind. */
  export interface BoardModule { id: string, name: string, pose: Pose, kind?: string, state?: string, color?: string }
  /** A robot on the plate at a corner of the table underneath. */
  export interface BoardRobot { id: string, name: string, role: string, corner: Corner, state?: string, color?: string }
  /** A module's end effector over the table: where it is, and the point on the table's edge its boom comes from. */
  export interface BoardTool { id: string, kind?: string, x: number, y: number, from: [number, number], title: string }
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
    tools?: BoardTool[]
    robots?: BoardRobot[]
    selected?: string
    ariaLabel?: string
  }>()

  defineEmits<{ select: [target: { kind: 'module' | 'shuttle' | 'robot', id: string }] }>()

  // The live window's series colours (planar-controller's demo_planned), by shuttle number.
  const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
  const STATE_COLORS: Record<string, string> = { success: '#00a35b', warning: '#e8a400', error: '#e5484d', info: '#257de0', grey: '#8a8a8a' }

  const p = computed(() => props.geometry.pitch)
  /** How far the table underneath reaches past the planar table: a module's depth and a little. */
  const band = computed(() => p.value * 1.05)
  /** A module's enclosure (and a slot's), square. */
  const body = computed(() => p.value * 0.86)
  const margin = computed(() => band.value + p.value * 0.22)
  const xbot = computed(() => props.geometry.pitch / 2 - 6)

  /** A slot for a module at every flyway on every side (W1 the west side's first from the bottom, S1 the
   * south side's first from the left), on the screen; its name outside, at the table's edge. */
  const slots = computed(() => {
    const { columns, rows, width, height } = props.geometry
    const half = p.value / 2
    const name = band.value + p.value * 0.1
    const result: { id: string, x: number, y: number, lx: number, ly: number }[] = []
    for (let k = 0; k < columns; k++) {
      const x = (k + 0.5) * p.value
      result.push({ id: `S${k + 1}`, x, y: height + half, lx: x, ly: height + name + 8 }, { id: `N${k + 1}`, x, y: -half, lx: x, ly: -name + 8 })
    }
    for (let k = 0; k < rows; k++) {
      const y = sy((k + 0.5) * p.value)
      result.push({ id: `W${k + 1}`, x: -half, y, lx: -name, ly: y + 8 }, { id: `E${k + 1}`, x: width + half, y, lx: width + name, ly: y + 8 })
    }
    return result
  })

  /** A corner's middle on the table underneath, on the screen, and the table's flyway nearest it. */
  function corner (where: Corner): { x: number, y: number, tx: number, ty: number, below: boolean } {
    const { width, height } = props.geometry
    const out = band.value / 2
    const west = where.endsWith('west')
    const south = where.startsWith('south')
    return {
      x: west ? -out : width + out,
      y: south ? height + out : -out,
      tx: west ? p.value / 2 : width - p.value / 2,
      ty: south ? height - p.value / 2 : p.value / 2,
      below: south,
    }
  }

  const plates = computed(() => (['southwest', 'southeast', 'northwest', 'northeast'] as Corner[]).map(where => ({ corner: where, ...corner(where) })))

  const placedRobots = computed(() => (props.robots ?? []).map(robot => {
    const at = corner(robot.corner)
    return {
      ...robot,
      x: at.x,
      y: at.y,
      angle: Math.atan2(at.ty - at.y, at.tx - at.x) * 180 / Math.PI,
      ly: at.below ? at.y + band.value / 2 + p.value * 0.15 : at.y - band.value / 2 - p.value * 0.08,
      color: robot.color ? STATE_COLORS[robot.color] ?? robot.color : undefined,
    }
  }))
  const placedModules = computed(() => props.modules.map(item => {
    const center = moduleCenter(item.pose, props.geometry.pitch)
    // drawn from the middle of its front on the table's edge (its base is its outer right corner),
    // turned by its yaw, y up (the screen's is down)
    const front = moduleFront(item.pose, props.geometry.pitch)
    const transform = `translate(${front.x}, ${sy(front.y)}) rotate(${-front.yaw}) scale(1, -1)`
    return { ...item, transform, cx: center.x, cy: sy(center.y), color: item.color ? STATE_COLORS[item.color] ?? item.color : undefined }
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
        name: frameLabel(frame),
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
/* the table underneath: aluminium, a recess per module slot, a plate per robot */
.carrier { fill: #b9bfc7; stroke: #8b929c; stroke-width: 6; }
.slot { fill: #a9b0b9; stroke: #8b929c; stroke-width: 3; stroke-dasharray: 14 8; }
.slot-name { font-size: 20px; font-weight: 600; text-anchor: middle; fill: rgba(var(--v-theme-on-surface), .45); }
.plate { fill: #9ea5ae; stroke: #7d848e; stroke-width: 3; }
.bolt { fill: #6f7680; }
/* the modules */
.module { cursor: pointer; }
.module-body { fill: url(#board-lid); stroke: #9aa2ac; stroke-width: 3; }
.module.selected .module-body { stroke: rgb(var(--v-theme-primary)); stroke-width: 9; }
.module-lid { fill: url(#board-lid-inner); stroke: #ffffff; stroke-width: 2; pointer-events: none; }
.module.offline .module-body, .module.offline .module-lid { opacity: .55; }
.accent { fill: #8a8a8a; }
.module.filling .accent { fill: #257de0; }
.module.stoppering .accent { fill: #6a4ce2; }
.module.capping .accent { fill: #f47230; }
.module.inspection .accent { fill: #008a17; }
.rail { fill: #5b626c; stroke: #3d434b; stroke-width: 2; }
.rail-groove { stroke: #2f343b; stroke-width: 3; }
.carriage { fill: #353a42; stroke: #1f2328; stroke-width: 2; }
.steel { fill: url(#board-steel); stroke: #7d858f; stroke-width: 2; }
.steel-box { fill: url(#board-steel); stroke: #7d858f; stroke-width: 2; }
.box { fill: #4a505b; }
.liquid { fill: #257de0; fill-opacity: .8; }
.ring { fill: none; stroke: #7d858f; stroke-width: 2; }
.part { stroke: rgba(0, 0, 0, .25); stroke-width: 1; }
.module.stoppering .part { fill: #6a4ce2; }
.module.capping .part { fill: #f47230; }
.camera { fill: #2f343b; stroke: #1b1e23; stroke-width: 2; }
.lens { fill: url(#board-glass); stroke: #008a17; stroke-width: 3; }
.lamp { stroke: #ffffff; stroke-width: 3; }
.module-name { font-size: 26px; font-weight: 700; text-anchor: middle; fill: #1f2328; paint-order: stroke; stroke: #f3f5f7; stroke-width: 6px; pointer-events: none; }
.module-state { font-size: 22px; font-weight: 600; text-anchor: middle; paint-order: stroke; stroke: #f3f5f7; stroke-width: 5px; pointer-events: none; }
/* the robots: white KR4s */
.robot { cursor: pointer; }
.robot-base { fill: url(#board-white); stroke: #9aa2ac; stroke-width: 3; }
.robot-ring { fill: none; stroke: #b9c0c8; stroke-width: 3; }
.robot-link { fill: url(#board-link); stroke: #a3abb5; stroke-width: 3; }
.robot-joint { fill: url(#board-white); stroke: #a3abb5; stroke-width: 3; }
.robot-cap { fill: #4a505b; stroke: #2f343b; stroke-width: 2; }
.robot-motor { fill: #5b626c; stroke: #3d434b; stroke-width: 2; }
.robot-flange { fill: #3d434b; }
.robot-finger { fill: #2b2f36; }
.robot.selected .robot-base { stroke: rgb(var(--v-theme-primary)); stroke-width: 9; }
.robot-name { font-size: 24px; font-weight: 700; text-anchor: middle; fill: rgb(var(--v-theme-on-surface)); }
.tools { pointer-events: none; opacity: .85; }
.boom { stroke: #9aa1ab; stroke-width: 16; stroke-linecap: round; }
.head { fill: #d4d8de; stroke: #3a3f48; stroke-width: 3; }
.tip { fill: #3a3f48; }
.tool.filling .tip { fill: #257de0; }
.tool.stoppering .tip { fill: #6a4ce2; }
.tool.capping .tip { fill: #f47230; }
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
