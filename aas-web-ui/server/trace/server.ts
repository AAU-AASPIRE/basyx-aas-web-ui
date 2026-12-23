// The execution trace's analysis endpoint (plan 4.15, D48): reads the executors' spans from InfluxDB with fixed Flux
// queries (never Flux from the browser), keeps the token on the server, and answers with what analysis.ts generates.
//   GET /api/trace/status
//   GET /api/trace/tasks?start&stop[&batch]   the tasks (exec_task) in the range, newest first
//   GET /api/trace/task?task&start&stop        one task's spans, breakdown, causes and critical path, and on each
//                                              invoke the DMP's log of the device's call (joined on the Session, D50)
//   GET /api/trace/batch?batch&start&stop      KPIs, fishbone, Pareto, per node and per resource, occupancy lanes
import type { Point } from './analysis.js'
import type { ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { analyseBatch, analyseTask, attachDeviceCalls, byTask, parsePoints, toSpans } from './analysis.js'

/** bucket: the executors' spans; dmpBucket: where the DMP logs its calls (operation_<skill>) */
export interface TraceConfig { influx: string, org: string, bucket: string, dmpBucket: string, token: string }

function fail (message: string, status = 400): never {
  throw Object.assign(new Error(message), { status })
}
function respond (response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(value))
}

/** A Flux time: an RFC 3339 instant or a duration back from now (-7d). */
export function fluxTime (value: string | null, fallback: string): string {
  const text = value ?? fallback
  if (/^-\d{1,6}(?:ms|[smhdw])$/.test(text) || text === 'now()') {
    return text
  }
  if (/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(text) && Number.isFinite(Date.parse(text))) {
    return text
  }
  fail(`Invalid time: ${text}`)
}

/** A Flux string literal of an identifier (an IRI, a batch): printable, no interpolation, at most 1000 characters. */
export function fluxString (value: string | null, name: string): string {
  if (!value || value.length > 1000 || [...value].some(c => c.codePointAt(0)! < 32 || c.codePointAt(0) === 127) || value.includes('${')) {
    fail(`Invalid ${name}`)
  }
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', String.raw`\"`)}"`
}

export function traceQuery (bucket: string, start: string, stop: string, filter: string): string {
  return `from(bucket: ${fluxString(bucket, 'bucket')})\n  |> range(start: ${start}, stop: ${stop})\n  |> filter(fn: (r) => ${filter})`
}

export function createTraceServer (config: TraceConfig) {
  const query = async (flux: string): Promise<Point[]> => {
    const result = await fetch(`${config.influx}/api/v2/query?org=${encodeURIComponent(config.org)}`, {
      method: 'POST',
      headers: { 'Authorization': `Token ${config.token}`, 'Content-Type': 'application/json', 'Accept': 'application/csv' },
      body: JSON.stringify({ query: flux, type: 'flux', dialect: { header: true, annotations: ['datatype'] } }),
      signal: AbortSignal.timeout(20_000),
    })
    if (result.status === 404) {
      return [] // no bucket yet: nothing has been traced
    }
    if (!result.ok) {
      fail(`Influx query failed (${result.status})`, 502)
    }
    return parsePoints(await result.text())
  }
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost')
      const route = url.pathname.replace(/\/$/, '').split('/').pop()
      if (request.method !== 'GET') {
        fail('Method not allowed', 405)
      }
      if (route === 'status') {
        return respond(response, 200, { enabled: Boolean(config.token), bucket: config.bucket })
      }
      if (!config.token) {
        fail('The trace is not configured', 503)
      }
      const start = fluxTime(url.searchParams.get('start'), '-7d'), stop = fluxTime(url.searchParams.get('stop'), 'now()')
      if (route === 'tasks') {
        const batch = url.searchParams.get('batch')
        const filter = `r._measurement == "exec_task"${batch ? ` and r.batch == ${fluxString(batch, 'batch')}` : ''}`
        const tasks = toSpans(await query(traceQuery(config.bucket, start, stop, filter)))
          .map(span => ({ task: span.tags.task, start: span.start, end: span.end, duration: span.duration, status: span.fields.status ?? 'running', process: span.tags.process, batch: span.tags.batch, kind: span.tags.task_kind, run: span.tags.run, controller: span.tags.controller }))
          .toSorted((a, b) => b.start - a.start)
        return respond(response, 200, { tasks })
      }
      if (route === 'task') {
        const task = fluxString(url.searchParams.get('task'), 'task')
        const spans = toSpans(await query(traceQuery(config.bucket, start, stop, `r._measurement =~ /^exec_/ and r.task == ${task}`)))
        // The tasks of the same run, so a wait's holder is recognised as a task.
        const run = spans.find(span => span.kind === 'task')?.tags.run
        const others = run ? toSpans(await query(traceQuery(config.bucket, start, stop, `r._measurement == "exec_task" and r.run == ${fluxString(run, 'run')}`))) : []
        const view = analyseTask(spans, new Set(others.map(span => span.tags.task!).filter(Boolean)))
        if (!view) {
          fail('No such task in the range', 404)
        }
        // What the devices did for it: the DMP's call log over the task's own window, joined on the Session (D50).
        const from = new Date(view.start - 5000).toISOString(), to = new Date((view.end ?? Date.now()) + 5000).toISOString()
        const logged = await query(traceQuery(config.dmpBucket, from, to, 'r._measurement =~ /^operation_/')).catch(() => [])
        return respond(response, 200, attachDeviceCalls(view, logged))
      }
      if (route === 'batch') {
        const batch = fluxString(url.searchParams.get('batch'), 'batch')
        const spans = toSpans(await query(traceQuery(config.bucket, start, stop, `r._measurement =~ /^exec_/ and r.batch == ${batch}`)))
        if (byTask(spans).size === 0) {
          fail('No tasks of this batch in the range', 404)
        }
        return respond(response, 200, analyseBatch(spans))
      }
      fail('Route not found', 404)
    } catch (error) {
      const failure = error as Error & { status?: number }
      respond(response, failure.status ?? 500, { error: failure.message })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createTraceServer({
    influx: process.env.TRACE_INFLUX_URL ?? process.env.CONFIGURATOR_INFLUX_URL ?? 'http://influxdb:8086',
    org: process.env.TRACE_INFLUX_ORG ?? process.env.CONFIGURATOR_INFLUX_ORG ?? 'ap2030',
    bucket: process.env.TRACE_INFLUX_BUCKET ?? 'execution',
    dmpBucket: process.env.TRACE_DMP_BUCKET ?? process.env.CONFIGURATOR_INFLUX_BUCKET ?? 'ap2030',
    token: process.env.TRACE_INFLUX_TOKEN ?? process.env.CONFIGURATOR_INFLUX_TOKEN ?? '',
  }).listen(3003, '127.0.0.1')
}
