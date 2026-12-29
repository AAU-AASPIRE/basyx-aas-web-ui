import { describe, expect, it } from 'vitest'
import { isHardware } from '@/utils/AAS/Hardware'

describe('isHardware', () => {
  it.each([
    ['https://smartproductionlab.aau.dk/Resource/Hardware/PowerSupply', true],
    ['https://smartproductionlab.aau.dk/Resource/Component/Pump', false],
    ['https://smartproductionlab.aau.dk/Resource/HardwareStore', false],
    [undefined, false],
  ])('%s: %s', (assetType, is) => {
    expect(isHardware({ assetInformation: { assetType } })).toBe(is)
  })

  it('is not so of what has no asset information', () => {
    expect([isHardware({}), isHardware(undefined)]).toEqual([false, false])
  })
})
