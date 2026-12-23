// Tracé vectoriel des découpes d'un panneau, à partir du masque de découpe (lib/cutMask.js).
// Le masque est l'image exacte de ce que le client voit : motif dans son style, texte dans sa police, positions,
// rotations, chevauchements (motif et texte qui se touchent ne font plus qu'une découpe). On le dessine en très
// haute définition et on suit la limite entre matière et découpe, entre les pixels (courbe de niveau) :
// la précision est bien meilleure que la taille d'un pixel, et meilleure que le trait du laser.
import { contours } from 'd3-contour'
import { buildCutMask } from './cutMask'

// Finesse du masque : 0,15 mm par pixel (tracé juste à 0,03 mm près), plafonnée pour tenir en mémoire sur les très grands formats
export const TRACE_MM_PER_PX = 0.15
const MAX_PX = 7500
// Écart maximal entre le tracé suivi et le tracé simplifié (mm)
export const SIMPLIFY_MM = 0.02

// Simplification de Douglas-Peucker d'un tracé fermé [[x, y], …] (premier point non répété)
export function simplifyRing(ring, tolerance = SIMPLIFY_MM) {
  const n = ring.length
  if (n < 5) return ring
  // Deux points de départ éloignés : le premier et le plus loin de lui
  let far = 0
  let best = -1
  for (let i = 1; i < n; i++) {
    const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2
    if (d > best) { best = d; far = i }
  }
  const keep = new Uint8Array(n + 1)
  keep[0] = keep[far] = keep[n] = 1
  const at = i => ring[i % n]
  const stack = [[0, far], [far, n]]
  const t2 = tolerance * tolerance
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = at(a)
    const [bx, by] = at(b)
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    let max = t2
    let index = -1
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i]
      // Distance au segment (et non à la droite) : un aller-retour n'est pas écrasé
      const t = len2 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
      const d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
      if (d > max) { max = d; index = i }
    }
    if (index > 0) {
      keep[index] = 1
      stack.push([a, index], [index, b])
    }
  }
  return ring.filter((_, i) => keep[i])
}

// Contours d'une grille « part découpée » (0 : matière, 255 : découpe) : tracés fermés en mm, y vers le haut,
// origine au coin bas gauche. À lire en règle pair-impair (un tracé dans un autre est de la matière).
export function traceGrid(values, w, h, mmPerPx) {
  const { coordinates } = contours().size([w, h]).contour(values, 127.5)
  const rings = []
  for (const polygon of coordinates) {
    for (const ring of polygon) {
      const points = ring.slice(0, -1).map(([x, y]) => [x * mmPerPx, (h - y) * mmPerPx])
      const simple = simplifyRing(points)
      if (simple.length >= 3) rings.push(simple)
    }
  }
  return rings
}

// Découpes d'un design (motif et texte, sans les trous de fixation, tracés à part en vrais cercles)
export async function traceOpenings(design) {
  const longMm = Math.max(design.width, design.height) * 10
  const maxPx = Math.min(MAX_PX, Math.round(longMm / TRACE_MM_PER_PX))
  const canvas = await buildCutMask({ ...design, holes: [] }, maxPx)
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  const values = new Uint8Array(w * h)
  // Lecture par bandes : l'image entière en couleurs prendrait trop de mémoire
  const ROWS = 256
  for (let y = 0; y < h; y += ROWS) {
    const rows = Math.min(ROWS, h - y)
    const { data } = ctx.getImageData(0, y, w, rows)
    for (let i = 0; i < w * rows; i++) values[y * w + i] = 255 - data[i * 4]
  }
  // Le canvas est rendu tout de suite (plus de 100 Mo en XL)
  canvas.width = canvas.height = 0
  return traceGrid(values, w, h, (design.width * 10) / w)
}
