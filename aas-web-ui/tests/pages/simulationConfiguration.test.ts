import type { LineModule } from '@/composables/OrderManager'
import { describe, expect, it } from 'vitest'
import { modulesAt } from '@/pages/modules/Production/simulation/configuration'

const B = 'https://smartproductionlab.aau.dk/aas'

describe('A simulated layout as a line configuration', () => {
  const real = (idShort: string, place: string | null, movable = true): LineModule => ({ id: `${B}/${idShort}`, idShort, name: idShort, place, movable })
  const lab = [real('FillingModule', 'Place_W3'), real('StopperingModule', 'Place_N1'), real('StopperingModule2', 'Place_E3'), real('LoadingModule', null, false)]
  it('takes the module it was read from, then the one that stands there, then any of its kind', () => {
    expect(modulesAt([{ kind: 'stoppering', place: 'W2', aas: `${B}/StopperingModule2` }, { kind: 'stoppering', place: 'N1' }, { kind: 'filling', place: 'N2' }], lab)).toEqual({
      modules: { [`${B}/StopperingModule2`]: 'Place_W2', [`${B}/StopperingModule`]: 'Place_N1', [`${B}/FillingModule`]: 'Place_N2' }, missing: [],
    })
  })
  it('says what the lab has no module for', () => {
    expect(modulesAt([{ kind: 'capping', place: 'N1' }, { kind: 'filling', place: 'W3' }], lab).missing).toEqual(['Capping at N1'])
  })
})
