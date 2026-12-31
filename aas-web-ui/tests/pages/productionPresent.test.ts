import type { Audience, Entry, Recording } from '../../src/pages/modules/Production/present/audience'
import { describe, expect, it } from 'vitest'
import { parseLayout } from '../../src/pages/modules/Production/live'
import { nothingYet, recordedModules, recordedShuttles, shownName, told, underWay, whereabouts } from '../../src/pages/modules/Production/present/audience'
import file from '../../src/pages/modules/Production/present/recording.json'
import { heardBefore } from '../../src/pages/modules/Production/useAgents'

const recording = file as unknown as Recording
const until = (t: number): Audience => recording.entries.filter(entry => entry.time <= t).reduce((now, entry) => told(now, entry), nothingYet())

describe('Production: the page for an audience', () => {
  it('names an agent by what it stands for, as the lab and the recording call it', () => {
    expect(['stoppering-2', 'stoppering2module', 'StopperingModule2', 'fillingmodule', 'vial2ml-4', 'vial-4', 'prefilledsyringe1ml-2'].map(agent => shownName(agent)))
      .toEqual(['Stoppering 2', 'Stoppering 2', 'Stoppering 2', 'Filling', 'Vial 4', 'Vial 4', 'Syringe 2'])
  })

  it('tells the choices, the stop and the reject of the recorded batch, in their order', () => {
    const lines = until(recording.end).headlines.toReversed()
    expect(lines.filter(line => line.kind !== 'choice').map(line => line.title)).toEqual([
      'Stoppering has stopped', 'Vial 3 is finished', 'Vial 1 is finished', 'Stoppering works again', 'Vial 2 did not pass its inspection',
      'Vial 6 is finished', 'Vial 4 is finished', 'Vial 5 is finished',
    ])
    const choices = lines.filter(line => line.kind === 'choice')
    expect(choices[0]!.title).toBe('Vial 3 goes to Stoppering')
    expect(choices[0]!.text).toBe('It asked 2 modules. Stoppering would be done in 15 s, Stoppering 2 in 17 s, which is farther away.')
    expect(choices.some(line => line.chosen === 'Stoppering' && line.text.endsWith('where another vial is before it.'))).toBe(true)
    expect(choices.some(line => line.chosen === 'Stoppering 2' && line.text.includes('all its steps together are done first'))).toBe(true)
    // while the first one stands still there is one module left to ask
    expect(choices.some(line => line.text.startsWith('Stoppering has stopped, so it takes the other module'))).toBe(true)
  })

  it('keeps where each vial is and what was done to it', () => {
    const middle = until(20)
    expect(middle.products.map(item => item.name)).toEqual(['Vial 1', 'Vial 2', 'Vial 3', 'Vial 4', 'Vial 5', 'Vial 6'])
    expect(whereabouts(middle.products[2]!)).toBe('at Stoppering')
    expect(middle.products[2]!.done).toEqual([{ step: 'Filling', by: 'Filling' }])
    expect(middle.products[2]!.ahead.map(stop => stop.step)).toEqual(['Capping', 'Inspection'])
    expect(whereabouts(middle.products[5]!)).toBe('waits for a shuttle')
    expect(underWay(middle)).toBe(3)
    const end = until(recording.end)
    expect([end.good, end.rejected, underWay(end), end.down]).toEqual([5, 1, 0, []])
    expect(end.products[1]!.phase).toBe('rejected')
  })

  it('leaves alone what says nothing to an audience, and keeps the last products of a long batch', () => {
    const now = until(20)
    expect(told(now, { time: 21, agent: 'vial-1', kind: 'sent' })).toBe(now)
    expect(told(now, { time: 21, agent: 'filling', kind: 'event', event: 'ModuleState', state: 'Execute' })).toBe(now)
    const entries: Entry[] = Array.from({ length: 20 }, (_, i) => [
      { time: i, agent: `vial2ml-${i + 1}`, kind: 'transport', event: 'accepted', shuttle: 1 },
      { time: i + 0.5, agent: `vial2ml-${i + 1}`, kind: 'unit', event: 'released', outcome: 'done' },
    ]).flat()
    const long = entries.reduce((found, entry) => told(found, entry), nothingYet())
    expect([long.products.length, long.products[0]!.name, long.good]).toEqual([12, 'Vial 9', 20])
  })

  it('tells an entry sent again once, and one that comes late where it belongs', () => {
    const heard = heardBefore()
    const entry = (seq: number, run = 'a') => ({ agent: 'vial-1', run, seq })
    expect([entry(4), entry(5), entry(5), entry(1), entry(6), entry(1, 'b'), { agent: 'vial-1' }].map(item => heard(item)))
      .toEqual([false, false, true, true, false, false, false])
    const released = (time: number, agent: string): Entry => ({ time, agent, kind: 'unit', event: 'released', outcome: 'done' })
    const now = [released(1, 'vial-1'), released(3, 'vial-3'), released(2, 'vial-2')].reduce((found, item) => told(found, item), nothingYet())
    expect(now.headlines.map(line => line.time)).toEqual([3, 2, 1])
    const moved = (agent: string): Entry => ({ time: 4, agent, kind: 'transport', event: 'accepted', shuttle: 1 })
    expect(underWay([moved('vial-4'), moved('vial-5')].reduce((found, item) => told(found, item), now))).toBe(1)
  })

  it('says of a vial made to fail that it was on purpose, and of an unplugged module that it is gone', () => {
    const now = [
      { time: 1, agent: 'vial-1', kind: 'decision', what: 'reject', why: 'inspectionmodule did not pass it (made to fail, on demand)' },
      { time: 2, agent: 'cappingmodule', kind: 'event', event: 'ModuleFault', state: 'Disconnected', why: 'x' },
      { time: 3, agent: 'cappingmodule', kind: 'event', event: 'ModuleFault', state: 'Aborted' },
    ].reduce((found, entry) => told(found, entry), nothingYet())
    expect(now.headlines.map(line => line.title)).toEqual(['Capping has stopped', 'Vial 1 did not pass its inspection'])
    expect(now.headlines[0]!.text).toContain('unplugged')
    expect(now.headlines[1]!.text).toContain('on purpose')
  })

  it('draws the recording: each shuttle with its vial, each module at the table\'s edge', () => {
    const now = until(20)
    const shuttles = recordedShuttles(recording, now, 20)
    expect(shuttles.map(item => item.product).toSorted()).toEqual(['Vial 1', 'Vial 2', 'Vial 3'])
    const layout = parseLayout(JSON.stringify(recording.table))!
    const modules = recordedModules(recording, layout, until(50))
    expect(modules.map(item => item.name)).toEqual(['Filling', 'Stoppering', 'Stoppering 2', 'Capping', 'Inspection'])
    expect(modules.find(item => item.name === 'Stoppering')!.state).toBe('stopped')
  })
})
