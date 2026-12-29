/** The class of the parts without skills (an enclosure, a power supply; aaspire-tools' modreg/parts.yaml). They have an AAS for the
 * bill of materials, but no skill, capability or place on the table: what plans or runs the line passes over them. */
export const HARDWARE = 'https://smartproductionlab.aau.dk/Resource/Hardware'

export function isHardware (shell: { assetInformation?: { assetType?: unknown } } | undefined): boolean {
  return String(shell?.assetInformation?.assetType ?? '').startsWith(`${HARDWARE}/`)
}
