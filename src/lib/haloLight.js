// Lumière du ruban sur le support (mur ou plafond), pour le rendu temps réel de la vue 3D.
// Le ruban, collé au fond du creux du U, éclaire le support à quelques centimètres. On calcule
// l'éclairement exact qu'il y produit : source rectangulaire lambertienne parallèle au support,
// et rayons arrêtés par les bords du U (seuls passent ceux qui sortent par l'ouverture du dos).
// C'est ce qui donne un halo serré, très lumineux au ras du panneau puis qui s'éteint en quelques
// centimètres (d'autant plus loin que le panneau est décollé), et une lumière plus forte derrière
// le motif près des bords que vers le centre.
// Les rebonds (le support éclairé renvoie la lumière sur le dos du panneau, qui la renvoie à son tour)
// sont calculés à part, par tracé de photons (bounceField), et s'ajoutent à cette lumière directe.
// Mêmes formules dans le shader de la vue 3D (supportGlowMaterial) et dans les tests.
//
// Repère du panneau : support en z = 0, panneau vu de face, origine au centre, x vers la droite,
// y vers le haut, mètres.

// ∫0^X ∫0^Y du dv / (1 + u² + v²)² : un coin de rectangle à l'aplomb du point éclairé, en unités
// de la hauteur de la source
export function cornerFactor(X, Y) {
  const sx = Math.sqrt(1 + X * X)
  const sy = Math.sqrt(1 + Y * Y)
  return 0.5 * ((X / sx) * Math.atan(Y / sx) + (Y / sy) * Math.atan(X / sy))
}

// ∫∫ h² / r⁴ dA sur le rectangle [x0, x1] × [y0, y1] (coordonnées relatives au point éclairé),
// source à la hauteur h : l'éclairement vaut la luminance de la source multipliée par ce facteur.
// Plan entier : π (une source lambertienne infinie éclaire à π × sa luminance).
export function rectFactor(x0, x1, y0, y1, h) {
  if (x1 <= x0 || y1 <= y0) return 0
  const a0 = x0 / h
  const a1 = x1 / h
  const b0 = y0 / h
  const b1 = y1 / h
  return cornerFactor(a1, b1) - cornerFactor(a0, b1) - cornerFactor(a1, b0) + cornerFactor(a0, b0)
}

// Partie du plan de la source (hauteur h) que voit un point du support : un rayon venant du creux
// doit traverser le plan du dos du U (z = gap) dans l'ouverture entre les bords intérieurs.
// Le rayon y passe à la fraction t = (h - gap) / h du trajet ; la condition sur la source est un
// rectangle (une condition par axe).
export function visibleRegion(px, py, { halfW, halfH, rim, gap }, h) {
  const t = (h - gap) / h
  const k = h / gap
  const ox = halfW - rim
  const oy = halfH - rim
  return {
    x0: (-ox - t * px) * k,
    x1: (ox - t * px) * k,
    y0: (-oy - t * py) * k,
    y1: (oy - t * py) * k,
  }
}

// Éclairement d'un point du support par une liste de rectangles lumineux
// [{ x0, x1, y0, y1, h, L }] (bords du U compris). Renvoie l'éclairement (même unité que L × 1).
export function supportIrradiance(px, py, geo, emitters) {
  let e = 0
  for (const r of emitters) {
    const v = visibleRegion(px, py, geo, r.h)
    const x0 = Math.max(r.x0, v.x0) - px
    const x1 = Math.min(r.x1, v.x1) - px
    const y0 = Math.max(r.y0, v.y0) - py
    const y1 = Math.min(r.y1, v.y1) - py
    e += r.L * rectFactor(x0, x1, y0, y1, r.h)
  }
  return e
}

// Couleur sRGB (#rrggbb) en lumière linéaire [r, v, b]
export function linearRGB(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16)
  const lin = c => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]
}

