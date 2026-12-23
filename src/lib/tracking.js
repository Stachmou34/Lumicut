// Suivi du colis : transporteurs proposés à l'expédition et lien de suivi envoyé au client. Fonctions pures.
// Transporteur absent de la liste : « Autre », avec son nom et le lien de suivi à coller.
const enc = encodeURIComponent

export const OTHER_CARRIER = 'other'
export const CARRIERS = [
  { id: 'colissimo', label: 'Colissimo', url: n => `https://www.laposte.fr/outils/suivre-vos-envois?code=${enc(n)}` },
  { id: 'chronopost', label: 'Chronopost', url: n => `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${enc(n)}` },
  {
    id: 'mondial-relay', label: 'Mondial Relay',
    // Mondial Relay demande aussi le code postal du destinataire
    url: (n, postalCode) => `https://www.mondialrelay.fr/suivi-de-colis?numeroExpedition=${enc(n)}${postalCode ? `&codePostal=${enc(postalCode)}` : ''}`,
  },
  { id: 'dpd', label: 'DPD', url: n => `https://trace.dpd.fr/fr/trace/${enc(n)}` },
  { id: 'gls', label: 'GLS', url: n => `https://gls-group.eu/FR/fr/suivi-colis?match=${enc(n)}` },
  { id: 'ups', label: 'UPS', url: n => `https://www.ups.com/track?loc=fr_FR&tracknum=${enc(n)}` },
  { id: OTHER_CARRIER, label: 'Autre transporteur', url: null },
]

function webLink(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}

/**
 * Saisie de l'expédition → suivi à enregistrer avec la commande.
 * form : { carrierId, number, otherName, otherUrl } ; postalCode : code postal du client.
 * Renvoie { tracking: { carrierId, carrier, number, url } } ou { error }.
 */
export function buildTracking({ carrierId, number = '', otherName = '', otherUrl = '' }, postalCode = '') {
  const carrier = CARRIERS.find(c => c.id === carrierId)
  if (!carrier) return { error: 'Choisissez le transporteur.' }
  // Les numéros sont souvent imprimés par groupes de chiffres : les espaces n'en font pas partie
  const clean = number.replace(/\s+/g, '').toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9-]{5,39}$/.test(clean)) {
    return { error: 'Numéro de suivi : 6 à 40 lettres ou chiffres.' }
  }
  if (carrier.id !== OTHER_CARRIER) {
    return { tracking: { carrierId, carrier: carrier.label, number: clean, url: carrier.url(clean, String(postalCode ?? '').trim()) } }
  }
  const name = otherName.trim().slice(0, 60)
  if (!name) return { error: 'Indiquez le nom du transporteur.' }
  const url = otherUrl.trim() ? webLink(otherUrl.trim()) : null
  if (otherUrl.trim() && !url) return { error: 'Le lien de suivi doit commencer par https://' }
  return { tracking: { carrierId, carrier: name, number: clean, url } }
}
