// Rétractation en ligne : retrouver la commande, puis enregistrer la déclaration du client et en accuser réception.
// Indépendant de l'environnement, comme orderService.js : base (db) et envoi des emails (notify) sont fournis.
import { withdrawalLines, withdrawalDeadline, parisDay } from './lumicut.js'

export class WithdrawalError extends Error {
  constructor(message, code = 'invalid') {
    super(message)
    this.name = 'WithdrawalError'
    this.code = code
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
// Commandes payées et non annulées : avant le paiement, il n'y a pas de contrat à défaire
export const WITHDRAWABLE_STATUSES = ['paid', 'in_production', 'shipped', 'delivered']

const text = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')

// Commande retrouvée avec son numéro ET son email. Même message dans tous les cas d'échec :
// il ne révèle ni les numéros de commande ni les emails des clients.
async function findOrder(input, db) {
  const email = text(input?.email, 254).toLowerCase()
  const number = text(input?.orderNumber, 60).toLowerCase().replace(/^(n°|#|\s)+/, '')
  const matches = /^[0-9a-f]{8}$/.test(number) || UUID.test(number)
    ? (await db.findByEmail(email)).filter(o => (UUID.test(number) ? o.id === number : o.id.startsWith(number)))
    : []
  const order = matches.find(o => WITHDRAWABLE_STATUSES.includes(o.status))
  if (!order) throw new WithdrawalError('Aucune commande en cours ne correspond à ce numéro et à cet email. Vérifiez-les dans votre email de confirmation.', 'not_found')
  return order
}

function describe(order, now) {
  const deadline = withdrawalDeadline(order)
  return { deadline, late: deadline !== null && parisDay(now) > deadline }
}

// Étape 1 : panneaux de la commande, et ceux qui peuvent être rétractés
export async function findWithdrawable(input, { db, now = new Date() }) {
  const order = await findOrder(input, db)
  return {
    orderNumber: order.id.slice(0, 8).toUpperCase(),
    shipped: ['shipped', 'delivered'].includes(order.status),
    ...describe(order, now),
    lines: withdrawalLines(order).map(({ index, label, quantity, personalised, remaining }) => ({ index, label, quantity, personalised, remaining })),
  }
}

// Étape 2 : déclaration confirmée par le client. requestId : la même déclaration renvoyée (double clic,
// connexion coupée) n'est enregistrée qu'une fois.
export async function confirmWithdrawal(input, { db, notify, now = new Date() }) {
  const name = text(input?.name, 120)
  const id = text(input?.requestId, 40).toLowerCase()
  if (name.length < 2) throw new WithdrawalError('Indiquez votre nom')
  if (!UUID.test(id)) throw new WithdrawalError('Demande invalide : rechargez la page')

  // Une autre déclaration peut arriver au même moment : on relit alors la commande avant de réessayer
  for (let attempt = 0; attempt < 3; attempt++) {
    const order = await findOrder(input, db)
    const known = (order.withdrawals ?? []).find(w => w.id === id)
    if (known) return finish(order, known, notify)

    const entry = {
      id,
      name,
      email: order.customer_email,
      receivedAt: now.toISOString(),
      lines: chosenLines(order, input?.lines),
      status: order.status,
      ...describe(order, now),
    }
    const saved = await db.recordWithdrawal(order.id, entry, (order.withdrawals ?? []).length)
    if (saved) {
      await notify.shop(order.id, id)
      return finish(order, entry, notify)
    }
  }
  throw new WithdrawalError('Votre commande vient de changer : rechargez la page et réessayez')
}

function chosenLines(order, input) {
  const available = withdrawalLines(order)
  const seen = new Set()
  const chosen = (Array.isArray(input) ? input.slice(0, 100) : []).map(({ index, quantity } = {}) => {
    const line = available.find(l => l.index === index)
    if (!line || seen.has(index)) throw new WithdrawalError('Panneau inconnu : rechargez la page')
    seen.add(index)
    if (line.personalised) throw new WithdrawalError(`${line.label} : ce panneau personnalisé n'a pas de droit de rétractation`)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > line.remaining) {
      throw new WithdrawalError(`${line.label} : quantité impossible, ou panneau déjà rétracté`)
    }
    return { index, quantity, label: line.label, unitPrice: line.unitPrice }
  })
  if (!chosen.length) throw new WithdrawalError('Choisissez au moins un panneau')
  return chosen
}

// La déclaration est enregistrée : elle compte, même si l'email d'accusé de réception n'est pas parti
async function finish(order, entry, notify) {
  const acknowledged = Boolean(entry.acknowledgedAt) || await notify.customer(order.id, entry.id)
  return {
    orderNumber: order.id.slice(0, 8).toUpperCase(),
    receivedAt: entry.receivedAt,
    name: entry.name,
    email: entry.email,
    lines: entry.lines.map(({ label, quantity }) => ({ label, quantity })),
    shipped: ['shipped', 'delivered'].includes(entry.status),
    late: entry.late,
    acknowledged,
  }
}

// Accès à la base avec un client Supabase utilisant la clé de service
export function supabaseWithdrawalStore(supabase) {
  return {
    async findByEmail(email) {
      const { data, error } = await supabase
        .from('orders')
        .select('id, status, status_history, customer_email, items, withdrawals')
        .eq('customer_email', email)
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return data ?? []
    },
    // known : nombre de déclarations lues juste avant ; faux si une autre est arrivée entre-temps
    async recordWithdrawal(orderId, entry, known) {
      const { data, error } = await supabase.rpc('record_withdrawal', { p_order_id: orderId, p_entry: entry, p_known: known })
      if (error) throw error
      return data === true
    },
  }
}
