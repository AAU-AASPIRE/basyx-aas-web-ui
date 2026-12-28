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

      <rect
        v-for="plate in plates"
        :key="plate.corner"
        class="plate"
        :height="band * 0.8"
        rx="10"
        :width="band * 0.8"
        :x="plate.x - band * 0.4"
        :y="plate.y - band * 0.4"
      />

      <!-- What stands beside the robots: a nest of 25 places, its lip to the table's outer edge, or the box for rejects. -->
      <g v-for="stand in stands" :key="stand.id" class="stand" :transform="`translate(${stand.x}, ${stand.y}) rotate(${stand.turn}) scale(${p / 240})`">
        <title>{{ stand.title }}</title>

        <template v-if="stand.kind === 'nest'">
          <rect
            class="stand-body"
            height="17"
            rx="5"
            width="68"
            x="-34"
            y="97"
          />

          <rect
            class="stand-body"
            height="200"
            rx="8"
            width="200"
            x="-100"
            y="-100"
          />

          <circle
            v-for="k in 25"
            :key="k"
            class="stand-cup"
            :cx="((k - 1) % 5 - 2) * 38"
            :cy="(Math.floor((k - 1) / 5) - 2) * 38"
            r="12"
          />
        </template>

        <template v-else>
          <rect
            class="stand-box"
            height="200"
            rx="18"
            width="150"
            x="-75"
            y="-100"
          />

          <rect
            class="stand-floor"
            height="174"
            rx="6"
            width="124"
            x="-62"
            y="-87"
          />
        </template>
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

    <!-- Where the shuttles dock (the side that faces the module marked), queue in their order, wait and are taken off. -->
    <g v-if="places && places.length > 0" class="places">
      <g v-for="(place, i) in places" :key="`p${i}`" :class="['place', place.kind]" :transform="`translate(${place.x}, ${sy(place.y)})`">
        <title>{{ placeTitle(place) }}</title>

        <g v-if="place.kind === 'dock'" :transform="`rotate(${-(place.rz ?? 0)})`">
          <rect
            class="place-body"
            :height="xbot"
            rx="8"
            :width="xbot"
            :x="-xbot / 2"
            :y="-xbot / 2"
          />

          <line
            v-if="place.rz !== undefined"
            class="place-front"
            :x1="-xbot * 0.3"
            :x2="xbot * 0.3"
            :y1="-xbot / 2"
            :y2="-xbot / 2"
          />
        </g>

        <circle v-else class="place-spot" :r="xbot * 0.2" />
        <text class="place-name" y="1">{{ place.kind === 'dock' ? '' : place.kind === 'queue' ? place.number : place.kind === 'service' ? 'S' : '' }}</text>
      </g>
    </g>

    <!-- The modules round the table, seen from above: a black box, its name and where its base is, and an arm out
         over the table to each of its points (as long as the machine reaches, as wide as its kind's; none for the
         inspection module, whose cameras look from where it stands). -->
    <g
      v-for="item in placedModules"
      :key="item.id"
      :aria-label="`${item.name}${item.state ? `, ${item.state}` : ''}`"
      class="module"
      :class="{ selected: selected === item.id, offline: item.state === 'offline' }"
      role="button"
      tabindex="0"
      @click="$emit('select', { kind: 'module', id: item.id })"
      @keydown.enter="$emit('select', { kind: 'module', id: item.id })"
    >
      <title>{{ item.name }} ({{ item.position }}){{ item.state ? ` · ${item.state}` : '' }}</title>

      <template v-for="(arm, i) in item.arms" :key="i">
        <rect
          class="module-arm"
          :height="arm.h"
          rx="4"
          :width="arm.w"
          :x="arm.x"
          :y="arm.y"
        />

        <rect
          class="module-arm"
          :height="arm.head"
          rx="4"
          :width="arm.head"
          :x="arm.hx - arm.head / 2"
          :y="arm.hy - arm.head / 2"
        />
      </template>

      <rect
        class="module-body"
        :height="body"
        rx="8"
        :width="body"
        :x="item.cx - body / 2"
        :y="item.cy - body / 2"
      />

      <text class="module-name" :x="item.cx" :y="item.cy - 2">{{ item.name }}</text>
      <text class="module-position" :x="item.cx" :y="item.cy + 26">({{ item.position }})</text>
      <text v-if="item.state" class="module-state" :x="item.cx" :y="item.cy + 52">{{ item.state }}</text>
    </g>

    <!-- Links: a unit's quotes (dashed) and bookings (solid) from its shuttle to the docks. -->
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

      <g class="turn" :style="{ transform: `rotate(${-(turned.get(shuttle.id) ?? shuttle.rz)}deg)` }">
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

    <!-- The robots on their corner plates, from above, as KUKA draws a KR3: a dark base plate, white body and arm,
         thin dark outlines, the arm towards the table. A robot that is a module's is named as a module is: its
         module and robot, where its base is and its state. -->
    <g
      v-for="robot in placedRobots"
      :key="robot.id"
      :aria-label="`${robot.label}${robot.state ? `, ${robot.state}` : ''}`"
      class="robot"
      :class="{ selected: selected === robot.id, offline: robot.state === 'offline' }"
      role="button"
      tabindex="0"
      @click="$emit('select', { kind: 'robot', id: robot.id })"
      @keydown.enter="$emit('select', { kind: 'robot', id: robot.id })"
    >
      <title>{{ robot.label }} ({{ robot.position }}){{ robot.state ? ` · ${robot.state}` : '' }}</title>

      <!-- a KR3 R540 seen from above at its size (mm): the base plate with its cable, turned as its base frame
           (square to the table's slots), then the turret (axis 1), the shoulder, the arm, the wrist and the
           flange, stretched along x and turned the way its arm points -->
      <g :transform="`translate(${robot.x}, ${robot.y})`">
        <g :transform="`rotate(${robot.plate})`">
          <path class="robot-cable" d="M -100 14 C -126 14, -134 26, -136 46" />

          <rect
            class="robot-foot"
            height="57"
            rx="5"
            width="35"
            x="-104"
            y="-33"
          />

          <rect
            class="robot-foot"
            height="170"
            rx="8"
            width="178"
            x="-90"
            y="-85"
          />

          <circle
            v-for="([hx, hy], i) in [[-76, -72], [76, -72], [-76, 72], [76, 72]]"
            :key="i"
            class="robot-hole"
            :cx="hx"
            :cy="hy"
            r="3.5"
          />
        </g>

        <g :transform="`rotate(${robot.angle})`">
          <circle class="robot-link" r="70" />
          <circle class="robot-line" r="61" />

          <rect
            class="robot-link"
            height="66"
            width="146"
            x="134"
            y="-33"
          />

          <rect
            class="robot-link"
            height="95"
            rx="44"
            width="110"
            x="274"
            y="-47"
          />

          <rect
            v-for="side in [-1, 1]"
            :key="side"
            class="robot-link"
            height="9"
            rx="2"
            width="12"
            x="274"
            :y="side * 33 - 4.5"
          />

          <rect
            class="robot-line"
            height="57"
            rx="10"
            width="56"
            x="294"
            y="-29"
          />

          <rect
            class="robot-line"
            height="46"
            rx="8"
            width="18"
            x="362"
            y="-23"
          />

          <rect
            class="robot-flange"
            height="54"
            rx="3"
            width="16"
            x="383"
            y="-27"
          />

          <rect
            class="robot-flange"
            height="40"
            rx="3"
            width="14"
            x="399"
            y="-20"
          />

          <rect
            class="robot-flange"
            height="26"
            rx="3"
            width="14"
            x="413"
            y="-13"
          />

          <rect
            class="robot-link"
            height="122"
            rx="50"
            width="226"
            x="-60"
            y="-61"
          />

          <rect
            class="robot-line"
            height="76"
            rx="18"
            width="110"
            x="31"
            y="-38"
          />

          <line
            class="robot-line"
            x1="98"
            x2="98"
            y1="-61"
            y2="61"
          />
        </g>
      </g>

      <text class="robot-name" :x="robot.x" :y="robot.ly">{{ robot.label }}</text>
      <text v-if="robot.module" class="robot-position" :x="robot.x" :y="robot.ly + 26">({{ robot.position }}){{ robot.state ? ` · ${robot.state}` : '' }}</text>
    </g>

    <!-- The coordinate frames (the AAS's Coordinates, placed on the table, the robots' bases too): x red,
         y green, seen from above, over everything. -->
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
  </svg>
</template>

<script setup lang="ts">
  import type { Corner, Pose } from '../../Configurator/model'
  import type { Routing } from '../../Configurator/routing'
  import type { Frame } from '../frames'
  import type { Stand } from '../robots'
  import type { Geometry } from '../useLine'
  import { moduleCenter, moduleSide } from '../../Configurator/model'
  import { frameLabel, nearestTurn } from '../frames'
  import { shuttleColor } from '../live'

  /** ``kind``: filling, stoppering, capping or inspection (how wide its arm is), see moduleKind; ``points``: where it
   * works on the product, in the table's frame (mm), its arm reaching out to each. */
  export interface BoardModule { id: string, name: string, pose: Pose, kind?: string, points?: [number, number][], state?: string, color?: string }
  /** A robot on the plate at a corner of the table underneath. ``module``: the module the robot is (Loading), named with it; ``state``: that module's;
   * ``stands``: the nests and the box beside it. */
  export interface BoardRobot { id: string, name: string, role: string, corner: Corner, base: Pose, arm: number, module?: string, state?: string, color?: string, stands?: Stand[] }
  /** A shuttle in the table's coordinates: mm, and rz in degrees counter-clockwise (the PMC's). */
  export interface BoardShuttle { id: string, number: number, x: number, y: number, rz: number, product?: string, route?: [number, number][], color?: string }
  /** A place the route layout gives the shuttles: a dock (``rz``: the way a shuttle stands there), a spot of
   * its queue (``number``: 1 is next), a place to wait, the one where a shuttle is taken off for service. */
  export interface BoardPlace { kind: 'dock' | 'queue' | 'waiting' | 'service', x: number, y: number, rz?: number, dock?: string, number?: number }
  export interface BoardLink { from: [number, number], to: [number, number], kind: 'quote' | 'booking', color?: string }

  const props = defineProps<{
    geometry: Geometry
    modules: BoardModule[]
    shuttles?: BoardShuttle[]
    links?: BoardLink[]
    routing?: Routing
    places?: BoardPlace[]
    frames?: Frame[]
    robots?: BoardRobot[]
    selected?: string
    ariaLabel?: string
  }>()

  defineEmits<{ select: [target: { kind: 'module' | 'shuttle' | 'robot', id: string }] }>()

  const p = computed(() => props.geometry.pitch)
  /** How far the table underneath reaches past the planar table: a module's depth and a little. */
  const band = computed(() => p.value * 1.05)
  /** A module's enclosure (and a slot's), square. */
  const body = computed(() => p.value * 0.86)
  // a robot that is a module's has a second line under its name: room for it
  const margin = computed(() => band.value + p.value * 0.22 + ((props.robots ?? []).some(robot => robot.module) ? 34 : 0))
  const xbot = computed(() => props.geometry.pitch / 2 - 6)

  /** Each shuttle's angle as it is drawn: each reading's nearest to the one before, since the turn between them is animated. */
  const turned = computed<Map<string, number>>(before => new Map((props.shuttles ?? []).map(shuttle =>
    [shuttle.id, nearestTurn(before?.get(shuttle.id) ?? shuttle.rz, shuttle.rz)])))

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

  /** What stands beside the robots, on its slot, turned so that its lip is to the table's outer edge. */
  const stands = computed(() => (props.robots ?? []).flatMap(robot => (robot.stands ?? []).flatMap(({ place, kind }) => {
    const slot = slots.value.find(item => item.id === place)
    const turn = { S: 0, W: 90, N: 180, E: -90 }[place[0]!] ?? 0
    return slot ? [{ id: `${robot.id} ${place}`, kind, x: slot.x, y: slot.y, turn, title: `${kind === 'nest' ? 'A nest' : 'The box for rejects'} of ${robot.module ?? robot.name}, at ${place}` }] : []
  })))

  /** A corner's middle on the table underneath, on the screen. */
  function corner (where: Corner): { x: number, y: number } {
    const { width, height } = props.geometry
    const out = band.value / 2
    return { x: where.endsWith('west') ? -out : width + out, y: where.startsWith('south') ? height + out : -out }
  }

  const plates = computed(() => (['southwest', 'southeast', 'northwest', 'northeast'] as Corner[]).map(where => ({ corner: where, ...corner(where) })))

  /** Each robot at its base frame's origin, its plate turned as that frame, its arm the way ``arm`` says (both in
   * the table's frame, on the screen with y down, hence the minus); its name outside the table. */
  const placedRobots = computed(() => (props.robots ?? []).map(robot => {
    const below = robot.base.y < props.geometry.height / 2
    const y = sy(robot.base.y)
    const label = robot.module ? `${robot.module} · ${robot.name}` : `${robot.name} · ${robot.role}`
    const position = `${Math.round(robot.base.x)}, ${Math.round(robot.base.y)}`
    return { ...robot, label, position, x: robot.base.x, y, plate: -robot.base.yaw, angle: -robot.arm, ly: below ? y + band.value / 2 + p.value * 0.15 : y - band.value / 2 - p.value * 0.08 - (robot.module ? 26 : 0) }
  }))

  // How wide a module's arm is, by its kind (a share of a flyway); its head is half as wide again.
  const ARM_WIDTH: Record<string, number> = { filling: 0.1, stoppering: 0.16, capping: 0.2, inspection: 0.14 }

  const placedModules = computed(() => props.modules.map(item => {
    const { width, height, pitch } = props.geometry
    const center = moduleCenter(item.pose, pitch)
    const side = moduleSide(item.pose, pitch, width, height)
    const w = pitch * (ARM_WIDTH[item.kind ?? ''] ?? 0.12)
    const head = w * 1.5
    // each arm from the box's front, square to the table's edge, to just past the point (in the table's frame, then on the screen)
    // the inspection module's cameras look at its point from the module: no arm reaches out to it
    const arms = (item.kind === 'inspection' ? [] : item.points ?? []).map(([px, py]) => {
      const edge = { west: center.x + body.value / 2, east: center.x - body.value / 2, south: center.y + body.value / 2, north: center.y - body.value / 2 }[side]
      const across = side === 'west' || side === 'east'
      const reach = side === 'west' || side === 'south' ? Math.max(edge, (across ? px : py) + head / 2) : Math.min(edge, (across ? px : py) - head / 2)
      const [x0, x1] = across ? [Math.min(edge, reach), Math.max(edge, reach)] : [px - w / 2, px + w / 2]
      const [y0, y1] = across ? [py - w / 2, py + w / 2] : [Math.min(edge, reach), Math.max(edge, reach)]
      return { x: x0, y: sy(y1), w: x1 - x0, h: y1 - y0, hx: px, hy: sy(py), head }
    })
    const position = `${Math.round(item.pose.x)}, ${Math.round(item.pose.y)}`
    return { ...item, side, arms, position, cx: center.x, cy: sy(center.y) }
  }))

  // Where a frame's name goes (below or above its origin), so a module's base and points that share a place stay legible.
  const LABEL_OFFSET: Record<string, number> = { TableBase: 30, ModuleBase: 30, RobotBase: 34 }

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

  function placeTitle ({ kind, dock, number, x, y }: BoardPlace): string {
    const what = { dock: `${dock}: a shuttle stands here while it works`, queue: `${dock}: number ${number} in its queue`, waiting: 'A shuttle waits here', service: 'A shuttle is taken off or put back here' }[kind]
    return `${what} (${Math.round(x)}, ${Math.round(y)} mm)`
  }

  function tone (shuttle: BoardShuttle): string {
    return shuttle.color ?? shuttleColor(shuttle.number)
  }

  /** The way ahead, relative to the shuttle's group (which is moved to the shuttle). */
  function routePoints (shuttle: BoardShuttle): string {
    return [[shuttle.x, shuttle.y], ...shuttle.route!].map(([x, y]) => `${x - shuttle.x},${sy(y) - sy(shuttle.y)}`).join(' ')
  }
</script>

<style scoped>
.table-board { width: 100%; height: auto; max-height: calc(100vh - 380px); min-height: 360px; display: block; user-select: none; }
.table-frame { fill: #3a3e45; stroke: #2e3238; stroke-width: 4; rx: 10; }
.flyway { fill: #474c54; stroke: #52575f; stroke-width: 2; }
.lane { fill: none; stroke: #008a17; stroke-width: 6; stroke-opacity: .55; stroke-linejoin: round; }
.turn-spot { fill: none; stroke: #f2a600; stroke-width: 4; }
.place-body { fill: none; stroke: #dfe5ec; stroke-width: 4; stroke-dasharray: 12 9; }
.place-front { stroke: #dfe5ec; stroke-width: 9; stroke-linecap: round; }
.place-spot { fill: none; stroke: #dfe5ec; stroke-opacity: .75; stroke-width: 3; }
.place.queue .place-spot { fill: #dfe5ec; fill-opacity: .16; }
.place.service .place-spot { stroke: #f2a600; stroke-opacity: 1; }
.place-name { font-size: 20px; font-weight: 600; fill: #dfe5ec; text-anchor: middle; dominant-baseline: middle; }
.idle { fill: #f2a600; fill-opacity: .18; }
/* the table underneath: matte grey, a slot per module, a plate per robot */
.carrier { fill: #d3d7dc; stroke: #b5bbc3; stroke-width: 3; }
.slot { fill: #c2c7ce; stroke: #aab1ba; stroke-width: 2; }
.slot-name { font-size: 20px; font-weight: 600; text-anchor: middle; fill: rgba(var(--v-theme-on-surface), .45); }
.plate { fill: #bcc2c9; stroke: #aab1ba; stroke-width: 2; }
/* the nests and the box beside the robots */
.stand-body { fill: #eceef0; stroke: #8b949e; stroke-width: 2.5; }
.stand-cup { fill: #ffffff; stroke: #8b949e; stroke-width: 2.5; }
.stand-box { fill: #6d747c; stroke: #3a3d42; stroke-width: 2.5; }
.stand-floor { fill: #565c63; stroke: none; }
/* the modules: black boxes, white writing */
.module { cursor: pointer; }
.module-body, .module-arm { fill: #1f2124; stroke: #ffffff; stroke-width: 3; }
.module.selected .module-body { stroke: rgb(var(--v-theme-primary)); stroke-width: 8; }
.module.offline .module-body, .module.offline .module-arm { fill: #5d6168; }
.module-name { font-size: 26px; font-weight: 700; text-anchor: middle; fill: #ffffff; pointer-events: none; }
.module-position { font-size: 20px; text-anchor: middle; fill: #ffffff; fill-opacity: .8; pointer-events: none; }
.module-state { font-size: 18px; text-anchor: middle; fill: #ffffff; fill-opacity: .6; pointer-events: none; }
/* the robots: white with thin dark outlines, a dark grey base plate and flange */
.robot { cursor: pointer; }
.robot-foot { fill: #5f6368; stroke: #3a3d42; stroke-width: 2.5; }
.robot-hole { fill: #2b2d31; }
.robot-cable { fill: none; stroke: #5f6368; stroke-width: 11; stroke-linecap: round; }
.robot-link { fill: #f2f3f4; stroke: #2b2d31; stroke-width: 2.5; }
.robot-line { fill: none; stroke: #2b2d31; stroke-width: 2; }
.robot-flange { fill: #5f6368; stroke: #2b2d31; stroke-width: 2; }
.robot.selected .robot-foot { stroke: rgb(var(--v-theme-primary)); stroke-width: 8; }
.robot-name { font-size: 24px; font-weight: 700; text-anchor: middle; fill: rgb(var(--v-theme-on-surface)); }
.robot-position { font-size: 20px; text-anchor: middle; fill: rgb(var(--v-theme-on-surface)); fill-opacity: .75; }
.robot.offline .robot-link { fill: #b9bdc2; }
.frames { pointer-events: none; }
.frame line { stroke-width: 5; stroke-linecap: round; }
.frame.RobotBase line { stroke-width: 6; }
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
