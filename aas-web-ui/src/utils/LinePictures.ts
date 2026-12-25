/** Pictures of the things on the line, by name: an AAS's idShort, an agent's or a robot's role. Drawn by
 * AASPIRE-material/figures/iso/thumbs.py. */
import batch from '@/assets/Line/batch.svg'
import capping from '@/assets/Line/capping.svg'
import cartridge from '@/assets/Line/cartridge.svg'
import filling from '@/assets/Line/filling.svg'
import inspection from '@/assets/Line/inspection.svg'
import line from '@/assets/Line/line.svg'
import loading from '@/assets/Line/loading.svg'
import scrapping from '@/assets/Line/scrapping.svg'
import shuttle from '@/assets/Line/shuttle.svg'
import stoppering from '@/assets/Line/stoppering.svg'
import syringe from '@/assets/Line/syringe.svg'
import table from '@/assets/Line/table.svg'
import unloading from '@/assets/Line/unloading.svg'
import vial from '@/assets/Line/vial.svg'

/** The first that fits: a filling line is a line, unloading is not loading. */
const PICTURES: [RegExp, string][] = [
  [/(line|system)(aas)?$/, line],
  [/^order|batch/, batch],
  [/unloading/, unloading],
  [/loading/, loading],
  [/scrapping|rejecting/, scrapping],
  [/stoppering/, stoppering],
  [/filling/, filling],
  [/capping/, capping],
  [/inspection/, inspection],
  [/shuttle|mover|xbot/, shuttle],
  [/table|planar|transport/, table],
  [/syringe/, syringe],
  [/cartridge/, cartridge],
  [/vial/, vial],
]

export function linePicture (name = ''): string | undefined {
  const lower = name.toLowerCase().trim()
  return PICTURES.find(([pattern]) => pattern.test(lower))?.[1]
}
