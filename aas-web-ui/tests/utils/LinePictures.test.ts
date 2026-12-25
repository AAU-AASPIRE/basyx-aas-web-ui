import { describe, expect, it } from 'vitest'
import { linePicture } from '../../src/utils/LinePictures'

const of = (name: string) => linePicture(name)?.split('/').at(-1)

describe('LinePictures', () => {
  it('finds a picture by an AAS\'s idShort, an agent\'s name or a robot\'s role', () => {
    expect(of('FillingModuleAAS')).toBe('filling.svg')
    expect(of('stoppering-2')).toBe('stoppering.svg')
    expect(of('Unloading')).toBe('unloading.svg')
    expect(of('Loading')).toBe('loading.svg')
    expect(of('RejectingModule')).toBe('rejecting.svg')
    expect(of('transport')).toBe('table.svg')
    expect(of('PrefilledSyringe1mLAAS')).toBe('syringe.svg')
    expect(of('Vial2mLAAS')).toBe('vial.svg')
  })

  it('takes a filling line for a line, and leaves an unknown name without one', () => {
    expect(of('AsepticFillingLineAAS')).toBe('line.svg')
    expect(of('Pump')).toBeUndefined()
    expect(of('')).toBeUndefined()
  })
})
