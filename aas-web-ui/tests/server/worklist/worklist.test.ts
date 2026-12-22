import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDeviceServer, createPersonServer } from '../../../server/worklist/server'
import { WorkList } from '../../../server/worklist/worklist'

const TASK = 'https://example.org/process/tasks/1', OTHER = 'https://example.org/process/tasks/2'
const UNIT = 'urn:uuid:7f3a9c2e-5b1d-4e8a-9f60-2d4c8b1a0e57', SHUTTLE = 'https://example.org/aas/Shuttle2'

describe('the work list', () => {
  let servers: Server[], device: string, person: string

  beforeEach(async () => {
    const list = new WorkList()
    servers = [createDeviceServer(list), createPersonServer(list)]
    const urls = await Promise.all(servers.map(async server => {
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
      return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    }))
    device = `${urls[0]}/operators/Operator1`
    person = `${urls[1]}/api/worklist`
  })
  afterEach(() => {
    for (const server of servers) {
      server.closeAllConnections()
      server.close()
    }
  })

  const post = (url: string, body: unknown, signal?: AbortSignal) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  const invoke = (skill: string, body: object) => post(`${device}/${skill}`, body).then(r => r.json())
  const calls = async () => (await (await fetch(person)).json()).calls
  const waiting = async (skill: string) => {
    await vi.waitFor(async () => expect((await calls()).map((c: { skill: string }) => c.skill)).toEqual([skill]))
    return (await calls())[0]
  }
  const answer = async (skill: string, reply: object) => post(`${person}/calls/${(await waiting(skill)).id}/answer`, reply)
  const state = async () => (await fetch(`${device}/state`)).json()
  const occupy = async (task = TASK) => {
    const occupied = invoke('Occupy', { Session: task })
    await answer('Occupy', { done: true })
    return occupied
  }

  it('holds a task until the person accepts it, and frees them on Release', async () => {
    expect(await state()).toEqual({ OccupiedBy: '', Available: true })
    expect(await occupy()).toEqual({ State: 'SUCCESS' })
    expect(await state()).toEqual({ OccupiedBy: TASK, Available: true })
    expect(await invoke('Release', { Session: OTHER })).toEqual({ State: 'FAILURE' })
    expect(await invoke('Release', { Session: TASK })).toEqual({ State: 'SUCCESS' })
    expect((await state()).OccupiedBy).toBe('')
  })

  it('shows what is to be done and answers the caller with what the person says', async () => {
    await occupy()
    const removed = invoke('RemoveUnit', { Session: TASK, Unit: UNIT, Carrier: SHUTTLE })
    expect(await waiting('RemoveUnit')).toMatchObject({ operator: 'Operator1', session: TASK, parameters: { Unit: UNIT, Carrier: SHUTTLE } })
    await answer('RemoveUnit', { done: true })
    expect(await removed).toEqual({ State: 'SUCCESS' })
    const inspected = invoke('InspectUnit', { Session: TASK, Unit: UNIT })
    expect((await answer('InspectUnit', { done: true })).status).toBe(400) // which is it?
    await answer('InspectUnit', { done: true, result: 'Damaged' })
    expect(await inspected).toEqual({ State: 'SUCCESS', Result: 'Damaged' })
    expect(await calls()).toEqual([])
  })

  it('answers FAILURE when declined, when not available and for who is not served', async () => {
    const declined = invoke('Occupy', { Session: TASK })
    await answer('Occupy', { done: false })
    expect(await declined).toEqual({ State: 'FAILURE' })
    expect(await invoke('ClearFault', { Session: TASK, Resource: SHUTTLE })).toEqual({ State: 'FAILURE' })
    await post(`${person}/operators/Operator1/available`, { available: false })
    expect(await invoke('Occupy', { Session: TASK })).toEqual({ State: 'FAILURE' })
    expect(await state()).toEqual({ OccupiedBy: '', Available: false })
  })

  it('lets a person accept one task at a time', async () => {
    await occupy()
    const second = invoke('Occupy', { Session: OTHER })
    expect((await answer('Occupy', { done: true })).status).toBe(409)
    await answer('Occupy', { done: false })
    expect(await second).toEqual({ State: 'FAILURE' })
    expect((await state()).OccupiedBy).toBe(TASK)
  })

  it('takes a call off the list when its caller no longer waits', async () => {
    const caller = new AbortController()
    const call = post(`${device}/Occupy`, { Session: TASK }, caller.signal).catch(() => 'gone')
    const { id } = await waiting('Occupy')
    caller.abort()
    expect(await call).toBe('gone')
    await vi.waitFor(async () => expect(await calls()).toEqual([]))
    expect((await post(`${person}/calls/${id}/answer`, { done: true })).status).toBe(409)
    expect((await state()).OccupiedBy).toBe('')
  })

  it('frees a person from a task that ended while its call still waited', async () => {
    await occupy()
    const left = invoke('InspectUnit', { Session: TASK, Unit: UNIT })
    await waiting('InspectUnit')
    expect(await invoke('Release', { Session: TASK })).toEqual({ State: 'SUCCESS' })
    expect(await left).toEqual({ State: 'FAILURE' })
    await occupy(OTHER)
    const orphan = invoke('InspectUnit', { Session: OTHER, Unit: UNIT })
    await waiting('InspectUnit')
    expect((await post(`${person}/operators/Operator1/leave`, {})).status).toBe(200)
    expect(await orphan).toEqual({ State: 'FAILURE' })
    expect(await calls()).toEqual([])
    expect((await state()).OccupiedBy).toBe('')
  })

  it('refuses what is no call, and does not answer calls on the device side', async () => {
    expect((await post(`${device}/Dance`, { Session: TASK })).status).toBe(404)
    expect((await post(`${device}/toString`, { Session: TASK })).status).toBe(404)
    expect((await post(`${device}/RemoveUnit`, { Session: TASK })).status).toBe(400)
    expect((await fetch(`${device}/Occupy`, { method: 'POST', body: '{}' })).status).toBe(415)
    expect((await fetch(`${device.replace('/operators/Operator1', '')}/api/worklist`)).status).toBe(404)
    expect((await fetch(`${person.replace('/api/worklist', '')}/operators/Operator1/state`)).status).toBe(404)
  })
})
