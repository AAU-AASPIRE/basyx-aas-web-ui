import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { toldModules } from '../../src/pages/modules/Production/live'
import { createField } from '../../src/pages/modules/Production/simulation/useField'

const filling = { at: 100, aas: 'aas/Filling', name: 'FillingModuleAAS', kind: 'filling', connected: true, why: '', state: 6, doing: null, took: null, sensors: {} }

describe('the modules told of over MQTT', () => {
  it('are kept by name, with their steps, until they are gone', () => {
    let all = toldModules(new Map(), 'FillingModuleAAS', JSON.stringify(filling))
    all = toldModules(all, 'FillingModuleAAS/steps', '{"steps":[[1,2,true]],"since":0.5}')
    all = toldModules(all, 'FillingModuleAAS', JSON.stringify({ ...filling, at: 101, state: 9 }))
    expect(all.get('FillingModuleAAS')).toEqual({ ...filling, at: 101, state: 9, steps: [[1, 2, true]], since: 0.5 })
    for (const wrong of ['no JSON', '[]', '{"aas":1}', 'null']) {
      expect(toldModules(all, 'FillingModuleAAS', wrong)).toEqual(all)
    }
    expect(toldModules(all, 'FillingModuleAAS', '').size).toBe(0)
  })

  it('take the place of the page\'s own connection to the service', async () => {
    const opened: string[] = []
    class Socket {
      closed = false
      constructor (public url: string) {
        opened.push(url)
      }

      addEventListener () { /* it never answers */ }
      close () {
        opened.push('closed')
      }
    }
    vi.stubGlobal('WebSocket', Socket)
    const scope = effectScope()
    const modules = shallowRef<(typeof filling)[] | undefined>([filling])
    const field = scope.run(() => createField(() => 'http://lab:8097', () => true, { modules, ahead: ref(2) }))!
    expect([opened, field.reals.value, field.ahead.value, field.trouble.value]).toEqual([[], [filling], 2, ''])
    modules.value = undefined // nobody tells any more
    await nextTick()
    expect(opened).toEqual(['ws://lab:8097/simulate/shadow'])
    expect(field.reals.value).toEqual([])
    modules.value = [filling]
    await nextTick()
    expect(opened.at(-1)).toBe('closed')
    scope.stop()
    vi.unstubAllGlobals()
  })
})
