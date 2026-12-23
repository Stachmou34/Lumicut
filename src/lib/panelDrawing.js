import { textAnchor, textSizes } from './panelLayout'

// Couleurs de la façade et de son bord, pour les aperçus à plat
export const MATERIAL_COLORS = {
  'acrylic-black':  { panel: '#0a0a0a', border: '#1a1a1a' },
  'acrylic-white':  { panel: '#f0f0f0', border: '#e0e0e0' },
  'acrylic-smoked': { panel: '#1a1a2e', border: '#16213e' },
  'birch-plywood':  { panel: '#c8a97a', border: '#b89060' },
  'mdf-black':      { panel: '#111111', border: '#222222' },
}

export function recolor(svg, color) {
  return svg.replace(/fill="black"/g, `fill="${color}"`).replace(/stroke="black"/g, `stroke="${color}"`)
}

// Contenu d'un SVG sans sa balise racine ni son fond blanc
function innerMarkup(svg) {
  return svg
    .replace(/<\/?svg[^>]*>/g, '')
    .replace(/<rect[^>]*fill="white"[^>]*\/>/g, '')
    .replace(/<!--[^>]*-->/g, '')
}

// Dessin à plat du panneau : cadre, motif placé et texte. Partagé par l'aperçu 2D du studio et la vignette du panier.
// design : réglages du studio ; motif : { svg, fullPanel } (voir resolveMotifSvg)
export function panelDrawing(design, motif) {
  const W = design.width || 60
  const H = design.height || 30
  const ratio = W / H
  // Repère : carré de 200 unités centré, étendu pour couvrir tout le panneau
  const vb = ratio >= 1
    ? { x: 100 - 100 * ratio, y: 0, w: 200 * ratio, h: 200 }
    : { x: 0, y: 100 - 100 / ratio, w: 200, h: 200 / ratio }
  // Motif pleine surface (en cm) → repère du carré
  const panelTransform = ratio >= 1
    ? `translate(${vb.x} 0) scale(${200 / H})`
    : `translate(0 ${vb.y}) scale(${200 / W})`
  // Motif centré : SVG imbriqué qui garde sa propre viewBox (icônes 24×24, 512×512…)
  const motifViewBox = motif.svg.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 200 200'
  const motifMarkup = motif.fullPanel
    ? `<g transform="${panelTransform}">${innerMarkup(motif.svg)}</g>`
    : `<svg x="0" y="0" width="200" height="200" viewBox="${motifViewBox}">${innerMarkup(motif.svg)}</svg>`

  const mirror = `scale(${design.motifMirrorH ? -1 : 1},${design.motifMirrorV ? -1 : 1})`
  // Un motif pleine surface ne se déplace pas : seuls les miroirs s'appliquent
  const motifTransform = motif.fullPanel
    ? `translate(100 100) ${mirror} translate(-100 -100)`
    : [
      `translate(${100 + (design.motifX ?? 0)}, ${100 + (design.motifY ?? 0)})`,
      `rotate(${design.motifRotation ?? 0})`,
      mirror,
      `scale(${(design.motifScale ?? 90) / 100})`,
      'translate(-100,-100)',
    ].join(' ')

  // Ancrage du texte (position prédéfinie ou libre) et rotation autour de ce point
  const anchor = textAnchor(design)
  const { main, sub } = textSizes(design)
  const common = {
    x: anchor.x,
    textAnchor: design.textAlign === 'left' ? 'start' : design.textAlign === 'right' ? 'end' : 'middle',
    dominantBaseline: 'middle',
    fontFamily: design.textFont,
  }
  return {
    vb,
    viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}`,
    motifMarkup,
    motifTransform,
    textTransform: `rotate(${design.textRotation || 0} ${anchor.x} ${anchor.y})`,
    mainText: { ...common, y: anchor.y, fontSize: main, letterSpacing: design.textLetterSpacing },
    subText: { ...common, y: anchor.y + main * 1.2, fontSize: sub, letterSpacing: design.textLetterSpacing * 0.5 },
  }
}
