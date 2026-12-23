/** The pictures of the story: the stage (the table with the modules' cases) and what moves on it, drawn by
 * AASPIRE-material/figures/iso/story.py; a point of the table's frame is where ``onStage`` says. */
import filling from '@/assets/Line/filling.svg'
import stoppering from '@/assets/Line/stoppering.svg'
import table from '@/assets/Line/table.svg'
import vial from '@/assets/Line/vial.svg'
import shuttleEmpty from './stage/shuttle-empty.svg'
import shuttleFilled from './stage/shuttle-filled.svg'
import shuttleNone from './stage/shuttle-none.svg'
import shuttleStoppered from './stage/shuttle-stoppered.svg'
import stageChoice from './stage/stage-choice.svg'
import stageOne from './stage/stage-one.svg'
import toolFilling from './stage/tool-filling.svg'
import toolStoppering2 from './stage/tool-stoppering-2.svg'
import toolStoppering from './stage/tool-stoppering.svg'

export const STAGE = { width: 676, height: 676 }
const SCALE = 0.4
const LENGTH = 960

/** A point (x, y) mm of the table's frame on the stage. */
export function onStage (x: number, y: number): [number, number] {
  return [388 + SCALE * 0.866 * (x - LENGTH + y), 266 + SCALE * (x + LENGTH - y) / 2]
}

export const stages = { one: stageOne, choice: stageChoice }

/** A shuttle's picture, its middle at (50, 70) of 100 by 100. */
export const shuttles = { none: shuttleNone, empty: shuttleEmpty, filled: shuttleFilled, stoppered: shuttleStoppered }

export interface Tool { picture: string, width: number, height: number, x: number, y: number, travel: number }

/** A station's tool, where it is at home; ``travel``: how far down it goes (px of the stage). */
export function toolOf (agent: string, station: number[]): Tool | undefined {
  const [x, y] = station as [number, number]
  if (agent === 'filling') {
    return { picture: toolFilling, width: 160, height: 240, ...from(onStage(x - 60, y), 90, 210), travel: 36 }
  }
  if (agent === 'stoppering') {
    return { picture: toolStoppering, width: 120, height: 200, ...from(onStage(x - 60, y), 40, 170), travel: 38 }
  }
  if (agent === 'stoppering-2') {
    return { picture: toolStoppering2, width: 120, height: 200, ...from(onStage(x, y + 60), 60, 170), travel: 38 }
  }
  return undefined
}

function from ([x, y]: [number, number], dx: number, dy: number) {
  return { x: x - dx, y: y - dy }
}

export function pictureOf (agent: string): string {
  if (agent.startsWith('vial')) {
    return vial
  }
  if (agent === 'transport') {
    return table
  }
  return agent === 'filling' ? filling : stoppering
}
