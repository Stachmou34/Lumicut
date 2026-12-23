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
    emailClient: 'export const sendOrderEmail = async (id, type) => globalThis.fakeAdmin.email(id, type)',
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
