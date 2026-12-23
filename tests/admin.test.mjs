// Vue d'ensemble de l'admin et relances d'avis
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { ordersToReview } from '../supabase/functions/_shared/reviewRequests.js'

let lib
before(async () => {
  const out = await build({ entryPoints: ['src/lib/adminStats.js'], bundle: true, format: 'esm', write: false, logLevel: 'error' })
  lib = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
})

// Dates écrites à l'heure locale, comme les voit l'administrateur
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString()
const NOW = new Date(2027, 0, 3, 15)
const order = (o) => ({ id: o.id ?? 'x', status: 'paid', price_ttc: 100, status_history: [], config: {}, ...o })

test('chiffres du jour et du mois : vraie date, heure locale, commandes encaissées seulement', () => {
  const orders = [
    order({ created_at: at(2027, 1, 3, 0, 30), price_ttc: 89.9 }),
    order({ created_at: at(2027, 1, 3), price_ttc: 0.2, status: 'shipped' }),
    order({ created_at: at(2027, 1, 1) }),
    order({ created_at: at(2026, 12, 30) }), // dans les 7 jours, mais le mois d'avant
    order({ created_at: at(2027, 1, 3), status: 'pending' }),
    order({ created_at: at(2027, 1, 3), status: 'failed' }),
    order({ created_at: at(2027, 1, 3), status: 'cancelled' }),
  ]
  const k = lib.dashboardKpis(orders, NOW)
  assert.equal(k.todayCount, 2)
  assert.equal(k.todayCA, 90.1)
  assert.equal(k.monthCA, 190.1)
  assert.equal(k.weekCount, 4)
  assert.equal(k.pendingCount, 3)
  assert.equal(k.avgDelay, null)
  const days = lib.revenuePerDay(orders, NOW)
  assert.equal(days.length, 30)
  assert.deepEqual([days.at(-1).day, days.at(-1).ca], ['2027-01-03', 90.1])
  assert.equal(days[0].day, '2026-12-05')
  assert.equal(days.reduce((s, d) => s + d.ca, 0), 290.1)
})

test('format des commandes : « 60×30 cm » est un M, le reste est sur mesure', () => {
  assert.equal(lib.orderSize({ size: '60×30 cm' }), 'M')
  assert.equal(lib.orderSize({ size: '120×60 cm' }), 'XL')
  assert.equal(lib.orderSize({ size: 'L' }), 'L')
  assert.equal(lib.orderSize({ size: '75.5×30 cm' }), 'Sur mesure')
  assert.equal(lib.orderSize(null), null)
})

test('avis : livrées depuis 10 à 45 jours, une seule demande, date prise dans l’historique', () => {
  const now = Date.parse('2027-01-31T09:00:00Z')
  const delivered = (id, day, status = 'delivered') => ({
    id, status, status_history: [{ status: 'shipped', timestamp: '2026-12-01T09:00:00Z' }, { status: 'delivered', timestamp: day }],
  })
  const orders = [
    delivered('due', '2027-01-20T09:00:00Z'),
    delivered('recente', '2027-01-25T09:00:00Z'),
    delivered('ancienne', '2026-12-01T09:00:00Z'),
    delivered('deja', '2027-01-15T09:00:00Z'),
    delivered('annulee', '2027-01-15T09:00:00Z', 'cancelled'),
    { id: 'sans-historique', status: 'delivered', status_history: null },
  ]
  assert.deepEqual(ordersToReview(orders, ['deja'], now).map(o => o.id), ['due'])
})

