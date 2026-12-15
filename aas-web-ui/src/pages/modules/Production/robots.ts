/** The lab's KUKA robots, each on a plate at a corner of the table underneath the planar table (the user,
 * 15 Dec 2026): KUKA1, the infeed (loading), in the bottom left corner; KUKA4, the outfeed (unloading), in
 * the bottom right corner. KUKA5 (172.20.100.16, a KR4 R600) may become a scrapping robot later. Drawn
 * from above as white KUKAs. ``ip``: its controller, where the C3 Bridge answers. */
export type Corner = 'southwest' | 'southeast' | 'northwest' | 'northeast'
export interface Robot { id: string, name: string, role: string, corner: Corner, model: string, ip: string }

export const LAB_ROBOTS: Robot[] = [
  { id: 'kuka1', name: 'KUKA1', role: 'Infeed', corner: 'southwest', model: 'KUKA KR3 R540', ip: '172.20.100.15' },
  { id: 'kuka4', name: 'KUKA4', role: 'Outfeed', corner: 'southeast', model: 'KUKA KR3 R540', ip: '172.20.100.14' },
]

export const CORNER_NAMES: Record<Corner, string> = { southwest: 'bottom left', southeast: 'bottom right', northwest: 'top left', northeast: 'top right' }
