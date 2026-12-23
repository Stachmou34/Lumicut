// Calculs de la vue d'ensemble de l'admin, à partir des commandes. Fonctions pures.
import { SIZE_PRESETS } from './sizes'

// Commandes encaissées : ni en attente de paiement, ni refusées, ni annulées ou remboursées
const PAID_STATUSES = ['paid', 'in_production', 'shipped', 'delivered']
export function isPaidOrder(order) {
  return PAID_STATUSES.includes(order.status)
}

// Jour d'une date à l'heure locale (« 2026-12-23 ») : une commande de 0 h 30 compte pour ce jour-là, pas la veille
export function dayKey(date) {
  const d = new Date(date)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Format d'une commande : S, M, L, XL ou « Sur mesure ». Les commandes de la boutique notent « 60×30 cm »,
// les plus anciennes directement « M ».
export const CUSTOM_SIZE = 'Sur mesure'
export function orderSize(config) {
  const size = String(config?.size ?? '')
  const [w, h] = size.split('×').map(parseFloat)
  const preset = SIZE_PRESETS.find(p => p.id === size || (p.width === w && p.height === h))
  return preset?.id ?? (size ? CUSTOM_SIZE : null)
}

const DAY_MS = 86400000
const total = orders => Math.round(orders.reduce((s, o) => s + Number(o.price_ttc ?? 0), 0) * 100) / 100

// Date de dernière livraison notée dans l'historique (null si la commande n'a jamais été livrée)
function deliveredAt(order) {
  const entry = (order.status_history ?? []).filter(h => h.status === 'delivered').at(-1)
  return entry ? new Date(entry.timestamp) : null
}

export function dashboardKpis(orders, now = new Date()) {
  const paid = orders.filter(isPaidOrder)
  const today = dayKey(now)
  const ofDay = paid.filter(o => dayKey(o.created_at) === today)
  const ofMonth = paid.filter(o => dayKey(o.created_at).slice(0, 7) === today.slice(0, 7))
  const lastWeek = paid.filter(o => new Date(o.created_at) >= new Date(now.getTime() - 7 * DAY_MS))
  const delays = orders
    .filter(o => o.status === 'delivered' && deliveredAt(o))
    .map(o => Math.ceil((deliveredAt(o) - new Date(o.created_at)) / DAY_MS))
  return {
    todayCount: ofDay.length,
    todayCA: total(ofDay),
    weekCount: lastWeek.length,
    monthCA: total(ofMonth),
    pendingCount: orders.filter(o => o.status === 'paid').length,
    avgDelay: delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null,
  }
}

// Chiffre d'affaires encaissé de chacun des derniers jours, aujourd'hui compris : [{ day, date, ca }]
export function revenuePerDay(orders, now = new Date(), days = 30) {
  const byDay = {}
  for (const o of orders.filter(isPaidOrder)) (byDay[dayKey(o.created_at)] ??= []).push(o)
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i))
    const day = dayKey(d)
    return { day, date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }), ca: total(byDay[day] ?? []) }
  })
}
