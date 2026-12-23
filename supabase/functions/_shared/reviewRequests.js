// Commandes à relancer pour un avis : livrées depuis 10 jours, sans demande déjà envoyée.
// La date de livraison vient de l'historique des statuts (la table orders n'a pas de date de modification).
// Au-delà de 45 jours, plus de demande : à la première mise en service, les anciens clients ne sont pas tous relancés.
const DAY_MS = 86400000
export const REVIEW_AFTER_DAYS = 10
export const REVIEW_UNTIL_DAYS = 45

export function ordersToReview(orders, alreadySentIds, now = Date.now()) {
  const sent = new Set(alreadySentIds)
  return orders.filter(order => {
    if (order.status !== 'delivered' || sent.has(order.id)) return false
    const entry = (order.status_history ?? []).filter(h => h?.status === 'delivered').at(-1)
    const days = (now - Date.parse(entry?.timestamp)) / DAY_MS
    return days >= REVIEW_AFTER_DAYS && days <= REVIEW_UNTIL_DAYS
  })
}
