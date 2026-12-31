import * as THREE from 'three'

/** What both who refill the modules are made of and carry. */

export const paint = (color: string, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
export function solid (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0): THREE.Mesh {
  const object = new THREE.Mesh(geometry, material)
  object.position.set(x, y, z)
  object.castShadow = true
  object.receiveShadow = true
  return object
}
export function joint (x: number, y: number, z: number, ...objects: THREE.Object3D[]): THREE.Group {
  const object = new THREE.Group()
  object.position.set(x, y, z)
  if (objects.length > 0) {
    object.add(...objects)
  }
  return object
}

/** The box: long along x, open above, with a handle over it; its origin is the middle of its bottom. */
export const BOX = { long: 0.26, deep: 0.17, high: 0.1, /** The handle's height. */ handle: 0.15 }
export interface Supplies { object: THREE.Group, fill: (full: boolean) => void }

/** A box of stoppers or caps. */
export function createSupplies (): Supplies {
  const { long, deep, high, handle } = BOX
  const [wall, steel, rubber] = [paint('#1f827c', 0.5), paint('#c5cbcf', 0.3, 0.8), paint('#6d6262', 0.8)]
  const thick = 0.004
  const object = joint(0, 0, 0,
    solid(new THREE.BoxGeometry(long, thick, deep), wall, 0, thick / 2, 0),
    ...[-1, 1].flatMap(side => [
      solid(new THREE.BoxGeometry(long, high, thick), wall, 0, high / 2, side * (deep - thick) / 2),
      solid(new THREE.BoxGeometry(thick, high, deep - 2 * thick), wall, side * (long - thick) / 2, high / 2, 0),
      solid(new THREE.BoxGeometry(long + 0.012, 0.006, 0.01), wall, 0, high - 0.003, side * (deep / 2 + 0.001)),
      solid(new THREE.BoxGeometry(0.004, handle - high + 0.045, 0.018), steel, side * (long / 2 - 0.007), (handle + high - 0.045) / 2, 0),
    ]),
    solid(new THREE.BoxGeometry(long - 0.01, 0.012, 0.018), steel, 0, handle, 0),
  )
  // A heap of them, always the same one.
  const pieces = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0075, 0.0065, 0.011, 12), rubber, 190)
  const [at, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)]
  const chance = (i: number) => (Math.sin(i * 127.1) * 43_758.5453) % 1 / 2 + 0.5
  for (let i = 0; i < pieces.count; i++) {
    const [x, z] = [(chance(i) - 0.5) * (long - 0.03), (chance(i + 500) - 0.5) * (deep - 0.03)]
    at.set(x, 0.062 + 0.022 * Math.cos(x / long * 3) * Math.cos(z / deep * 3) + 0.006 * chance(i + 900), z)
    turn.setFromEuler(new THREE.Euler(chance(i + 1300) * 3, 0, chance(i + 1700) * 3))
    pieces.setMatrixAt(i, new THREE.Matrix4().compose(at, turn, size))
  }
  pieces.castShadow = true
  const bed = solid(new THREE.BoxGeometry(long - 2 * thick, 0.058, deep - 2 * thick), rubber, 0, 0.03, 0)
  object.add(pieces, bed)
  return {
    object,
    fill: full => {
      pieces.visible = full
      bed.visible = full
    },
  }
}
