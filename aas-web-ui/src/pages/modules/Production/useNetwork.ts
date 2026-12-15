import type { Probe } from './network'
import { LAB_NETWORK, probe } from './network'

const PERIOD = 5000

// One prober for the network's own devices (the router, the switch, the server, ...), while the Health section is open.
const probes = ref<Record<string, Probe>>({})
const now = ref(Date.now())
let users = 0
let timers: ReturnType<typeof setInterval>[] = []

async function round () {
  await Promise.all(LAB_NETWORK.filter(device => device.ip).map(async device => {
    // Await before spreading: the spread is evaluated first, so it would carry a copy from before the other probes ended.
    const found = await probe(device.probe ?? `http://${device.ip}/`)
    probes.value = { ...probes.value, [device.id]: found }
  }))
}

/** Whether each device of the lab's network answers, asked every 5 s, and a clock for the ages shown. */
export function useNetwork () {
  onMounted(() => {
    users++
    if (users === 1) {
      void round()
      timers = [setInterval(() => void round(), PERIOD), setInterval(() => {
        now.value = Date.now()
      }, 1000)]
    }
  })
  onBeforeUnmount(() => {
    users--
    if (users === 0) {
      for (const timer of timers) {
        clearInterval(timer)
      }
      timers = []
    }
  })
  return { probes, now }
}
