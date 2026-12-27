import type { Values } from './worklist.js'
// The work list over REST, on two ports so that who may call a skill and who may answer it are kept apart:
//   the device's side (3004, the lab's network only; what an operator's AID describes, aas-model's operator.py)
//     POST /operators/<id>/<Skill>   {Session, <parameters>} -> {State, <results>}, held until the person answers
//     GET  /operators/<id>/state     {OccupiedBy, Available}
//   the person's side (3005, loopback; nginx serves it at /api/worklist/)
//     GET  /api/worklist             {operators, calls}
//     POST /api/worklist/calls/<id>/answer        {done, values?: {<result>: <what was found>}}
//     POST /api/worklist/operators/<id>/available {available}
//     POST /api/worklist/operators/<id>/leave     {}
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { fail, WorkList } from './worklist.js'

function respond (response: ServerResponse, status: number, value: unknown) {
  if (!response.destroyed) {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    response.end(JSON.stringify(value))
  }
}

async function read (request: IncomingMessage): Promise<Record<string, unknown>> {
  // A JSON body only: a form of another site cannot send one without asking first.
  if (!request.headers['content-type']?.startsWith('application/json')) {
    fail('Send application/json', 415)
  }
  let text = ''
  for await (const chunk of request.setEncoding('utf8')) {
    text += chunk
    if (text.length > 10_000) {
      fail('Too long', 413)
    }
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    fail('Not JSON')
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : fail('Not a JSON object')
}

function route (handle: (request: IncomingMessage, response: ServerResponse, path: string[]) => Promise<unknown>): RequestListener {
  return async (request, response) => {
    try {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname.split('/').filter(Boolean)
      respond(response, 200, await handle(request, response, path))
    } catch (error) {
      const failure = error as Error & { status?: number }
      respond(response, failure.status ?? 500, { error: failure.message })
    }
  }
}

export function createDeviceServer (list: WorkList) {
  const server = createServer(route(async (request, response, [root, id, name, ...rest]) => {
    if (root !== 'operators' || !id || !name || rest.length > 0) {
      fail('Route not found', 404)
    }
    if (request.method === 'GET' && name === 'state') {
      const operator = list.operator(id)
      return { OccupiedBy: operator.occupiedBy, Available: operator.available }
    }
    if (request.method !== 'POST') {
      fail('Method not allowed', 405)
    }
    const gone = new AbortController()
    response.on('close', () => gone.abort())
    return list.invoke(id, name, await read(request), gone.signal)
  }))
  server.requestTimeout = 0 // a call waits for a person
  return server
}

export function createPersonServer (list: WorkList) {
  return createServer(route(async (request, _response, [api, root, kind, id, name, ...rest]) => {
    if (api !== 'api' || root !== 'worklist' || rest.length > 0) {
      fail('Route not found', 404)
    }
    if (!kind) {
      return request.method === 'GET' ? { operators: list.operators(), calls: list.calls() } : fail('Method not allowed', 405)
    }
    if (request.method !== 'POST') {
      fail('Method not allowed', 405)
    }
    if (kind === 'calls' && id && name === 'answer') {
      const { done, values } = await read(request)
      if (typeof done !== 'boolean' || (values !== undefined && (values === null || typeof values !== 'object' || Array.isArray(values)))) {
        fail('Say whether it is done')
      }
      list.answer(id, { done, values: values as Values | undefined })
      return { answered: id }
    }
    if (kind === 'operators' && id && name === 'available') {
      const { available } = await read(request)
      return list.setAvailable(id, typeof available === 'boolean' ? available : fail('Say whether they are available'))
    }
    if (kind === 'operators' && id && name === 'leave') {
      await read(request)
      return list.leave(id)
    }
    fail('Route not found', 404)
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = new WorkList()
  createDeviceServer(list).listen(3004)
  createPersonServer(list).listen(3005, '127.0.0.1')
}
