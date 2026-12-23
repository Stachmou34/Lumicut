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

// Nom d'un panneau commandé, pour la page, les emails et l'admin
export function panelLabel(item) {
  return `${item.motifName ?? 'Panneau'} ${item.width}×${item.height} cm`
}

// Une déclaration de rétractation (colonne orders.withdrawals) :
// { id, name, email, receivedAt, lines: [{ index, quantity, label, unitPrice }], status, deadline, late,
//   acknowledgedAt (accusé de réception envoyé), handledAt (dossier clos par l'atelier) }

// Panneaux de la commande, avec ce qui peut encore être rétracté
export function withdrawalLines(order) {
  const withdrawn = {}
  for (const w of order.withdrawals ?? []) {
    for (const l of w.lines) withdrawn[l.index] = (withdrawn[l.index] ?? 0) + l.quantity
  }
  return (order.items ?? []).map((item, index) => {
    const quantity = item.quantity ?? 1
    return {
      index,
      label: panelLabel(item),
      quantity,
      unitPrice: Number(item.unitPrice ?? 0),
      personalised: isPersonalised(item.design),
      remaining: quantity - (withdrawn[index] ?? 0),
    }
  })
}

// Montant à rembourser pour une déclaration : ses panneaux, et la livraison quand elle solde toute la commande
export function refundAmount(order, withdrawal) {
  const panels = withdrawal.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0)
  const isLast = order.withdrawals?.at(-1)?.id === withdrawal.id
  const everything = isLast && withdrawalLines(order).every(l => l.remaining === 0)
  return Math.round((panels + (everything ? Number(order.shipping_cost ?? 0) : 0)) * 100) / 100
}

export function openWithdrawals(order) {
  return (order.withdrawals ?? []).filter(w => !w.handledAt)
}

// ── Fin du délai ──
// Les jours sont des textes « 2026-12-23 », à l'heure de Paris : ni fuseau du serveur, ni changement d'heure.
const DAY_MS = 86400000
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

export function parisDay(date) {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date))
}

export function formatDay(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
}

export function formatDateTime(date) {
  return new Date(date).toLocaleString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris',
  })
}

// Dimanche de Pâques (calcul grégorien de Meeus)
function easter(year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const g = Math.floor((8 * b + 13) / 25)
  const h = (19 * a + b - d - g + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return `${year}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`
}

const FIXED_HOLIDAYS = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25']

function isWorkingDay(day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  if (weekday === 0 || weekday === 6 || FIXED_HOLIDAYS.includes(day.slice(5))) return false
  const sunday = easter(Number(day.slice(0, 4)))
  return ![1, 39, 50].some(n => addDays(sunday, n) === day) // lundi de Pâques, Ascension, lundi de Pentecôte
}

// Dernier jour pour se rétracter : 14 jours après la réception, repoussé au premier jour ouvrable si ce jour
// est un samedi, un dimanche ou férié (article L221-19). null : pas encore livrée.
export function withdrawalDeadline(order) {
  const delivered = (order.status_history ?? []).filter(h => h.status === 'delivered').at(-1)
  if (order.status !== 'delivered' || !delivered) return null
  let day = addDays(parisDay(delivered.timestamp), WITHDRAWAL_DAYS)
  while (!isWorkingDay(day)) day = addDays(day, 1)
  return day
}

// Remboursement dû au plus tard 14 jours après la déclaration
export function refundDeadline(withdrawal) {
  return addDays(parisDay(withdrawal.receivedAt), WITHDRAWAL_DAYS)
}
