// Fichiers de découpe d'un panneau, à partir des pièces de computePieces() : DXF et SVG, en millimètres réels.
// Calques, dans l'ordre de découpe : le motif et les trous d'abord, les contours en dernier (une pièce ne bouge pas
// tant qu'elle tient encore à la plaque). PLI-NE-PAS-DECOUPER : axes des plis de l'acrylique, un repère pour placer
// la plaque sur la plieuse, à désactiver dans le logiciel du laser. C'est le seul calque qui ne se découpe pas.
import { layoutPieces } from './computePieces'

export const FOLD_LAYER = 'PLI-NE-PAS-DECOUPER'

// aci : couleur du calque dans un DXF ; color : même couleur dans le SVG et l'aperçu
export const CUT_LAYERS = [
  { id: 'MOTIF', aci: 5, color: '#0000ff', label: 'Motif et texte' },
  { id: 'TROUS', aci: 1, color: '#ff0000', label: 'Trous de fixation' },
  { id: 'CONTOUR', aci: 7, color: '#000000', label: 'Contour des pièces' },
  { id: FOLD_LAYER, aci: 3, color: '#00a000', label: 'Axes des plis (ne pas découper)' },
]

// Traits à découper, calque par calque, sur une même planche
export function cutSheet(pieces, gapMm = 5) {
  const sheet = layoutPieces(pieces, gapMm)
  const entities = []
  const move = (ring, p) => ring.map(([x, y]) => [x + p.x, y + p.y])
  for (const p of sheet.pieces) {
    // Morceaux qui se détachent (intérieur d'un O…) : découpés avec le motif
    for (const ring of [...p.openings, ...p.islands.flatMap(i => [i.contour, ...i.openings])]) {
      entities.push({ layer: 'MOTIF', ring: move(ring, p) })
    }
    for (const c of p.circles) entities.push({ layer: 'TROUS', circle: { x: c.x + p.x, y: c.y + p.y, r: c.r } })
    entities.push({ layer: 'CONTOUR', ring: move(p.contour, p) })
    for (const line of p.folds) entities.push({ layer: FOLD_LAYER, line: move(line, p) })
  }
  const order = CUT_LAYERS.map(l => l.id)
  entities.sort((a, b) => order.indexOf(a.layer) - order.indexOf(b.layer))
  return { width: sheet.width, height: sheet.height, entities }
}

// Longueur totale de découpe (mm)
export function cutLength(entities) {
  return entities.reduce((sum, e) => {
    if (e.line) return sum
    if (e.circle) return sum + 2 * Math.PI * e.circle.r
    return sum + e.ring.reduce((s, [x, y], i) => {
      const [px, py] = e.ring[(i || e.ring.length) - 1]
      return s + Math.hypot(x - px, y - py)
    }, 0)
  }, 0)
}

const num = v => String(Math.round(v * 1e4) / 1e4)

// DXF R12 (AC1009), le format le plus largement lu (LightBurn, RDWorks, Inkscape, AutoCAD…).
// Ce format n'a pas de champ d'unité : le dessin est en millimètres, à choisir à l'ouverture si le logiciel le demande.
export function toDxf({ width, height, entities }) {
  const out = []
  const add = (code, value) => out.push(String(code), String(value))
  add(999, 'LumiCut - unites : millimetres')
  add(0, 'SECTION'); add(2, 'HEADER')
  add(9, '$ACADVER'); add(1, 'AC1009')
  add(9, '$EXTMIN'); add(10, 0); add(20, 0); add(30, 0)
  add(9, '$EXTMAX'); add(10, num(width)); add(20, num(height)); add(30, 0)
  add(0, 'ENDSEC')
  add(0, 'SECTION'); add(2, 'TABLES')
  add(0, 'TABLE'); add(2, 'LTYPE'); add(70, 1)
  add(0, 'LTYPE'); add(2, 'CONTINUOUS'); add(70, 0); add(3, 'Solid line'); add(72, 65); add(73, 0); add(40, 0)
  add(0, 'ENDTAB')
  add(0, 'TABLE'); add(2, 'LAYER'); add(70, CUT_LAYERS.length)
  for (const l of CUT_LAYERS) {
    add(0, 'LAYER'); add(2, l.id); add(70, 0); add(62, l.aci); add(6, 'CONTINUOUS')
  }
  add(0, 'ENDTAB')
  add(0, 'ENDSEC')
  add(0, 'SECTION'); add(2, 'ENTITIES')
  for (const e of entities) {
    if (e.circle) {
      add(0, 'CIRCLE'); add(8, e.layer)
      add(10, num(e.circle.x)); add(20, num(e.circle.y)); add(30, 0); add(40, num(e.circle.r))
      continue
    }
    if (e.line) {
      const [[x0, y0], [x1, y1]] = e.line
      add(0, 'LINE'); add(8, e.layer)
      add(10, num(x0)); add(20, num(y0)); add(30, 0); add(11, num(x1)); add(21, num(y1)); add(31, 0)
      continue
    }
    add(0, 'POLYLINE'); add(8, e.layer); add(66, 1)
    add(10, 0); add(20, 0); add(30, 0)
    add(70, 1) // tracé fermé
    for (const [x, y] of e.ring) {
      add(0, 'VERTEX'); add(8, e.layer); add(10, num(x)); add(20, num(y)); add(30, 0)
    }
    add(0, 'SEQEND'); add(8, e.layer)
  }
  add(0, 'ENDSEC')
  add(0, 'EOF')
  return `${out.join('\r\n')}\r\n`
}

// SVG aux dimensions réelles (largeur et hauteur en mm), un groupe par calque.
// strokeMm : épaisseur des traits affichés (sans effet sur la découpe).
export function toSvg({ width, height, entities }, { strokeMm = 0.1 } = {}) {
  const y = v => num(height - v)
  const groups = CUT_LAYERS.map(l => {
    const shapes = entities.filter(e => e.layer === l.id).map(e => (e.circle
      ? `<circle cx="${num(e.circle.x)}" cy="${y(e.circle.y)}" r="${num(e.circle.r)}"/>`
      : `<path d="M${(e.ring ?? e.line).map(p => `${num(p[0])} ${y(p[1])}`).join('L')}${e.ring ? 'Z' : ''}"/>`))
    return `<g id="${l.id}" stroke="${l.color}">${shapes.join('')}</g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}mm" height="${num(height)}mm" viewBox="0 0 ${num(width)} ${num(height)}" fill="none" stroke-width="${strokeMm}">${groups.join('')}</svg>`
}
