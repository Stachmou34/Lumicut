// Rebonds de la lumière dans le creux du U (bounceField), calculés en tâche de fond : la vue 3D reste
// fluide pendant le tracé des photons.
// Reçoit { id, request } (request : voir createBounceField) ; renvoie plusieurs fois
// { id, grid, tiles, photons, stats, done }, de plus en plus net : une première image après quelques
// dizaines de milliers de photons, puis par paquets qui doublent. Une nouvelle demande arrête la précédente.
import { createBounceField } from '../../../lib/bounceField.js'

// Photons tracés en tout, et durée maximale d'un calcul (téléphones plus lents)
const TARGET_PHOTONS = 3000000
const BUDGET_MS = 7000
const FIRST_CHUNK = 60000
const MAX_CHUNK = 600000

let current = 0

self.onmessage = event => {
  const { id, request } = event.data
  current = id
  let field
  try {
    field = createBounceField(request)
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) })
    return
  }
  const started = performance.now()
  let chunk = FIRST_CHUNK
  const step = () => {
    // Demande remplacée entre deux paquets : on s'arrête
    if (current !== id) return
    const res = field.step(chunk)
    const done = res.photons >= TARGET_PHOTONS || performance.now() - started > BUDGET_MS
    self.postMessage({ id, grid: res.grid, tiles: res.tiles, photons: res.photons, stats: res.stats, done }, res.tiles.map(t => t.buffer))
    if (done) return
    chunk = Math.min(MAX_CHUNK, chunk * 2)
    setTimeout(step, 0)
  }
  step()
}
