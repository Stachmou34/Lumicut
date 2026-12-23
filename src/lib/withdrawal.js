// Droit de rétractation (14 jours après la réception). Code commun au site et aux emails du serveur.
// Seuls les panneaux personnalisés y échappent (article L221-28, 3° du Code de la consommation), et cette
// exception s'interprète strictement : choisir un motif du catalogue, un format S à XL, une matière ou un
// éclairage proposés par la boutique ne personnalise pas le panneau.
export const WITHDRAWAL_DAYS = 14

const filled = v => typeof v === 'string' && v.trim() !== ''

// design : réglages du studio (panneau vérifié par le serveur ou article du panier)
export function isPersonalised(design) {
  if (!design) return false
  return design.sizePreset === 'custom'
    || (design.showText === true && (filled(design.textContent) || filled(design.textSecondary)))
    || filled(design.engraving)
    || design.motifId === 'ai-generated' // dessin importé ou choisi en ligne, hors du catalogue
    || design.motifId === 'generated' // motif créé avec les réglages du client
}
