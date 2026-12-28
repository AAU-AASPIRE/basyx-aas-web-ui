import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TableBoard from '../../src/pages/modules/Production/components/TableBoard.vue'
import { nearestTurn } from '../../src/pages/modules/Production/frames'
import { LAB_ROBOTS } from '../../src/pages/modules/Production/robots'
import { poseAt } from '../../src/pages/modules/Production/story/story'

describe('A shuttle\'s turn', () => {
  it('goes the short way round where readings jump between 180 and -180', () => {
    expect(nearestTurn(180, -179)).toBe(181)
    expect(nearestTurn(541, -179)).toBe(541)
    expect(nearestTurn(-90, 90)).toBe(90)
    expect(poseAt([[0, 60, 600, 180], [1, 60, 600, -178]], 0.5)[2]).toBe(181)
  })

  it('is drawn on the board without a jump, reading after reading', async () => {
    const at = (rz: number) => [{ id: 'PlanarShuttle1', number: 1, x: 60, y: 600, rz }]
    const wrapper = mount(TableBoard, { props: { geometry: { cells: [], columns: 3, rows: 4, pitch: 240, width: 720, height: 960, measured: true }, modules: [], shuttles: at(180) } })
    const drawn = () => Number(wrapper.find('.turn').attributes('style')!.match(/rotate\((-?[\d.]+)deg\)/)![1])
    const angles = [drawn()]
    for (const rz of [-180, 180, -179, 90, -90, -180, 179]) {
      await wrapper.setProps({ shuttles: at(rz) })
      angles.push(drawn())
      expect(((-angles.at(-1)! - rz) % 360 + 360) % 360).toBe(0) // still the angle read
      expect(Math.abs(angles.at(-1)! - angles.at(-2)!)).toBeLessThanOrEqual(180)
    }
    expect(angles.slice(0, 4)).toEqual([-180, -180, -180, -181])
  })
})

describe('The robots on the board', () => {
  it('have their nests, the lips to the outer edge, and the box for rejects beside them', () => {
    const wrapper = mount(TableBoard, { props: { geometry: { cells: [], columns: 3, rows: 4, pitch: 240, width: 720, height: 960, measured: true }, modules: [], robots: LAB_ROBOTS } })
    const stands = wrapper.findAll('.stand')
    expect(stands.map(stand => stand.find('title').text())).toEqual([
      'A nest of Loading, at S1', 'A nest of Loading, at W1', 'A nest of Unloading, at S3', 'A nest of Unloading, at E1', 'The box for rejects of Rejecting, at N3'])
    expect(stands[1]!.attributes('transform')).toContain('translate(-120, 840) rotate(90)')
    expect(wrapper.findAll('.stand-cup')).toHaveLength(100)
  })
})
