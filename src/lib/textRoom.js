import { panelExtents, textAnchor, measureTextBlock } from './panelLayout'
import { SCALE_LIMITS } from './panelEditing'

// Écart entre le motif et le texte (unités du repère 200)
const GAP = 6

// Place du motif au-dessus (ou au-dessous) du texte : la plus grande échelle qui tient entre la bande
// du ruban et le texte, centrée dans cet espace. base : échelle à ne pas dépasser.
// Renvoie null s'il n'y a rien à faire (pas de texte, texte au centre, ou plus assez de place).
export function motifBesideText(design, base, bandMm) {
  const block = measureTextBlock(design)
  if (!block || design.fullPanel || design.textPosition === 'center') return null
  const e = panelExtents(design.width, design.height)
  const inset = bandMm / 10 / e.unitCm
  const { y } = textAnchor(design)
  const top = design.textPosition === 'top' ? y + block.bottom + GAP : e.y0 + inset
  const bottom = design.textPosition === 'top' ? e.y1 - inset : y + block.top - GAP
  // Le motif occupe un carré de 200 unités à 100 %
  const scale = Math.floor(Math.min(base, (bottom - top) / 2))
  if (scale < SCALE_LIMITS.motif[0]) return null
  return { motifScale: scale, motifY: Math.round((top + bottom) / 2 - 100) }
}