// Store de l'admin avec une fausse base et un faux envoi d'email
async function adminStore() {
  const fakes = {
    supabaseClient: 'export const supabase = { from: () => ({ update: values => ({ eq: async () => globalThis.fakeAdmin.save(values) }) }) }',
    emailClient: 'export const sendOrderEmail = async (id, type, options) => globalThis.fakeAdmin.email(id, type, options)',
  }
  const out = await build({
    entryPoints: ['src/store/adminStore.js'], bundle: true, format: 'esm', write: false, logLevel: 'error',
    define: { 'import.meta.env.DEV': 'false' },
    plugins: [{
      name: 'faux-services',
      setup(b) {
        b.onResolve({ filter: /(supabaseClient|emailClient)$/ }, a => ({ path: a.path.split('/').pop(), namespace: 'faux' }))
        b.onLoad({ filter: /.*/, namespace: 'faux' }, a => ({ contents: fakes[a.path] }))
      },
    }],
  })
  return (await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)).useAdminStore
}

test('changement de statut : email au bon moment, une seule fois, et jamais si l’enregistrement échoue', async () => {
  const store = await adminStore()
  const mails = []
  let saveError = null
  let mailError = null
  globalThis.fakeAdmin = {
    save: () => ({ error: saveError }),
    email: (id, type) => { if (mailError) throw mailError; mails.push(type) },
  }
  const reset = () => store.setState({ orders: [{ id: 'c1', customer_name: 'Léa', status: 'paid', production_stage: null, status_history: [] }], notice: null })
  const { moveOrderToKanbanColumn, updateOrderStatus } = store.getState()
  const settle = () => new Promise(r => setTimeout(r, 0))

  reset()
  moveOrderToKanbanColumn('c1', 'cutting')
  await settle()
  moveOrderToKanbanColumn('c1', 'assembly') // toujours en production : pas de second email
  await settle()
  await updateOrderStatus('c1', 'shipped')
  await updateOrderStatus('c1', 'delivered')
  assert.deepEqual(mails, ['production', 'shipped'])
  assert.equal(store.getState().notice, null)

  reset()
  saveError = { message: 'réseau' }
  await updateOrderStatus('c1', 'in_production')
  assert.equal(store.getState().orders[0].status, 'paid')
  assert.match(store.getState().notice, /pas été enregistré/)
  assert.equal(mails.length, 2)

  reset()
  saveError = null
  mailError = new Error('Resend')
  await updateOrderStatus('c1', 'in_production')
  assert.equal(store.getState().orders[0].status, 'in_production')
  assert.match(store.getState().notice, /email au client n’est pas parti/)
})

