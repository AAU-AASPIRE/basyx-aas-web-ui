/** Where a robot's hand is in its step on the real line while nobody tells its joints, as for one that modpy simulates: it goes through its
 * module's program (aseptic-line, ``cell/modules/python``) in the time that the step takes, and takes and lets go when its gripper does, if
 * that is told. Calculated, not measured. */

export type Stop = 'rest' | 'over from' | 'from' | 'over to' | 'to'
/** ``part`` of the way ``from`` one stop ``to`` the next; whether the gripper holds the vial. */
export interface Hand { from: Stop, to: Stop, part: number, holds: boolean }
/** Times in seconds of one clock. ``length``: what such a step takes; ``failed``: it did not succeed, or nobody knows. ``grips``: whether the
 * gripper was closed when last told, nothing if nobody tells; ``closed``, ``opened``: when it took the vial and let it go. */
export interface Step { began: number, length: number, grips?: boolean, closed?: number, opened?: number, ended?: number, failed?: boolean }

/** Open, to where the vial is, close, to where it goes, open, home: when the hand is where, s, with modpy's times for the robot and the gripper. */
const PROGRAM: [number, Stop][] = [
  [0, 'rest'], [0.5, 'rest'], [2.5, 'over from'], [3.5, 'from'], [4, 'from'], [4.7, 'over from'],
  [6.2, 'over to'], [7, 'to'], [7.5, 'to'], [8.1, 'over to'], [9.5, 'rest'],
]
export const LASTS = PROGRAM.at(-1)![0]
/** When the gripper has closed, and when it begins to open. */
const [CLOSED, OPENED] = [4, 7]
/** Seconds of the program in one after the step has ended sooner than such a step does. */
const HURRY = 4

/** How far in the program. Where the gripper is told, the hand waits for it at the vial and where the vial goes. A step that failed leaves
 * the hand where it was. */
function reached ({ began, length, grips, closed, opened, ended, failed }: Step, now: number): number {
  const time = Math.min(now, ended ?? now)
  const marks: [number, number][] = [[began, 0]]
  if (closed !== undefined) {
    marks.push([closed, CLOSED])
  }
  if (opened !== undefined) {
    marks.push([opened, OPENED])
  }
  const last = marks.findLastIndex(([at]) => at <= time)
  if (last === -1) {
    return 0
  }
  const [at, done] = marks[last]!
  const next = marks[last + 1]
  const waits = grips === undefined ? LASTS : ([CLOSED, OPENED][last] ?? LASTS)
  const ran = next
    ? done + (next[1] - done) * (time - at) / (next[0] - at)
    : Math.min(waits === LASTS ? LASTS : waits - 0.01, done + (time - at) * LASTS / length)
  const since = ended === undefined || failed ? 0 : Math.max(0, now - ended)
  return Math.min(LASTS, ran + since * HURRY)
}

/** The step with what its gripper is told to be at ``now``. Of a step first seen on its way, what must have been before is taken from the
 * program; a gripper still closed from before the step has not taken the vial. */
export function gripped (step: Step, grips: boolean, now: number): Step {
  const { began, length, closed, opened } = step
  if (step.grips === undefined) {
    const by = (mark: number) => Math.min(now, began + mark * length / LASTS)
    const ran = (now - began) * LASTS / length
    const had = ran > (grips ? CLOSED - 1 : (CLOSED + OPENED) / 2)
    return { ...step, grips, ...(had && { closed: by(CLOSED), ...(!grips && { opened: by(OPENED) }) }) }
  }
  if (grips && !step.grips && closed === undefined) {
    return { ...step, grips, closed: now }
  }
  if (!grips && step.grips && closed !== undefined && opened === undefined) {
    return { ...step, grips, opened: now }
  }
  return { ...step, grips }
}

export function handAt (step: Step, now: number): Hand {
  const time = reached(step, now)
  const next = Math.max(1, PROGRAM.findIndex(([at]) => at >= time))
  const [[t0, from], [t1, to]] = [PROGRAM[next - 1]!, PROGRAM[next]!]
  return { from, to, part: (time - t0) / (t1 - t0), holds: time >= CLOSED && time < OPENED }
}

/** Whether the hand still goes somewhere. */
export function goes (step: Step, now: number): boolean {
  return reached(step, now) < LASTS && !(step.failed && step.ended !== undefined && now > step.ended)
}
