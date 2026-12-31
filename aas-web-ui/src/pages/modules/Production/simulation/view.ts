import type { Kind, Place, Source } from './engine/config'
import type { ModuleStep, RunLog, UnitLog } from './engine/run'
import type { Hand, Stop } from './hands'
import type { ModuleState } from './live'
import type { Isolator } from './pharma'
import type { Arm, ModuleObject, ProductKind, RobotObject, ShuttleObject } from './scene'
import type { RobotName, Shadow } from './shadow'
import type { Tracks } from './tracks'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { PLACE_NAMES } from './engine/config'
import { firstAfter, poseAt, stepAt } from './engine/play'
import { changeAt, placeOf, STATES } from './live'
import { CLEAN_ROOM, createIsolator, wearSteel } from './pharma'
import { ADAPTER, createCables, createModule, createNest, createRejectBox, createRobot, createShuttle, createTable, CUP, CUP_HEIGHT, holderAt, loadParts, NEST_FOOT, PLATE, plateOf, SLOTS, stand, STROKE, underTool } from './scene'
import { markOf } from './useLive'

/** The line in 3D: modules dragged onto its places, and a run played on it. */

/** The messages' colours: questions and quotes; bookings, orders and done. */
export const MESSAGE_COLORS = { asks: '#257de0', does: '#f47230' }
export const isQuestion = (type: string) => type === 'queryRef' || type === 'inform'

/** Where the pointer is. */
export interface Point2 { clientX: number, clientY: number }

/** A module being dragged: from a place, or (none) from the catalogue; over a place, or none. */
export interface Drag { kind: Kind, from?: Place, over?: Place, taken: boolean }
/** What was clicked on the real line, which nobody can move from here. */
export type Picked = { place: Place } | { robot: RobotName } | { shuttle: number }
export interface ViewEvents { pick: (what: Picked | undefined, at: Point2) => void, select: (place?: Place) => void, over: (drag?: Drag) => void, drop: (drag: Drag) => void }

const ease = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1)
const between = (t: number, a: number, b: number) => ease((t - a) / (b - a))
const { lerp } = THREE.MathUtils

type Point = [x: number, y: number, z: number]
/** What stands beside a robot: its middle in the scene, and its turn. */
interface Stand { at: [x: number, z: number], turn: number }
/** The robots, KUKA1, KUKA4 and KUKA5: the middle of their corner plates (m of the table) and where their base's X points, as their controllers
 * have it (28 Dec 2026; the flat plan's ``LAB_ROBOTS`` are the frames the AASs still say); where they rest; their nest of vials, its lip to the
 * table's outer edge, or their box; where the shuttle stands for them. */
const ROBOTS: Record<RobotName, { base: [number, number], turn: number, arm: Arm, rest: Point, nest: Stand, end: [number, number] }> = {
  load: { base: [-0.12, -0.12], turn: 0, arm: 'kr3', rest: [-0.02, 0.17, -0.06], nest: { at: [-0.12, -0.12], turn: -Math.PI / 2 }, end: [0.12, 0.12] },
  unload: { base: [0.84, -0.12], turn: 180, arm: 'kr3', rest: [0.74, 0.17, -0.06], nest: { at: [0.84, -0.12], turn: Math.PI / 2 }, end: [0.6, 0.12] },
  reject: { base: [0.84, 1.08], turn: 180, arm: 'kr4', rest: [0.63, 0.2, -0.88], nest: { at: [0.6, -1.12], turn: Math.PI / 2 }, end: [0.6, 0.84] },
}
/** The nests of syringes on their other side: they stand ready, the run does not use them. */
const SPARE: Record<'load' | 'unload', Stand> = { load: { at: [0.12, 0.12], turn: 0 }, unload: { at: [0.6, 0.12], turn: 0 } }
/** Where the messages of those without a module leave from. */
const DESKS: Record<string, Point> = { Table: [0.36, 0.05, 0.02], Loading: [-0.12, 0.45, 0.12], Unloading: [0.845, 0.45, 0.12], Rejecting: [0.845, 0.45, -1.08], Controller: [0.36, 0.55, -0.48] }
const DOTS = 160
const CENTRE = new THREE.Vector3(0.36, -0.05, -0.47)

interface Handling { from: number, to: number }
/** What the player needs of a run, prepared once. */
interface Played { log: RunLog, units: UnitLog[][], hands: Record<RobotName, Handling[]>, next: number }
/** A module on the table; of a live run also its name, its state, and whether it is unplugged (``out``: pulled off its place). */
export interface Shown { kind: Kind, place: Place, id?: string, state?: ModuleState, out?: boolean, source?: Source }
/** How far an unplugged module is pulled off its place, m. */
const PULLED = 0.17

