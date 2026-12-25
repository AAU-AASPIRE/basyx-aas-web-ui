/** Where a robot's hand is in its step on the real line while nobody tells its joints, as for one that modpy simulates: it goes through its
 * module's program (aseptic-line, ``cell/modules/python``) in the time that the step takes. Calculated, not measured. */

export type Stop = 'rest' | 'over from' | 'from' | 'over to' | 'to'
/** ``part`` of the way ``from`` one stop ``to`` the next; whether the gripper holds the vial. */
export interface Hand { from: Stop, to: Stop, part: number, holds: boolean }
/** Times in seconds of one clock. ``length``: what such a step takes; ``failed``: it did not succeed, or nobody knows. */
export interface Step { began: number, length: number, ended?: number, failed?: boolean }

/** Open, to where the vial is, close, to where it goes, open, home: when the hand is where, s, with modpy's times for the robot and the gripper. */
const PROGRAM: [number, Stop][] = [
  [0, 'rest'], [0.5, 'rest'], [2.5, 'over from'], [3.5, 'from'], [4, 'from'], [4.7, 'over from'],
  [6.2, 'over to'], [7, 'to'], [7.5, 'to'], [8.1, 'over to'], [9.5, 'rest'],
]
export const LASTS = PROGRAM.at(-1)![0]
const [CLOSED, OPENED] = [3.75, 7.25]
/** Seconds of the program in one after the step has ended sooner than such a step does. */
const HURRY = 4

/** How far in the program: a step that failed leaves the hand where it was. */
function reached ({ began, length, ended, failed }: Step, now: number): number {
  const ran = (Math.min(now, ended ?? now) - began) * LASTS / length
  const since = ended === undefined || failed ? 0 : Math.max(0, now - ended)
  return Math.min(LASTS, Math.max(0, ran + since * HURRY))
}

export function handAt (step: Step, now: number): Hand {
  const time = reached(step, now)
  const next = Math.max(1, PROGRAM.findIndex(([at]) => at >= time))
  const [[t0, from], [t1, to]] = [PROGRAM[next - 1]!, PROGRAM[next]!]
  return { from, to, part: (time - t0) / (t1 - t0), holds: time > CLOSED && time < OPENED }
}

/** Whether the hand still goes somewhere. */
export function goes (step: Step, now: number): boolean {
  return reached(step, now) < LASTS && !(step.failed && step.ended !== undefined && now > step.ended)
}