test('suivi : lien du transporteur, saisies refusées', async () => {
  const out = await build({ entryPoints: ['src/lib/tracking.js'], bundle: true, format: 'esm', write: false, logLevel: 'error' })
  const { buildTracking, CARRIERS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  assert.deepEqual(buildTracking({ carrierId: 'colissimo', number: ' 6a 123 456 789 01 ' }).tracking, {
    carrierId: 'colissimo', carrier: 'Colissimo', number: '6A12345678901',
    url: 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A12345678901',
  })
  assert.match(buildTracking({ carrierId: 'mondial-relay', number: '12345678' }, '34000').tracking.url, /numeroExpedition=12345678&codePostal=34000$/)
  for (const c of CARRIERS.filter(c => c.url)) assert.ok(new URL(c.url('ABC123', '34000')).href.includes('ABC123'))
  assert.match(buildTracking({ carrierId: '', number: '12345678' }).error, /transporteur/)
  assert.match(buildTracking({ carrierId: 'dpd', number: '12' }).error, /Numéro/)
  assert.match(buildTracking({ carrierId: 'dpd', number: '<b>123456' }).error, /Numéro/)
  const other = { carrierId: 'other', number: '123456789', otherName: 'DHL' }
  assert.equal(buildTracking(other).tracking.url, null)
  assert.match(buildTracking({ ...other, otherUrl: 'javascript:alert(1)' }).error, /https/)
  assert.match(buildTracking({ ...other, otherName: ' ' }).error, /nom/)
})

test('expédition : suivi enregistré avec le statut, puis corrigé et renvoyé', async () => {
  const store = await adminStore()
  const saved = []
  const mails = []
  let saveError = null
  globalThis.fakeAdmin = {
    save: values => { saved.push(values); return { error: saveError } },
    email: (id, type, options) => { mails.push([type, options?.resend === true]) },
  }
  store.setState({ orders: [{ id: 'c1', customer_name: 'Léa', status: 'in_production', production_stage: 'ready', status_history: [] }], notice: null })
  const { requestStatus, shipOrder } = store.getState()
  const order = () => store.getState().orders[0]

  // « Expédiée » ouvre la fenêtre sans rien enregistrer
  requestStatus('c1', 'shipped')
  assert.equal(store.getState().shippingId, 'c1')
  assert.equal(saved.length, 0)

  const first = { carrier: 'DPD', number: 'AAA111' }
  const fixed = { carrier: 'DPD', number: 'BBB222' }
  await shipOrder('c1', { tracking: first, notify: true })
  assert.equal(order().status, 'shipped')
  assert.deepEqual([saved[0].status, saved[0].tracking], ['shipped', first])
  await shipOrder('c1', { tracking: fixed, notify: true })
  assert.deepEqual(saved[1], { tracking: fixed })
  assert.equal(order().status_history.length, 1)
  await shipOrder('c1', { tracking: first, notify: false })
  assert.deepEqual(mails, [['shipped', false], ['shipped', true]])

  saveError = { message: 'réseau' }
  await shipOrder('c1', { tracking: fixed, notify: true })
  assert.deepEqual(order().tracking, first)
  assert.match(store.getState().notice, /suivi n’a pas été enregistré/)
  assert.equal(mails.length, 2)
})

test('email d’expédition : suivi de la commande, un seul envoi, renvoi réservé à l’administrateur', async () => {
  const sent = []
  const marks = []
  const logs = []
  const order = {
    id: '12345678-aaaa', customer_name: 'Léa Martin', customer_email: 'lea@exemple.fr', price_ttc: 89,
    tracking: { carrier: 'Colis <b>', number: '6A123', url: 'https://exemple.fr/suivi?a=1&b=2' },
  }
  const query = table => {
    const q = {
      select: () => q, eq: () => q,
      limit: async () => ({ data: logs.slice(0, 1) }),
      single: async () => ({ data: order }),
      maybeSingle: async () => ({ data: { user_id: 'u1' } }),
      insert: async row => { if (table === 'email_logs') logs.push(row) },
    }
    return q
  }
  globalThis.fakeEmail = {
    supabase: { from: query, rpc: async (name, args) => { marks.push(args); return { data: true } }, auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } },
    send: async mail => { sent.push(mail); return { data: { id: 'r1' } } },
  }
  let handler
  globalThis.Deno = { env: { get: k => (k === 'SUPABASE_SERVICE_ROLE_KEY' ? 'cle-service' : '') }, serve: h => { handler = h } }
  const out = await build({
    entryPoints: ['supabase/functions/send-order-email/index.ts'], bundle: true, format: 'esm', write: false, logLevel: 'error',
    plugins: [{
      name: 'faux-services',
      setup(b) {
        b.onResolve({ filter: /^(https:|npm:)/ }, a => ({ path: a.path, namespace: 'faux' }))
        b.onLoad({ filter: /.*/, namespace: 'faux' }, () => ({
          contents: 'export const createClient = () => globalThis.fakeEmail.supabase; export class Resend { emails = { send: m => globalThis.fakeEmail.send(m) } }',
        }))
      },
    }],
  })
  await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  const call = async (token, body) => (await handler(new Request('http://x', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ orderId: order.id, type: 'shipped', ...body }),
  }))).json()

  assert.equal((await call('jeton-admin')).success, true)
  assert.match(sent[0].html, /6A123/)
  assert.ok(sent[0].html.includes('href="https://exemple.fr/suivi?a=1&amp;b=2"'))
  assert.ok(sent[0].html.includes('Colis &lt;b&gt;') && !sent[0].html.includes('Colis <b>'))
  assert.equal((await call('jeton-admin')).skipped, true)
  assert.equal((await call('cle-service', { resend: true })).skipped, true)
  assert.equal((await call('jeton-admin', { resend: true })).success, true)
  assert.equal((await call('jeton-admin')).skipped, true) // deux envois déjà notés : toujours pas de doublon
  assert.equal(sent.length, 2)
  // Sans suivi, ou avec un lien douteux : pas de bouton
  order.tracking = { carrier: 'X', number: '1', url: 'javascript:alert(1)' }
  await call('jeton-admin', { resend: true })
  assert.ok(!sent[2].html.includes('javascript:') && !sent[2].html.includes('Suivre mon colis'))
  order.tracking = null
  await call('jeton-admin', { resend: true })
  assert.ok(!sent[3].html.includes('undefined'))
  // Confirmation : rétractation indiquée panneau par panneau
  order.items = [
    { motifName: 'Coq', width: 60, height: 30, design: { motifId: 'lib:coq', sizePreset: 'M' } },
    { motifName: 'Coq', width: 70, height: 30, design: { motifId: 'lib:coq', sizePreset: 'custom' } },
  ]
  await call('jeton-admin', { type: 'confirmation', resend: true })
  assert.match(sent[4].html, /Coq 60×30 cm : rétractation possible pendant 14 jours/)
  assert.match(sent[4].html, /Coq 70×30 cm : panneau personnalisé, pas de droit/)
  assert.ok(sent[4].html.includes('https://lumicut.fr/retractation?commande=12345678'))

  // Rétractation : contenu, date et heure dans l'accusé, puis accusé noté ; l'atelier est prévenu à part
  const declaration = {
    id: 'r1', name: 'Léa <i>', email: 'lea@exemple.fr', receivedAt: '2026-12-23T13:32:00Z', late: false, deadline: null,
    lines: [{ index: 0, quantity: 1, label: 'Coq 60×30 cm', unitPrice: 89 }],
  }
  Object.assign(order, { status: 'paid', withdrawals: [declaration] })
  sent.length = 0
  const withdraw = (token, type, id = 'r1') => call(token, { type, extraData: { withdrawalId: id } })
  assert.equal((await withdraw('cle-service', 'withdrawal')).success, true)
  assert.equal(sent[0].to, 'lea@exemple.fr')
  assert.match(sent[0].html, /1 × Coq 60×30 cm/)
  assert.match(sent[0].html, /23 décembre 2026 à 14:32 \(heure de Paris\)/)
  assert.match(sent[0].html, /rien à renvoyer/)
  assert.match(sent[0].html, /au plus tard le 6 janvier 2027/)
  assert.ok(sent[0].html.includes('Léa &lt;i&gt;'))
  assert.deepEqual(marks, [{ p_order_id: order.id, p_withdrawal_id: 'r1', p_step: 'acknowledgedAt' }])
  declaration.acknowledgedAt = '2026-12-23T13:32:05Z'
  assert.equal((await withdraw('cle-service', 'withdrawal')).skipped, true)
  assert.equal((await withdraw('cle-service', 'withdrawal_alert')).success, true)
  assert.equal(sent[1].to, 'contact@lumicut.fr')
  assert.match(sent[1].html, /arrêter la fabrication/)
  assert.match(sent[1].html, /89,00\s€/)
  Object.assign(order, { status: 'delivered' })
  Object.assign(declaration, { late: true, deadline: '2026-12-01' })
  await withdraw('jeton-admin', 'withdrawal')
  assert.match(sent[2].html, /terminé le 1 décembre 2026/)
  assert.ok(!sent[2].html.includes('Nous vous remboursons'))
  assert.match((await withdraw('cle-service', 'withdrawal', 'inconnu')).error, /introuvable/)
})
