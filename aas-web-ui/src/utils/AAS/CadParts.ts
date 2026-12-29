// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { Material, Mesh, Object3D } from 'three'

/** A named part of a 3D model: a glTF node whose extras say so ({part, label, cover}), with the name its asset has in the bill of
 * materials (HierarchicalStructures) and, for a cover, that it hides what is inside. */
export interface CadPart {
  name: string
  label: string
  cover: boolean
  /** The part it belongs to, empty for a part of the whole. */
  of: string
}

const FADED = 0.1

/** The parts of a loaded model, and what of it is seen: everything, what is behind its covers, or one part of it. */
export function useCadParts (model: Object3D) {
  const parts: CadPart[] = []
  const meshes: { mesh: Mesh, names: string[], cover: boolean, solid: Material | Material[] }[] = []
  const faded = new Map<Material, Material>()

  function walk (object: Object3D, names: string[], cover: boolean): void {
    const said = object.userData
    if (typeof said.part === 'string' && said.part) {
      parts.push({ name: said.part, label: String(said.label || said.part), cover: said.cover === true, of: names.at(-1) ?? '' })
      names = [...names, said.part]
      cover = cover || said.cover === true
    }
    if ((object as Mesh).isMesh) {
      meshes.push({ mesh: object as Mesh, names, cover, solid: (object as Mesh).material })
    }
    for (const child of object.children) {
      walk(child, names, cover)
    }
  }
  walk(model, [], false)

  function fade (material: Material): Material {
    let copy = faded.get(material)
    if (!copy) {
      copy = material.clone()
      copy.transparent = true
      copy.opacity = Math.min(material.opacity, FADED)
      copy.depthWrite = false
      faded.set(material, copy)
    }
    return copy
  }

  /** ``inside``: the covers are looked through. ``part``: all but this part is, wherever it is; nothing where the model has none so named. */
  function show (inside: boolean, part = ''): void {
    const named = part !== '' && meshes.some(item => item.names.includes(part))
    for (const { mesh, names, cover, solid } of meshes) {
      const through = named ? !names.includes(part) : inside && cover
      mesh.material = through ? (Array.isArray(solid) ? solid.map(material => fade(material)) : fade(solid)) : solid
    }
  }

  function dispose (): void {
    show(false) // the model's own materials are disposed with it
    for (const material of faded.values()) {
      material.dispose()
    }
  }

  return { parts, show, dispose }
}