// Réflectance d'une couleur sRGB (#rrggbb) : luminance relative de la couleur en lumière linéaire
export function albedoOf(hex) {
  const [r, g, b] = linearRGB(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// Surface d'une matière pour le calcul des rebonds (cavitySim) : sa couleur renvoie la lumière en diffus,
// et une matière brillante (acrylique) ajoute le reflet de Fresnel de sa surface (indice 1,49)
export function surfaceOf(hex, glossy = false) {
  return { diffuse: albedoOf(hex), tint: linearRGB(hex), index: glossy ? 1.49 : 0, mirror: 0 }
}

// Largeur du halo direct autour du panneau (m) : distance au bord où l'éclairement du support tombe
// sous `floor` (5 %) de sa valeur au ras du bord, le long d'un grand côté.
// Géométrie (m) : gap = déport (support → dos du U), rim = épaisseur des bords, rimDepth = profondeur du
// creux, stripW / stripH = section du ruban, emitW = largeur des LED.
export function directHaloReach({ gap, rim, rimDepth, stripW, stripH, emitW }, floor = 0.05) {
  const halfH = 0.5
  const geo = { halfW: 1, halfH, rim, gap }
  const h = gap + rimDepth - Math.min(stripH, rimDepth - 0.001)
  const cy = halfH - rim - stripW / 2
  const emit = [{ x0: -0.9, x1: 0.9, y0: cy - emitW / 2, y1: cy + emitW / 2, h, L: 1 }]
  const atEdge = supportIrradiance(0, halfH + 0.0005, geo, emit)
  let reach = 0
  for (let d = 0.0005; d < 0.3; d += 0.0005) {
    if (supportIrradiance(0, halfH + d, geo, emit) >= atEdge * floor) reach = d
    else break
  }
  return reach
}

// Lumière reçue par la zone du motif (moyenne sur le centre du panneau, la moitié de sa largeur et de sa
// hauteur), rapportée à celle de la zone la plus claire, sous le ruban. Mesures en m.
// bounce (facultatif) : lumière des rebonds aux mêmes endroits, { center, under } (bounceStats), qui
// s'ajoute à la lumière directe ; sans elle, lumière directe seule.
export function motifLightRatio({ width, height, gap, rim, rimDepth, stripW, stripH, emitW }, bounce = null) {
  const h = gap + rimDepth - Math.min(stripH, rimDepth - 0.001)
  const geo = { halfW: width / 2, halfH: height / 2, rim, gap }
  const cx = width / 2 - rim - stripW / 2
  const cy = height / 2 - rim - stripW / 2
  const e = emitW / 2
  const emitters = [
    { x0: -cx, x1: cx, y0: cy - e, y1: cy + e, h, L: 1 },
    { x0: -cx, x1: cx, y0: -cy - e, y1: -cy + e, h, L: 1 },
    { x0: cx - e, x1: cx + e, y0: -cy + e, y1: cy - e, h, L: 1 },
    { x0: -cx - e, x1: -cx + e, y0: -cy + e, y1: cy - e, h, L: 1 },
  ]
  const under = supportIrradiance(0, cy, geo, emitters) + (bounce?.under ?? 0)
  let sum = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) sum += supportIrradiance((i / 4 - 0.5) * 0.5 * width, (j / 4 - 0.5) * 0.5 * height, geo, emitters)
  }
  return (sum / 25 + (bounce?.center ?? 0)) / under
}

// Adaptation de l'œil, le soir : dans une pièce sombre, l'œil s'habitue à la lumière du motif. Sur un grand
// panneau à dos sombre, le motif reçoit bien moins de lumière que les bords : l'exposition s'allonge un peu
// (adaptation partielle, exposant 0,6), au-delà de la lumière du format M à dos noir avec 30 mm de déport
// (lumière directe), sans dépasser ×2 : au-delà, la pièce éclairée par sa lampe paraîtrait en plein jour et
// le halo blanchirait. Un dos blanc, qui éclaire le centre, n'en demande presque jamais.
// Le rapport entre les bords et le centre reste celui de la physique ; seule l'exposition change.
const REFERENCE_RATIO = motifLightRatio({ width: 0.6, height: 0.3, gap: 0.03, rim: 0.004, rimDepth: 0.016, stripW: 0.0145, stripH: 0.006, emitW: 0.0087 })
export const MAX_ADAPTATION = 2
export function nightAdaptation(ratio) {
  if (!(ratio > 0)) return 1
  return Math.min(MAX_ADAPTATION, Math.max(1, (REFERENCE_RATIO / ratio) ** 0.6))
}

// Même adaptation devant un support sombre : un mur foncé renvoie bien moins la lumière du ruban qu'un mur clair,
// et l'œil s'habitue à une pièce plus sombre. Partielle (racine carrée du rapport) et bornée : le panneau reste
// moins lumineux que sur un mur clair, comme en vrai. albedo : part de lumière renvoyée par le support (0 → 1).
const LIGHT_WALL_ALBEDO = 0.6
export const MAX_WALL_ADAPTATION = 1.9
export function wallAdaptation(albedo) {
  if (!(albedo > 0)) return MAX_WALL_ADAPTATION
  return Math.min(MAX_WALL_ADAPTATION, Math.max(1, Math.sqrt(LIGHT_WALL_ALBEDO / albedo)))
}
