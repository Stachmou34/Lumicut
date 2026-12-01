import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'

// Rebonds de la lumière dans le creux, calculés en tâche de fond (bounceField.worker.js) et rangés dans
// une texture : un carreau par morceau de ruban, empilés en hauteur (RVB en demi-flottants, filtrage
// linéaire). Le shader de la lumière du ruban (supportGlowMaterial) y lit la lumière des rebonds.
// request : demande pour createBounceField ; key : ce qui la distingue (nouveau calcul seulement quand
// elle change, après un court délai pendant les réglages). Renvoie un objet { texture, tiles, nx, ny }
// mis à jour sur place ; onStats(stats) reçoit les moyennes utiles à l'exposition (première image et
// calcul terminé). Sans worker (navigateur ancien) : pas de rebonds, la lumière directe reste.

// Délai avant de relancer le calcul pendant un réglage (glisser, curseur)
const SETTLE_MS = 250

function upload(state, { grid, tiles }) {
  const { nx, ny } = grid
  const count = tiles.length
  if (!count) return
  const size = nx * ny
  const data = new Uint16Array(size * count * 4)
  const half = THREE.DataUtils.toHalfFloat
  for (let k = 0; k < count; k++) {
    const t = tiles[k]
    for (let c = 0; c < size; c++) {
      const o = (k * size + c) * 4
      data[o] = half(t[c * 3])
      data[o + 1] = half(t[c * 3 + 1])
      data[o + 2] = half(t[c * 3 + 2])
    }
  }
  if (state.texture && state.nx === nx && state.ny === ny && state.tiles === count) {
    state.texture.image.data = data
    state.texture.needsUpdate = true
    return
  }
  state.texture?.dispose()
  const texture = new THREE.DataTexture(data, nx, ny * count, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  state.texture = texture
  state.nx = nx
  state.ny = ny
  state.tiles = count
}

export function useBounceField(request, key, onStats) {
  const invalidate = useThree(s => s.invalidate)
  const state = useRef({ texture: null, tiles: 0, nx: 0, ny: 0 }).current
  const worker = useRef(null)
  const job = useRef(0)
  const latest = useRef(request)
  latest.current = request
  const statsTo = useRef(onStats)
  statsTo.current = onStats

  // Worker créé une fois, arrêté au démontage (avec la texture)
  useEffect(() => {
    let w = null
    try {
      w = new Worker(new URL('./bounceField.worker.js', import.meta.url), { type: 'module' })
    } catch (err) {
      console.warn('Rebonds de la lumière indisponibles :', err)
      return undefined
    }
    worker.current = w
    // Dernier calcul dont la première image a été signalée
    let reported = 0
    w.onmessage = ({ data }) => {
      if (data.id !== job.current) return
      if (data.error) {
        console.warn('Rebonds de la lumière :', data.error)
        return
      }
      upload(state, data)
      invalidate()
      if (data.id !== reported || data.done) {
        reported = data.id
        statsTo.current?.(data.stats)
      }
    }
    return () => {
      w.terminate()
      worker.current = null
      state.texture?.dispose()
      state.texture = null
      state.tiles = 0
    }
  }, [invalidate, state])

  // Nouvelle demande quand la géométrie, les matières ou le motif changent
  useEffect(() => {
    if (!key) return undefined
    const timer = setTimeout(() => {
      if (!worker.current) return
      job.current += 1
      worker.current.postMessage({ id: job.current, request: latest.current })
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [key])

  return state
}