export async function createView (host: HTMLElement, overlay: HTMLElement, on: ViewEvents) {
  const detailed = await loadParts(`${import.meta.env.BASE_URL}line-parts/`)
  const ended = new AbortController()
  const { signal } = ended

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', 'The line in 3D')
  canvas.setAttribute('role', 'img')
  canvas.style.display = 'block'
  host.prepend(canvas)

  const scene = new THREE.Scene()
  const surroundings = new THREE.PMREMGenerator(renderer)
  const environment = surroundings.fromScene(new RoomEnvironment(), 0.04)
  surroundings.dispose()
  scene.environment = environment.texture
  scene.environmentIntensity = 0.75
  const sun = new THREE.DirectionalLight('#fff', 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.002
  sun.shadow.radius = 4
  Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 0.5, far: 7 })
  sun.position.set(-0.7, 3, 1)
  sun.target.position.set(0.36, 0, -0.48)
  const sky = new THREE.DirectionalLight('#cfe0ff', 0.7)
  sky.position.set(-3, 2, 1)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.14 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0.36, -0.96, -0.48)
  floor.receiveShadow = true
  const table = createTable()
  scene.add(sun, sun.target, sky, floor, table)

  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 30)
  const orbit = new OrbitControls(camera, canvas)
  Object.assign(orbit, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: 1.45, minDistance: 0.8, maxDistance: 7 })
  let turned = false // by hand: the view is then left as it is
  let held = false // by the mouse or a finger; a click alone turns nothing
  orbit.addEventListener('start', () => {
    held = true
  })
  orbit.addEventListener('end', () => {
    held = false
  })
  /** The picture is drawn at every frame until a second after the last change, so that what glides comes to its end; then now and then
   * only (``STILL``, ms), for what arrives late, such as a texture. */
  let awake = 0
  const STILL = 1000
  function stir () {
    awake = performance.now() + 1000
  }
  orbit.addEventListener('change', () => {
    turned ||= held
    stir()
  })
  let isolator: Isolator | undefined
  let isolated = false
  let background = '#eef1f2'
  const paintBackground = () => {
    scene.background = new THREE.Color(isolated ? CLEAN_ROOM : background)
  }
  let width = 1
  let height = 1
  function lookHome () {
    const around = THREE.MathUtils.degToRad(14)
    const up = THREE.MathUtils.degToRad(isolated ? 40 : 47)
    const distance = Math.max(3.55, 3.92 / Math.min(1.35, camera.aspect)) * (isolated ? 1.3 : 1) // with the isolator round it
    orbit.target.copy(CENTRE)
    if (isolated) {
      orbit.target.y += 0.1
    }
    camera.position.set(Math.cos(up) * Math.sin(around), Math.sin(up), Math.cos(up) * Math.cos(around)).multiplyScalar(distance).add(orbit.target)
    orbit.update()
    turned = false
  }
  function resize () {
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    stir() // the canvas is empty after it
    if (!turned) {
      lookHome()
    }
  }
  resize()
  const watcher = new ResizeObserver(resize)
  watcher.observe(host)

  // What stands still ------------------------------------------------------------------------------------------------------

  const robots = Object.fromEntries(Object.entries(ROBOTS).map(([name, { base: [x, y], turn, arm, rest: [restX, restY, restZ] }]) => {
    const robot = createRobot(turn, arm)
    robot.object.position.set(x, PLATE + ADAPTER, -y)
    robot.vial.object.visible = false
    scene.add(robot.object)
    robot.object.updateMatrixWorld(true)
    robot.reach(restX, restY, restZ)
    return [name, robot]
  })) as Record<RobotName, RobotObject>
  const nests = { load: createNest('empty'), unload: createNest('finished') }
  const cartridges = { load: createNest('empty', 'cartridge'), unload: createNest('finished', 'cartridge') }
  for (const name of ['load', 'unload'] as const) {
    for (const [{ object, show }, { at: [x, z], turn }] of [[nests[name], ROBOTS[name].nest], [cartridges[name], ROBOTS[name].nest], [createNest('syringes'), SPARE[name]]] as const) {
      object.position.set(x, PLATE, z)
      object.rotation.y = turn
      show(0, name === 'load' ? SLOTS.length : 0)
      scene.add(object)
    }
  }
  const rejects = createRejectBox()
  rejects.position.set(ROBOTS.reject.nest.at[0], PLATE, ROBOTS.reject.nest.at[1])
  rejects.rotation.y = ROBOTS.reject.nest.turn
  scene.add(rejects)

  // Each place's plate lights up while a module is dragged; a ring marks the selected one.
  const flat = (size: number, color: string, opacity: number) => {
    const object = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }))
    object.rotation.x = -Math.PI / 2
    object.visible = false
    scene.add(object)
    return object
  }
  const plates = new Map(PLACE_NAMES.map(place => {
    const plate = flat(0.225, '#2A918B', 0)
    plate.position.copy(plateOf(place)).setY(PLATE + 0.003)
    return [place, plate]
  }))
  const ring = flat(0.25, '#F07D2E', 0.55)

  const modules = new Map<Place, ModuleObject>()
  let shown = new Map<Place, Shown>()
  /** By the names of a live run, in which a module can move. */
  const named = new Map<string, Shown>()
  const spare: ModuleObject[] = []
  /** The cable holders on the table's frame: they stay at their places, whatever module stands there. */
  const cables = new Map(PLACE_NAMES.map(place => {
    const holder = createCables(place)
    stand(holder.object, place)
    scene.add(holder.object)
    return [place, holder]
  }))
  const kinds = new Map<THREE.Object3D, ModuleObject>()
  function take (kind: Kind): ModuleObject {
    const i = spare.findIndex(module => module.kind === kind)
    const module = i === -1 ? createModule(kind) : spare.splice(i, 1)[0]!
    kinds.set(module.object, module)
    module.object.visible = true
    module.down(0)
    return module
  }
  function putAway (module: ModuleObject) {
    scene.remove(module.object)
    spare.push(module)
  }

  let selected: Place | undefined
  function select (place?: Place) {
    stir()
    selected = place && modules.has(place) ? place : undefined
    ring.visible = selected !== undefined
    if (selected) {
      ring.position.copy(plateOf(selected)).setY(PLATE + 0.004)
    }
  }
  /** Puts a module at its place, or off it while it is unplugged. */
  function putDown (module: ModuleObject, place: Place) {
    stand(module.object, place)
    const out = shown.get(place)?.out ?? false
    cables.get(place)?.plug(!out && module.kind !== 'inspection')
    if (out) {
      module.object.translateZ(-PULLED)
      module.down(0)
    }
  }
  function setModules (line: Shown[]) {
    stir()
    if (drag?.from) {
      endDrag(true)
    }
    for (const module of modules.values()) {
      putAway(module)
    }
    modules.clear()
    named.clear()
    for (const { plug } of cables.values()) {
      plug(false)
    }
    // An unplugged module whose place another one has taken is carried away.
    shown = new Map(line.toSorted((a, b) => Number(b.out ?? false) - Number(a.out ?? false)).map(module => [module.place, module]))
    for (const [place, one] of shown) {
      const module = take(one.kind)
      putDown(module, place)
      scene.add(module.object)
      modules.set(place, module)
      if (one.id) {
        named.set(one.id, one)
      }
    }
    select(selected)
  }

  // Labels, as text over the picture -----------------------------------------------------------------------------------------

  const labels = new Map<string, { element: HTMLElement, text: string, used: boolean }>()
  const spot = new THREE.Vector3()
  function label (id: string, kind: 'module' | 'vial' | 'place', texts: string[], [x, y, z]: Point, state = '') {
    let found = labels.get(id)
    if (!found) {
      const element = document.createElement('div')
      element.className = `tag ${kind}`
      element.dataset.id = id
      overlay.append(element)
      found = { element, text: '', used: true }
      labels.set(id, found)
    }
    found.used = true
    const text = texts.join('|')
    if (found.text !== text) {
      found.text = text
      found.element.replaceChildren(...texts.map((part, i) => {
        const element = document.createElement(i === 0 ? 'b' : 'span')
        element.textContent = part
        return element
      }))
    }
    found.element.dataset.state = state
    spot.set(x, y, z).project(camera)
    found.element.style.transform = `translate(-50%, -50%) translate(${((spot.x + 1) / 2 * width).toFixed(1)}px, ${((1 - spot.y) / 2 * height).toFixed(1)}px)`
  }

  // The messages: a dot each, for half a second however quick it was ---------------------------------------------------------

  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff' }), DOTS)
  dots.frustumCulled = false
  scene.add(dots)
  const flying: ({ a: Point, b: Point, since: number, lost: boolean } | undefined)[] = Array.from({ length: DOTS })
  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0)
  const matrix = new THREE.Matrix4()
  const colors = { asks: new THREE.Color(MESSAGE_COLORS.asks), does: new THREE.Color(MESSAGE_COLORS.does) }
  for (let i = 0; i < DOTS; i++) {
    dots.setMatrixAt(i, nowhere)
    dots.setColorAt(i, colors.asks)
  }
  let nextDot = 0
  let showMessages = true
  let speed = 1

  function deskOf (id: string, { log }: Played): Point | undefined {
    const vial = /^Vial (\d+)$/.exec(id)
    if (vial) {
      const shuttle = shuttles[(log.units[Number(vial[1]) - 1]?.shuttle ?? 0) - 1]?.object.position
      return shuttle ? [shuttle.x, 0.13, shuttle.z] : [0.12, 0.13, -0.12]
    }
    const place = named.get(id)?.place ?? log.moduleSteps.find(module => module.id === id)?.place
    const module = place && modules.get(place)?.object.position
    return module ? [module.x, 0.42, module.z] : DESKS[id]
  }
  function drawMessages (now: number) {
    dots.visible = showMessages
    if (played && showMessages) {
      const { messages } = played.log
      for (; played.next < messages.length && messages[played.next]!.t <= time; played.next++) {
        const { t, from, to, type, lost } = messages[played.next]!
        const a = deskOf(from, played)
        const b = deskOf(to, played)
        if (a && b && time - t <= 0.5 * Math.max(1, speed)) {
          flying[nextDot] = { a, b, since: now + (played.next % 9) * 12, lost }
          dots.setColorAt(nextDot, colors[isQuestion(type) ? 'asks' : 'does'])
          nextDot = (nextDot + 1) % DOTS
        }
      }
    }
    for (const [i, dot] of flying.entries()) {
      const part = dot ? (now - dot.since) / 550 : -1
      if (dot && part >= (dot.lost ? 0.5 : 1)) {
        flying[i] = undefined
      }
      if (dot && part >= 0 && flying[i]) {
        const at = ease(part)
        matrix.makeTranslation(lerp(dot.a[0], dot.b[0], at), lerp(dot.a[1], dot.b[1], at) + 0.16 * Math.sin(Math.PI * at), lerp(dot.a[2], dot.b[2], at))
        dots.setMatrixAt(i, matrix)
      } else {
        dots.setMatrixAt(i, nowhere)
      }
    }
    dots.instanceMatrix.needsUpdate = true
    if (dots.instanceColor) {
      dots.instanceColor.needsUpdate = true
    }
  }

  // A run, played ------------------------------------------------------------------------------------------------------------

  const shuttles: ShuttleObject[] = []
  let played: Played | undefined
  let time = 0

  function play (log?: RunLog) {
    stir()
    if (!log || log.shuttles !== played?.log.shuttles) { // else the same live run, further on
      flying.fill(undefined)
    }
    if (!log) {
      played = undefined
      for (const { object } of shuttles) {
        object.visible = false
      }
      for (const name of Object.keys(ROBOTS) as RobotName[]) {
        robots[name].reach(...ROBOTS[name].rest)
        robots[name].vial.object.visible = false
      }
      for (const module of modules.values()) {
        module.down(0)
      }
      return
    }
    while (shuttles.length < log.shuttles.length) {
      const shuttle = createShuttle()
      shuttles.push(shuttle)
      scene.add(shuttle.object)
    }
    for (const [i, { object }] of shuttles.entries()) {
      object.visible = i < log.shuttles.length
    }
    const handling = (what: 'loads' | 'unloads', rejected?: boolean) => log.units.filter(unit => rejected === undefined || (unit.rejected === rejected && !unit.givenUp))
      .flatMap(unit => unit[what] ? [{ from: unit[what][0], to: unit[what][1] }] : [])
      .toSorted((a, b) => a.from - b.from)
    played = {
      log,
      units: log.shuttles.map(({ id }) => log.units.filter(unit => unit.shuttle === id)),
      // A line without a place for rejected vials (the lab's, under its scheduler) takes them off at the outfeed.
      hands: log.docks.Reject
        ? { load: handling('loads'), unload: handling('unloads', false), reject: handling('unloads', true) }
        : { load: handling('loads'), unload: [...handling('unloads', false), ...handling('unloads', true)].toSorted((a, b) => a.from - b.from), reject: [] },
      next: firstAfter(log.messages, ({ t }) => t > time),
    }
  }

  /** The CAD's tools are not quite where the AASs put the shuttle: it slides there while it stands. */
  function slideAt (log: RunLog, id: string): [number, number] {
    const module = log.moduleSteps.find(module => module.id === id)
    const dock = changeAt(log, id, time)?.dock ?? log.docks[id]
    if (!module || !dock) {
      return [0, 0]
    }
    const [x, y, turn] = dock
    const [toolX, toolY] = underTool((log.modules && placeOf(module.kind, dock)) ?? module.place)
    return turn === 0 ? [0, toolY - y / 1000] : [toolX - x / 1000, 0]
  }

  /** Of a live run nothing is known before it begins, so a hand cannot be on its way in time: it goes after where it should be. */
  const handsAt: Partial<Record<RobotName, { at: Point, time: number }>> = {}
  function goAfter (name: RobotName, at: Point, now = time): Point {
    const last = handsAt[name]
    const passed = last ? now - last.time : -1
    if (last && passed >= 0 && passed < 2) {
      const part = 1 - Math.exp(-passed / 0.22)
      at = [lerp(last.at[0], at[0], part), lerp(last.at[1], at[1], part), lerp(last.at[2], at[2], part)]
    }
    handsAt[name] = { at, time: now }
    return at
  }

  /** The holder that each robot last had before it: it keeps to that one while the shuttle leaves. */
  const cups: Partial<Record<RobotName, Point>> = {}
  /** A robot's cup on its shuttle, the place in its nest after ``count`` vials (or its box), and a point from above. */
  function reachesOf (name: RobotName, count: number): { cup: Point, nest: Point, over: (point: Point) => Point } {
    const { nest: { at: [nestX, nestZ], turn }, end: [endX, endY] } = ROBOTS[name]
    const { x, z } = SLOTS[count % SLOTS.length]!
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    cups[name] = holderAt(shuttles, ROBOTS[name].end) ?? cups[name] ?? [endX, CUP_HEIGHT, -endY - CUP]
    return {
      cup: cups[name],
      nest: name === 'reject' ? [nestX, PLATE + 0.12, nestZ] : [nestX + x * cos + z * sin, PLATE + NEST_FOOT, nestZ - x * sin + z * cos],
      over: ([x, , z]) => [x, 0.2, z],
    }
  }

  /**
   * A robot's hand: at the shuttle when the run says so, over its nest or the box before and after. It takes the nest's
   * places in turn; an empty nest of vials, or a full one of finished ones, is changed for another at once.
   */
  function moveHand (name: RobotName, handlings: Handling[]) {
    const robot = robots[name]
    const { rest } = ROBOTS[name]
    const i = handlings.findIndex(({ to }) => to + 2 > time)
    const now = handlings[i]
    const done = i === -1 ? handlings.length : i
    const { cup, nest, over } = reachesOf(name, done)
    let at: Point = name === 'reject' ? [...rest] : over(nest)
    const after: Point = name === 'reject' ? [...rest] : over(reachesOf(name, done + 1).nest)
    let holds = false
    let moved = done // vials taken from the nest, or put in it
    if (now) {
      const { from, to } = now
      const length = to - from
      const quick = Math.min(1, Math.max(0.25, (from - (i > 0 ? handlings[i - 1]!.to + 2 : -9)) / 3.2))
      const track: [number, Point][] = name === 'load'
        ? [[from - 3 * quick, over(nest)], [from - 2.4 * quick, nest], [from - 2 * quick, nest], [from - 1.4 * quick, over(nest)], [from, over(cup)], [from + 0.42 * length, cup], [from + 0.6 * length, cup], [to, over(cup)], [to + 2, after]]
        : [[from - 1.6 * quick, at], [from, over(cup)], [from + 0.42 * length, cup], [from + 0.6 * length, cup], [to, over(cup)], [to + 0.9, over(nest)], [to + 1.3, nest], [to + 1.5, nest], [to + 2, after]]
      const next = track.findIndex(([t]) => t > time)
      if (next > 0) {
        const [t0, a] = track[next - 1]!
        const [t1, b] = track[next]!
        const part = between(time, t0, t1)
        at = [lerp(a[0], b[0], part), lerp(a[1], b[1], part), lerp(a[2], b[2], part)]
      }
      holds = name === 'load'
        ? time > from - 2.2 * quick && time < from + 0.5 * length
        : time > from + 0.5 * length && time < to + 1.4
      moved += (name === 'load' ? time > from - 2.2 * quick : time >= to + 1.4) ? 1 : 0
    }
    if (name === 'load') {
      nests.load.show(moved % SLOTS.length, SLOTS.length)
    } else if (name === 'unload') {
      nests.unload.show(0, moved > 0 ? (moved - 1) % SLOTS.length + 1 : 0)
    }
    robot.reach(...(played?.log.modules ? goAfter(name, at) : at))
    holdVial(name, holds)
  }
  function holdVial (name: RobotName, holds: boolean) {
    const { grip, vial } = robots[name]
    grip(holds ? 0 : 1)
    vial.object.visible = holds
    vial.set(name === 'load' ? 0 : 1, name !== 'load', name !== 'load')
  }

  /** A real robot's hand while nobody tells its joints: on its way through its step (``hands.ts``), else at rest. */
  function drawHand (name: RobotName, hand: Hand | undefined, now: number) {
    const { cup, nest, over } = reachesOf(name, 0)
    const [from, to] = name === 'load' ? [nest, cup] : [cup, nest]
    const stops: Record<Stop, Point> = { 'rest': ROBOTS[name].rest, from, to, 'over from': over(from), 'over to': over(to) }
    const [a, b] = [stops[hand?.from ?? 'rest'], stops[hand?.to ?? 'rest']]
    const part = ease(hand?.part ?? 1)
    robots[name].reach(...goAfter(name, [lerp(a[0], b[0], part), lerp(a[1], b[1], part), lerp(a[2], b[2], part)], now))
    holdVial(name, hand?.holds ?? false)
  }

  /** What a module's label says: its state while that is not on, else what it does. */
  function labelModule (place: Place, id: string, step?: ModuleStep) {
    const state = shown.get(place)?.state ?? 'on'
    const { x, z } = modules.get(place)!.object.position
    let [text, mark]: string[] = [STATES[state], markOf(state)]
    if (state === 'on') {
      [text, mark] = step ? [`vial ${step.unit}`, 'busy'] : ['free', '']
    }
    if (step?.fault) {
      [text, mark] = ['fault', 'fault']
    }
    const source = played?.log.modules && shown.get(place)?.source // a run computed ahead simulates them all
    label(`module ${place}`, 'module', [source ? `${id} (${source})` : id, text!], [x, 0.44, z], mark)
  }

  function drawRun ({ log, units, hands }: Played) {
    make('vial') // a simulated run says nothing of its product
    for (const [i, track] of log.shuttles.entries()) {
      const shuttle = shuttles[i]!
      const pose = poseAt(track, time, log.motion)
      let x = pose[0] / 1000
      let y = pose[1] / 1000
      let landed = 0
      const half = ([from, to]: [number, number]) => (from + to) / 2
      const unit = units[i]!.find(({ loads, unloads }) => loads && time >= half(loads) && (!unloads || time < half(unloads)))
      shuttle.vial.object.visible = unit !== undefined
      if (unit) {
        const step = unit.steps.find(({ t0, t1 }) => time >= t0 && time < t1)
        if (step) {
          const there = Math.min(between(time, step.t0, step.t0 + 0.4), 1 - between(time, step.t1 - 0.4, step.t1))
          const [dx, dy] = slideAt(log, step.at)
          x += dx * there
          y += dy * there
          if (step.kind === 'filling') { // weighed: landed on the scale's pedestal
            landed = Math.min(between(time, step.t0 + 0.3, step.t0 + 0.8), 1 - between(time, step.t1 - 0.8, step.t1 - 0.3))
          }
        }
        const done = (kind: Kind) => {
          const found = unit.steps.find(step => step.kind === kind)
          return found ? (time - found.t0) / (found.t1 - found.t0) : 0
        }
        shuttle.vial.set(between(done('filling'), 0.35, 0.65), done('stoppering') > 0.45, done('capping') > 0.45)
      }
      shuttle.put(x, y, pose[2], landed)
      if (unit) {
        label(`shuttle ${track.id}`, 'vial', [String(unit.n)], [x, 0.19, -y])
      }
    }
    for (const { id, place: last, kind } of log.moduleSteps) {
      const place = log.modules ? named.get(id)?.place : last
      const module = place && modules.get(place)
      if (!module) {
        continue
      }
      const step = stepAt(log, id, time)
      const part = step && !step.fault ? (time - step.t0) / ((step.to ?? step.t1) - step.t0) : 0
      module.down(STROKE[kind] * Math.min(between(part, 0.08, 0.35), 1 - between(part, 0.65, 0.92)))
      if (module.stopper) {
        module.stopper.visible = part <= 0.45
      }
      if (!drag) {
        labelModule(place, id, step)
      }
    }
    for (const name of Object.keys(hands) as RobotName[]) {
      moveHand(name, hands[name])
    }
  }

  // The real line, followed ----------------------------------------------------------------------------------------------------

  let shadow: Shadow | undefined
  let tracks: Tracks | undefined
  /** The real line shown instead of a run: what it is in ``next``, where everything is at each moment in ``moves``. */
  function follow (next?: Shadow, moves?: Tracks) {
    if (JSON.stringify(next) !== JSON.stringify(shadow)) { // told ten times a second, also when nothing is another
      stir()
    }
    if (shadow && !next && !played) {
      for (const name of Object.keys(ROBOTS) as RobotName[]) {
        robots[name].reach(...ROBOTS[name].rest)
        robots[name].vial.object.visible = false
      }
    }
    shadow = next
    tracks = moves
    overlay.classList.toggle('picks', next !== undefined)
  }
  /** Vials or cartridges, on the shuttles, in the robots' hands and in their nests. */
  function make (kind: ProductKind) {
    for (const { vial } of [...shuttles, ...Object.values(robots)]) {
      vial.be(kind)
    }
    for (const name of ['load', 'unload'] as const) {
      nests[name].object.visible = kind === 'vial'
      cartridges[name].object.visible = kind === 'cartridge'
    }
  }
  make('vial')
  let product: ProductKind = 'vial'
  function drawShadow (found: Shadow, now: number) {
    product = found.product ?? product // the last one carried, while none carries any
    while (shuttles.length < found.shuttles.length) {
      const shuttle = createShuttle()
      shuttles.push(shuttle)
      scene.add(shuttle.object)
    }
    make(product)
    for (const [i, shuttle] of shuttles.entries()) {
      const told = found.shuttles[i]
      const pose = told && tracks?.shuttle(told.id, now / 1000)
      shuttle.object.visible = pose !== undefined
      if (!told || !pose) {
        continue
      }
      const { id, unit } = told
      const [x, y] = [pose[0]! / 1000, pose[1]! / 1000]
      shuttle.vial.object.visible = unit !== undefined
      shuttle.vial.set(0, false, false) // what is in it nobody says
      shuttle.put(x, y, THREE.MathUtils.degToRad(pose[2]!), 0)
      label(`shuttle ${id}`, 'vial', [unit ? `${id}: ${unit.split(/[/#]/).at(-1)}` : String(id)], [x, unit ? 0.19 : 0.11, -y])
    }
    for (const [place, module] of modules) {
      const { text, mark, aas } = found.modules[place] ?? { text: 'not followed', mark: 'out' }
      const down = (aas && tracks?.axis(aas, now / 1000)) || 0
      module.down(Math.min(STROKE[module.kind], Math.max(0, down / 1000)))
      const { x, z } = module.object.position
      label(`module ${place}`, 'module', [shown.get(place)?.id ?? module.kind, text], [x, 0.44, z], mark)
    }
    for (const [name, { name: robot, aas, text, mark }] of Object.entries(found.robots)) {
      const { base: [x, y] } = ROBOTS[name as RobotName]
      const joints = tracks?.joints(robot, now / 1000)
      if (joints) {
        robots[name as RobotName].hold(joints)
        robots[name as RobotName].vial.object.visible = false // whether it holds one nobody says
      } else {
        drawHand(name as RobotName, tracks?.hand(aas, now / 1000), now / 1000)
      }
      // Its joints tell more than its service, which knows only the steps it started itself.
      const goes = mark !== 'busy' && mark !== 'fault' && tracks?.robotMoves(robot, now / 1000)
      label(`robot ${name}`, 'module', [robot, goes ? 'Moving' : text], [x, 0.56, -y], goes ? 'busy' : mark)
    }
  }

  /** The run's time in the last picture. */
  let drawnAt = Number.NaN
  /** When that was. */
  let drawn = 0
  function frame (now: number) {
    orbit.update()
    const moves = now < awake || drag !== undefined || (played !== undefined && time !== drawnAt) || flying.some(Boolean) || (shadow !== undefined && tracks?.moving(now / 1000) === true)
    if (!moves && now - drawn < STILL) {
      return
    }
    drawnAt = time
    drawn = now
    for (const found of labels.values()) {
      found.used = false
    }
    if (shadow) {
      drawShadow(shadow, now)
    } else if (played) {
      drawRun(played)
    } else if (!drag) {
      for (const [place, { kind, object }] of modules) {
        label(`module ${place}`, 'module', [kind.charAt(0).toUpperCase() + kind.slice(1)], [object.position.x, 0.44, object.position.z])
      }
    }
    for (const [place, plate] of plates) {
      if (!modules.has(place)) {
        label(`place ${place}`, 'place', [place], [plate.position.x, PLATE + 0.02, plate.position.z], drag ? (drag.over === place ? 'over' : 'free') : '')
      }
    }
    drawMessages(now)
    for (const [id, { element, used }] of labels) {
      if (!used) {
        element.remove()
        labels.delete(id)
      }
    }
    isolator?.see(camera.position)
    renderer.render(scene, camera)
  }

  // Modules dragged ------------------------------------------------------------------------------------------------------------

  let drag: (Drag & { module: ModuleObject, dx: number, dz: number }) | undefined
  let down: Point2 & { place?: Place } | undefined
  const ray = new THREE.Raycaster()
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLATE)
  const hit = new THREE.Vector3()

  /** Points the ray through the pointer; whether it is over the picture and meets the plates' height (``hit``). */
  function aim ({ clientX, clientY }: Point2): boolean {
    const { left, top, width: wide, height: high } = canvas.getBoundingClientRect()
    const x = (clientX - left) / wide
    const y = (clientY - top) / high
    ray.setFromCamera(new THREE.Vector2(2 * x - 1, 1 - 2 * y), camera)
    return x >= 0 && x <= 1 && y >= 0 && y <= 1 && ray.ray.intersectPlane(ground, hit) !== null
  }
  function placeUnder (event: Point2): Place | undefined {
    if (!aim(event)) {
      return undefined
    }
    let object: THREE.Object3D | null | undefined = ray.intersectObjects([...modules.values()].map(module => module.object), true).find(found => found.object instanceof THREE.Mesh)?.object
    while (object && !kinds.has(object)) {
      object = object.parent
    }
    return [...modules].find(([, module]) => module.object === object)?.[0]
  }

  /** What of the real line is under the pointer. */
  function pickUnder (event: Point2): Picked | undefined {
    if (!aim(event)) {
      return undefined
    }
    const owners = new Map<THREE.Object3D, Picked>([
      ...[...modules].map(([place, { object }]) => [object, { place }] as const),
      ...Object.entries(robots).map(([name, { object }]) => [object, { robot: name as RobotName }] as const),
      ...(shadow?.shuttles ?? []).flatMap(({ id }, i) => shuttles[i]?.object.visible ? [[shuttles[i].object, { shuttle: id }] as const] : []),
    ])
    let object: THREE.Object3D | null | undefined = ray.intersectObjects([...owners.keys()], true).find(found => found.object instanceof THREE.Mesh)?.object
    while (object && !owners.has(object)) {
      object = object.parent
    }
    return object ? owners.get(object) : undefined
  }
  // A label is as good as what it names, and easier to hit.
  overlay.addEventListener('click', event => {
    const [what, name] = (event.target as HTMLElement).closest<HTMLElement>('.tag')?.dataset.id?.split(' ') ?? []
    if (shadow && name) {
      const picked = { module: { place: name as Place }, robot: { robot: name as RobotName }, shuttle: { shuttle: Number(name) } }[what!]
      if (picked) {
        on.pick(picked, event)
      }
    }
  }, { signal })

  /** Where a module's object is at its place. */
  function stood (place: Place): THREE.Vector3 {
    const object = new THREE.Object3D()
    stand(object, place)
    return object.position
  }
  /** Starts to drag a module: the one at a place, or a new one of a kind. */
  function begin (kind: Kind, event: Point2, from?: Place) {
    const module = (from && modules.get(from)) ?? take(kind)
    module.down(0)
    if (from) {
      cables.get(from)?.plug(false)
    }
    scene.add(module.object)
    drag = { kind, from, taken: false, module, dx: 0, dz: 0 }
    if (from && aim(down ?? event)) { // held where it was taken hold of
      const { x, z } = plateOf(from).add(module.object.position).sub(stood(from))
      drag.dx = x - hit.x
      drag.dz = z - hit.z
    }
    orbit.enabled = false
    for (const [place, plate] of plates) {
      plate.visible = isFree(place) || place === from
    }
    moveDrag(event)
  }
  const isFree = (place: Place) => !modules.has(place) || shown.get(place)?.out === true
  function moveDrag (event: Point2) {
    if (!drag) {
      return
    }
    const inside = aim(event)
    const { object } = drag.module
    object.visible = inside
    drag.over = undefined
    drag.taken = false
    if (inside) {
      const x = hit.x + drag.dx
      const z = hit.z + drag.dz
      const near = [...plates].map(([place, plate]) => ({ place, far: Math.hypot(x - plate.position.x, z - plate.position.z) })).toSorted((a, b) => a.far - b.far)[0]!
      if (near.far < (near.place === drag.from && !isFree(near.place) ? 0.2 : 0.14) || (near.far < 0.2 && near.place !== drag.from)) {
        drag.over = near.place
        drag.taken = !isFree(near.place) && near.place !== drag.from
        stand(object, near.place)
        object.position.y = PLATE + (drag.taken ? 0.2 : 0.01)
      } else {
        object.position.set(x, PLATE + 0.12, z + 0.1)
        object.rotation.y = 0
      }
    }
    for (const [place, plate] of plates) {
      plate.material.opacity = place === drag.over ? 0.75 : 0.28
    }
    on.over({ kind: drag.kind, from: drag.from, over: drag.over, taken: drag.taken })
  }
  function endDrag (cancelled = false) {
    if (!drag) {
      return
    }
    const { kind, from, over, taken, module } = drag
    drag = undefined
    stir()
    orbit.enabled = true
    for (const plate of plates.values()) {
      plate.visible = false
    }
    if (from) {
      putDown(module, from)
      module.object.visible = true
    } else {
      putAway(module)
    }
    on.over()
    if (!cancelled) {
      on.drop({ kind, from, over, taken })
    }
  }

  const away = ({ clientX, clientY }: Point2, far: number) => down !== undefined && Math.hypot(clientX - down.clientX, clientY - down.clientY) > far
  // Before the camera's own listener, which would else begin to turn.
  canvas.addEventListener('pointerdown', event => {
    if (event.button === 0) {
      down = { clientX: event.clientX, clientY: event.clientY, place: shadow ? undefined : placeUnder(event) } // the real line is only looked at
      orbit.enabled = down.place === undefined
    }
  }, { signal, capture: true })
  canvas.addEventListener('pointermove', event => {
    if (!drag && !down) {
      canvas.style.cursor = shadow ? (pickUnder(event) ? 'pointer' : '') : (placeUnder(event) ? 'grab' : '')
    }
  }, { signal })
  window.addEventListener('pointermove', event => {
    if (drag) {
      moveDrag(event)
    } else if (down?.place && !shadow && away(event, 6)) {
      begin(modules.get(down.place)!.kind, event, down.place)
    }
  }, { signal })
  window.addEventListener('pointerup', event => {
    if (drag) {
      endDrag()
    } else if (down && !away(event, 6)) {
      if (shadow) {
        on.pick(pickUnder(event), event)
      } else {
        on.select(down.place)
      }
    }
    down = undefined
    orbit.enabled = true
  }, { signal })
  const giveUp = () => {
    endDrag(true)
    down = undefined
    orbit.enabled = true
  }
  window.addEventListener('pointercancel', giveUp, { signal })
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      giveUp()
    }
  }, { signal })

  return {
    /** Whether the CAD's parts are shown (else plain shapes). */
    detailed,
    setModules,
    select,
    play,
    /** The real line as its data has it, instead of a run; nothing can be moved then. */
    follow,
    frame,
    begin,
    lookHome,
    dragging: () => drag !== undefined,
    /** The line in an isolator, in stainless steel, or as it stands in the lab. */
    setIsolator: (shown: boolean) => {
      if (shown === isolated) {
        return
      }
      stir()
      isolated = shown
      wearSteel(shown)
      if (shown && !isolator) {
        isolator = createIsolator(renderer)
        scene.add(isolator.object)
      }
      if (isolator) {
        isolator.object.visible = shown
      }
      table.visible = !shown
      paintBackground()
      scene.environment = shown ? isolator!.surroundings : environment.texture
      scene.environmentIntensity = shown ? 0.95 : 0.75
      sun.intensity = shown ? 1.3 : 2.6
      sky.intensity = shown ? 0.2 : 0.7
      if (!turned) {
        lookHome()
      }
    },
    setBackground: (color: string) => {
      background = color
      paintBackground()
      stir()
    },
    seek: (t: number) => {
      if (played && t < time) {
        played.next = firstAfter(played.log.messages, message => message.t > t)
      }
      time = t
    },
    setSpeed: (value: number) => {
      speed = value
    },
    setMessages: (shown: boolean) => {
      showMessages = shown
      stir()
    },
    close: () => {
      ended.abort()
      watcher.disconnect()
      orbit.dispose()
      wearSteel(false) // the parts are read once, and the next view begins as the lab
      isolator?.dispose()
      environment.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      overlay.replaceChildren()
    },
  }
}
export type View = Awaited<ReturnType<typeof createView>>
