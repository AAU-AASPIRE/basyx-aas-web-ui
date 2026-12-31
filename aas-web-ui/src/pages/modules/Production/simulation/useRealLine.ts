import type { Placed } from './realLine'
import type { Shadow } from './shadow'
import type { Tracks } from './tracks'
import type { createField } from './useField'
import type { Shown } from './view'
import type { Ref, ShallowRef } from 'vue'
import { shortName } from '../frames'
import { useBoard } from '../useBoard'
import { useGateway } from '../useGateway'
import { useHealth } from '../useHealth'
import { useTable } from '../useTable'
import { placeAt } from './fromAas'
import { ago, lineCycle, modulesOf, realModulesOf, slowest, toldOf } from './realLine'
import { ROBOT_KINDS, shadowOf } from './shadow'

/** What of the page's state it fills: the picture, and what the service tells. */
interface Page {
  field: ReturnType<typeof createField>
  followed: Ref<boolean>
  shadow: ShallowRef<Shadow | undefined>
  tracks: Tracks
  realModules: ShallowRef<Shown[]>
}

/** The real line, gathered while the live view is shown: who stands where (as the modules' ports or AASs have it), what each does, how it is,
 * and the picture of it all. Only read: nothing goes from here to the line. */
export function createRealLine ({ field, followed, shadow, tracks, realModules }: Page) {
  followed.value = true
  const table = useTable((batch, of) => {
    if (!of) {
      tracks.moved(batch)
    } else if ('robot' in of) {
      tracks.robotMoved(of.robot, batch)
    } else if (of.module) {
      tracks.axisMoved(of.module, batch)
    }
  })
  const { message, layout, connected, age, fresh } = table
  const { list: readings } = useHealth()
  const { view: gateway } = useGateway()
  const { shape, board } = useBoard(layout)

  const reals = computed(() => toldOf(field.reals.value, readings.value))
  /** The modules and robots of the line; the first module at a place has it. */
  const placed = computed<Placed[]>(() => {
    const taken = new Set<string>()
    const modules = board.value.modules.map(({ id, name, kind, pose, from }) => {
      const place = placeAt(pose)
      const free = place !== undefined && !taken.has(place)
      if (free) {
        taken.add(place)
      }
      return { aas: id, name, kind: kind ?? name.toLowerCase(), where: [place, from].filter(Boolean).join(' · '), ...(free && { place }) }
    })
    const robots = board.value.robots.flatMap(({ id, module, name, role, model }) => {
      const kind = shortName(module ?? '').toLowerCase()
      return module ? [{ aas: id, name: shortName(module), kind, where: `${name}, ${role.toLowerCase()} · ${model}`, robot: ROBOT_KINDS[kind] }] : []
    })
    return [...modules, ...robots]
  })
  const modules = computed(() => realModulesOf(placed.value, reals.value, readings.value, gateway.value?.machines ?? []))

  watch(message, message => message && tracks.told(message), { immediate: true })
  watch(reals, reals => {
    for (const real of reals) {
      tracks.followed(real, Date.now() / 1000 + field.ahead.value)
    }
  }, { immediate: true })
  watchEffect(() => {
    shadow.value = shadowOf(modulesOf(placed.value), reals.value, message.value)
  })
  // The same list while nothing in it is another: a new one puts every module down anew.
  watch(() => modules.value.flatMap(({ kind, place, name }): Shown[] => modulesOf([{ aas: '', name, kind, where: '', place }]).map(module => ({ kind: module.kind, place: module.place, id: name }))), (next, before) => {
    if (JSON.stringify(next) !== JSON.stringify(before)) {
      realModules.value = next
    }
  }, { immediate: true })

  /** The service's clock, by which the steps are told, ticking. */
  const now = ref(Date.now() / 1000)
  const ticker = setInterval(() => {
    now.value = Date.now() / 1000 + field.ahead.value
  }, 1000)
  onScopeDispose(() => {
    clearInterval(ticker)
    shadow.value = undefined
  })

  /** What the table says, or why it says nothing. */
  const tableSays = computed(() => {
    if (!message.value) {
      return connected.value ? 'The planar controller has published nothing yet: no shuttles are shown' : 'No connection to the table\'s messages: no shuttles are shown'
    }
    return fresh.value ? '' : `The planar controller was last heard of ${ago(age.value ?? 0)}: the shuttles stand where they were then`
  })
  return {
    modules, now, board, shape, table, tableSays, gateway,
    cycle: computed(() => lineCycle(modules.value)),
    slowest: computed(() => slowest(modules.value)),
  }
}
export type RealLine = ReturnType<typeof createRealLine>
