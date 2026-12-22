import type { Call } from '../../../src/pages/modules/Operator/worklist'
import { describe, expect, it } from 'vitest'
import { instruction, shortName, SKILLS } from '../../../src/pages/modules/Operator/worklist'

const call = (skill: string, parameters: Record<string, string> = {}): Call => ({ id: '1', operator: 'Operator1', skill, session: 't', since: '', parameters })

describe('What an operator is asked', () => {
  it('names what it is about as a person knows it', () => {
    expect(shortName('https://example.org/aas/PlanarShuttle2')).toBe('PlanarShuttle2')
    expect(shortName('urn:uuid:7f3a9c2e-5b1d-4e8a-9f60-2d4c8b1a0e57')).toBe('7f3a9c2e')
    expect(instruction(call('RemoveUnit', { Unit: 'urn:uuid:7f3a9c2e-5b1d-4e8a-9f60-2d4c8b1a0e57', Carrier: 'https://example.org/aas/PlanarShuttle2' })).title)
      .toBe('Remove unit 7f3a9c2e from PlanarShuttle2')
  })
  it('has instructions for every skill the work list takes', () => {
    for (const skill of Object.keys(SKILLS)) {
      expect(instruction(call(skill)).text).not.toBe('')
    }
  })
})
