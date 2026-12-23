// Profil du panneau : une façade découpée au laser et des bords de même épaisseur (pliés dans la plaque) qui reviennent
// vers le mur, en U, sur 2 cm en tout. Le ruban LED, livré non posé, se colle au fond du creux,
// contre le bord. Fonctions pures, partagées par la vue 3D, l'éclairage et le fichier de découpe (computePieces).
import { getPanelMaterial } from './panelMaterials'

// Épaisseur totale du panneau, façade comprise (mm)
export const PANEL_DEPTH_MM = 20

// Cotes du U pour une matière (mm) : façade et bords de même épaisseur, creux au milieu
export function panelProfile(materialId) {
  const faceMm = Math.round(getPanelMaterial(materialId).thickness * 10000) / 10
  return { depthMm: PANEL_DEPTH_MM, faceMm, rimMm: faceMm, hollowMm: PANEL_DEPTH_MM - faceMm }
}

// Les bords du U sont-ils pliés dans la plaque de la façade ? Oui pour l'acrylique, qui se plie à chaud.
// Le contreplaqué et le MDF ne se plient pas à chaud : leurs bords sont des bandes séparées.
export function isFolded(materialId) {
  return String(materialId).startsWith('acrylic')
}
