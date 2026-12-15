import type { Reading } from './useHealth'
import { verdict, verdictColor } from './health'

/** The lab's network as a tree (aaspire-internal docs/lab-network.md): the router, the switch every machine
 * is plugged into, and on the switch the research server, the planar table's PMC, the KUKA robots and the
 * modules' Pis (these from their module services, with the port the registration found). An address not
 * known yet is left out: the device is drawn, not asked. */
export type DeviceKind = 'router' | 'switch' | 'server' | 'table' | 'robot' | 'module'
/** ``probe``: the URL it is asked at (default http://<ip>/); ``web``: its own web page, if any. */
export interface Device { id: string, name: string, kind: DeviceKind, ip?: string, port?: string, parent?: string, web?: string, probe?: string, model?: string }

export const LAB_NETWORK: Device[] = [
  { id: 'router', name: 'Router', kind: 'router', ip: '172.20.0.1', model: 'MikroTik RB960PGS', web: 'http://172.20.0.1/' },
  { id: 'switch', name: 'Switch', kind: 'switch', ip: '172.20.100.1', parent: 'router', model: 'MikroTik CSS326-24G-2S+ (matrix-switch)', web: 'http://172.20.100.1/' },
  { id: 'server', name: 'Research server', kind: 'server', ip: '172.20.100.172', parent: 'switch', model: 'matrix-research-svr: AAS server, DMP, brokers, agents', web: 'http://172.20.100.172:3000/', probe: 'http://172.20.100.172:8081/shells?limit=1' },
  { id: 'table', name: 'Planar table (PMC)', kind: 'table', ip: '172.20.100.230', parent: 'switch', model: 'Planar Motor PMC, through the planar controller' },
  // The KUKA controllers (KR C4), each with the C3 Bridge (KRL variables, programs, files) on TCP 7001, KUKA5's on 7000.
  { id: 'kuka-infeed', name: 'KUKA1 infeed', kind: 'robot', ip: '172.20.100.15', parent: 'switch', model: 'KUKA KR3 R540 (loading), bottom left corner; C3 Bridge :7001' },
  { id: 'kuka-outfeed', name: 'KUKA4 outfeed', kind: 'robot', ip: '172.20.100.14', parent: 'switch', model: 'KUKA KR3 R540 (unloading), bottom right corner; C3 Bridge :7001' },
  { id: 'kuka5', name: 'KUKA5', kind: 'robot', ip: '172.20.100.16', parent: 'switch', model: 'KUKA KR4 R600 (scrapping, later); C3 Bridge :7000' },
]

export const ICONS: Record<DeviceKind, string> = { router: 'mdi-router-network', switch: 'mdi-switch', server: 'mdi-server', table: 'mdi-view-grid-outline', robot: 'mdi-robot-industrial', module: 'mdi-raspberry-pi' }

/** What asking a device found: it answered (HTTP), it refused (up, no web server on 80), or nothing came. */
export interface Probe { at: number, reached: boolean, ms?: number, note: string }

export async function probe (url: string, timeout = 2500): Promise<Probe> {
  const start = performance.now()
  try {
    await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(timeout) })
    return { at: Date.now(), reached: true, ms: Math.round(performance.now() - start), note: 'answers' }
  } catch {
    const ms = Math.round(performance.now() - start)
    // A refused connection fails at once (the host is there); an absent one only at the timeout.
    return ms < timeout * 0.8 ? { at: Date.now(), reached: true, ms, note: 'up (no web server)' } : { at: Date.now(), reached: false, note: 'no answer' }
  }
}

/** A module's health counts as stale when its service has not answered for this long. */
export const STALE_S = 10

/** One node of the tree as the overview shows it: a word for its status, its colour and a few facts. */
export interface Node { device: Device, status: string, color: string, facts: string[], reading?: Reading }

const ago = (at: number | undefined, now: number): string => at === undefined ? 'never' : `${Math.max(0, Math.round((now - at) / 1000))} s ago`

export function moduleNode (reading: Reading, now: number): Node {
  const health = reading.health
  const stale = reading.okAt === undefined || (now - reading.okAt) / 1000 > STALE_S
  let status: string = verdict(health, stale ? reading.error ?? 'no answer' : undefined)
  if (health && stale) {
    status = 'stale'
  }
  const pi = health?.pi
  const facts = [
    health?.module?.state ? `${health.module.state}${health.module.occupied ? ', occupied' : ''}` : 'state unknown',
    ...(pi ? [`${pi.temperature_c?.toFixed(0) ?? '–'} °C · load ${pi.load?.[0]?.toFixed(2) ?? '–'}`] : []),
    `read ${ago(reading.okAt, now)}`,
  ]
  return {
    device: { id: reading.service.id, name: health?.module?.name ?? reading.service.name, kind: 'module', ip: reading.service.host, port: reading.position?.port, parent: 'switch' },
    status,
    color: status === 'stale' ? 'warning' : verdictColor[status as keyof typeof verdictColor] ?? 'grey',
    facts,
    reading,
  }
}

export function deviceNode (device: Device, found: Probe | undefined, now: number, extra: string[] = []): Node {
  if (!device.ip) {
    return { device, status: 'no address', color: 'grey', facts: ['address to come', ...extra] }
  }
  const facts = [device.ip, ...(found?.reached && found.ms !== undefined ? [`${found.note}, ${found.ms} ms`] : (found ? [found.note] : [])), ...extra, `asked ${ago(found?.at, now)}`]
  return { device, status: found === undefined ? 'unknown' : (found.reached ? 'ok' : 'unreachable'), color: found === undefined ? 'grey' : (found.reached ? 'success' : 'error'), facts }
}

/** The modules on the switch, by port (those without a port last). */
export function byPort (nodes: Node[]): Node[] {
  const number = (node: Node) => Number(/\d+/.exec(node.device.port ?? '')?.[0] ?? Number.POSITIVE_INFINITY)
  return nodes.toSorted((a, b) => number(a) - number(b) || a.device.name.localeCompare(b.device.name))
}
