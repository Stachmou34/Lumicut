// « pure » : importer ce module ne charge rien. Stripe (script et cookies) n'arrive qu'à la page de paiement.
import { loadStripe } from '@stripe/stripe-js/pure'

const KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY
let instance = null

// Instance Stripe partagée, chargée au premier appel (null si la clé publique n'est pas configurée)
export function getStripe() {
  instance ??= KEY ? loadStripe(KEY) : Promise.resolve(null)
  return instance
}
