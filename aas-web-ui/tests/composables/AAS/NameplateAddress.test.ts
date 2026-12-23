import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useContactInformation_v1_0Utils } from '@/composables/AAS/SubmodelTemplates/ContactInformation_v1_0Utils'

const mlp = (idShort: string, text: string) => ({ modelType: 'MultiLanguageProperty', idShort, value: [{ language: 'en', text }] })
const property = (idShort: string, value: string) => ({ modelType: 'Property', idShort, valueType: 'xs:string', value })

describe('determineAddress', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('reads the same address from a Digital Nameplate 3.0 and 4.0', () => {
    const { determineAddress } = useContactInformation_v1_0Utils()
    const v3 = { modelType: 'SubmodelElementCollection', idShort: 'AddressInformation', value: [
      mlp('Street', 'Example Street 14'), mlp('Zipcode', '9220'), mlp('CityTown', 'Aalborg'), mlp('NationalCode', 'DK'),
    ] }
    const v4 = { modelType: 'SubmodelElementCollection', idShort: 'AddressInformation', value: [
      mlp('StreetName', 'Example Street'), property('StreetNo', '14'), property('PostalCode', '9220'), mlp('CityName', 'Aalborg'), property('CountryCode', 'DK'),
    ] }
    expect(determineAddress(v4)).toContain('Example Street 14, 9220 Aalborg')
    expect(determineAddress(v4)).toBe(determineAddress(v3))
  })
})
