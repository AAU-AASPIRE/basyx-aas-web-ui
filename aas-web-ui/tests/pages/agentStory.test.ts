import type { Message, Recording } from '../../src/pages/modules/Production/story/story'
import { describe, expect, it } from 'vitest'
import { inside } from '../../src/pages/modules/Production/story/inside'
import file from '../../src/pages/modules/Production/story/recording.json'
import { meets, negotiation, poseAt, rowsOf, stepsOf, vialAt, working } from '../../src/pages/modules/Production/story/story'

const recording = file as unknown as Recording

describe('Production: the agents\' story', () => {
  it('reads Zenoh\'s key expressions', () => {
    expect(meets('cap/**', 'cap/Filling/filling')).toBe(true)
    expect(meets('cap/Transporting/transport', 'cap/Filling/filling')).toBe(false)
    expect(meets('cap/*', 'cap/Filling/filling')).toBe(false)
  })

  it('shows every message of the recording once, in its time', () => {
    const steps = stepsOf(recording.one)
    expect(steps.flatMap(step => step.messages).length).toBe(recording.one.messages.length)
    expect(steps.every((step, i) => i === 0 || step.t >= steps[i - 1]!.until - 0.05)).toBe(true)
    expect(steps.every(step => step.title && step.text)).toBe(true)
    const passes = steps.filter(step => step.kind === 'pass').map(step => step.title)
    expect(passes).toEqual(['Vial 1 is carried to Filling', 'The filling module works on Vial 1', 'Vial 1 is carried to Stoppering', 'The stoppering module works on Vial 1', 'Vial 1 is carried to Outfeed'])
  })

  it('sends a call to everyone who serves its key, and an answer back', () => {
    const ask = stepsOf(recording.one).find(step => step.title.startsWith('Who can do'))!
    expect(ask.flights[0]!.map(flight => flight.to)).toEqual([['filling', 'stoppering', 'transport'], ['filling', 'stoppering', 'transport']])
    expect(ask.flights[1]!.length).toBe(6)
    expect(ask.flights[1]!.every(flight => flight.to[0] === 'vial-1')).toBe(true)
  })

  it('follows the vial: loaded, filled, stoppered, taken off', () => {
    const { one } = recording
    const done = (step: string) => one.messages.find(message => message.type === 'informConfirm' && message.step === step)!.t
    expect(vialAt(one, 'vial-1', -1)).toBe('none')
    expect(vialAt(one, 'vial-1', 1)).toBe('empty')
    expect(vialAt(one, 'vial-1', done('Filling'))).toBe('filled')
    expect(vialAt(one, 'vial-1', done('Stoppering'))).toBe('stoppered')
    expect(vialAt(one, 'vial-1', one.end)).toBe('none')
    expect(working(one, done('Filling') - 1).map(work => work.agent)).toEqual(['filling'])
    const [x, y] = poseAt(one.shuttles['1'], done('Filling') - 1)
    expect([x, y]).toEqual(one.docks.Filling!.slice(0, 2))
  })

  it('weighs a busy station against a free one', () => {
    const steps = negotiation(recording.choice)
    const choices = steps.filter(step => step.kind === 'decision').map(step => step.title)
    expect(choices).toEqual(['Plans Filling at the filling module', 'Chooses the stoppering module for Stoppering', 'Chooses the stoppering module for Stoppering'])
    expect(steps.some(step => step.text.includes('is busy and the vial waits'))).toBe(true)
  })

  it('shows what each kind of agent reads, works out and sends', () => {
    const stages = inside(recording)
    for (const kind of [stages.product, stages.resource, stages.transport]) {
      expect(kind.length).toBeGreaterThan(3)
      expect(kind.every(stage => stage.reads.length > 0 && stage.does)).toBe(true)
    }
    expect(stages.resource[0]!.checks!.map(check => check.offered)).toEqual(['vial, syringe, cartridge', '6 to 30 mm', '0.5 to 10 mL', '0.05 mL'])
    expect(stages.resource.flatMap(stage => stage.sums ?? [])).toContain('2 / 1 + 6.6 = 8.6 s')
  })

  it('says where each value of a message comes from', () => {
    const of = (type: string, from: string) => recording.one.messages.find(message => message.type === type && message.from === from)! as Message
    expect(rowsOf(of('proposal', 'filling'))).toContainEqual({ name: 'Volume', value: '2', source: 'product' })
    expect(rowsOf(of('proposal', 'filling'))).toContainEqual({ name: 'Skill', value: 'Dispensing', source: 'module' })
    expect(rowsOf(of('informConfirm', 'filling'))).toContainEqual({ name: 'FillResult', value: 'InTolerance', source: 'measured' })
  })
})
