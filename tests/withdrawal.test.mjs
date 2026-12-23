// Rétractation en ligne : commande retrouvée, déclaration enregistrée une seule fois, délai
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { findWithdrawable, confirmWithdrawal } from '../supabase/functions/_shared/withdrawalService.js'
import { withdrawalDeadline, refundAmount, refundDeadline, withdrawalLines } from '../supabase/functions/_shared/lumicut.js'

const ID = 'ab12cd34-0000-4000-8000-000000000001'
const R1 = '11111111-0000-4000-8000-000000000001'
const R2 = '11111111-0000-4000-8000-000000000002'
const NOW = new Date('2026-12-23T13:32:00Z')
const item = (design, extra) => ({ motifName: 'Coq', width: 60, height: 30, quantity: 1, unitPrice: 89, design: { motifId: 'lib:coq', sizePreset: 'M', ...design }, ...extra })
const makeOrder = extra => ({
  id: ID, status: 'paid', customer_email: 'lea@exemple.fr', shipping_cost: 8, withdrawals: [], status_history: [],
  items: [item({}, { quantity: 2 }), item({ showText: true, textContent: 'Léa' })], ...extra,
})

function setup(order) {
  const sent = []
  const db = {
    findByEmail: async email => (email === order.customer_email ? [structuredClone(order)] : []),
    recordWithdrawal: async (id, entry, known) => {
      if (order.withdrawals.length !== known) return false
      order.withdrawals.push(entry)
      return true
    },
  }
  const notify = { customer: async () => { sent.push('client'); return true }, shop: async () => { sent.push('atelier') } }
  const who = { name: 'Léa Martin', email: ' Lea@exemple.fr ', orderNumber: 'n° AB12CD34' }
  return {
    db, notify, sent, who,
    find: input => findWithdrawable({ ...who, ...input }, { db, now: NOW }),
    confirm: input => confirmWithdrawal({ ...who, requestId: R1, lines: [{ index: 0, quantity: 1 }], ...input }, { db, notify, now: NOW }),
  }
}

test('commande retrouvée avec son numéro et son email, jamais autrement', async () => {
  const s = setup(makeOrder())
  const found = await s.find()
  assert.equal(found.orderNumber, 'AB12CD34')
  assert.deepEqual(found.lines.map(l => [l.remaining, l.personalised]), [[2, false], [1, true]])
  assert.ok(!JSON.stringify(found).includes('89') && !JSON.stringify(found).includes('lea@'))
  assert.equal((await s.find({ orderNumber: `#${ID}` })).orderNumber, 'AB12CD34')
  for (const input of [{ email: 'autre@exemple.fr' }, { orderNumber: 'AB12' }, { orderNumber: '' }, { orderNumber: 'ffffffff' }, { orderNumber: null }]) {
    await assert.rejects(s.find(input), { code: 'not_found' })
  }
  for (const status of ['pending', 'failed', 'cancelled']) {
    await assert.rejects(setup(makeOrder({ status })).find(), { code: 'not_found' })
  }
})

test('déclaration : enregistrée une fois, quantités et panneaux personnalisés contrôlés', async () => {
  const order = makeOrder()
  const s = setup(order)
  const first = await s.confirm()
  assert.equal(first.receivedAt, NOW.toISOString())
  assert.equal(first.acknowledged, true)
  assert.deepEqual(first.lines, [{ label: 'Coq 60×30 cm', quantity: 1 }])
  assert.deepEqual(s.sent, ['atelier', 'client'])

  // Même demande renvoyée : ni doublon ni nouvelle alerte à l'atelier
  order.withdrawals[0].acknowledgedAt = NOW.toISOString()
  await s.confirm()
  assert.equal(order.withdrawals.length, 1)
  assert.equal(s.sent.length, 2)

  for (const lines of [[], null, [{ index: 1, quantity: 1 }], [{ index: 0, quantity: 2 }], [{ index: 0, quantity: 0 }],
    [{ index: 0, quantity: 0.5 }], [{ index: 9, quantity: 1 }], [null], [{ index: 0, quantity: 1 }, { index: 0, quantity: 1 }]]) {
    await assert.rejects(s.confirm({ requestId: R2, lines }), undefined, JSON.stringify(lines))
  }
  await assert.rejects(s.confirm({ requestId: 'x' }), /Demande invalide/)
  await assert.rejects(s.confirm({ requestId: R2, name: ' ' }), /nom/)
  assert.equal(order.withdrawals.length, 1)
  await s.confirm({ requestId: R2 })
  assert.equal(withdrawalLines(order)[0].remaining, 0)
})

test('email non parti : la déclaration compte quand même ; déclaration simultanée : commande relue', async () => {
  const order = makeOrder()
  const s = setup(order)
  s.notify.customer = async () => false
  const record = s.db.recordWithdrawal
  let calls = 0
  s.db.recordWithdrawal = async (...args) => (++calls === 1 ? false : record(...args))
  const result = await s.confirm()
  assert.equal(result.acknowledged, false)
  assert.equal(calls, 2)
  assert.equal(order.withdrawals.length, 1)
})

test('délai : 14 jours après la livraison, heure de Paris, repoussé au jour ouvrable', async () => {
  const delivered = timestamp => ({ status: 'delivered', status_history: [{ status: 'delivered', timestamp }] })
  assert.equal(withdrawalDeadline(delivered('2026-12-01T10:00:00Z')), '2026-12-15')
  assert.equal(withdrawalDeadline(delivered('2026-12-01T23:30:00Z')), '2026-12-16') // déjà le 2 à Paris
  assert.equal(withdrawalDeadline(delivered('2026-12-05T10:00:00Z')), '2026-12-21') // samedi 19
  assert.equal(withdrawalDeadline(delivered('2026-12-11T10:00:00Z')), '2026-12-28') // Noël, un vendredi
  assert.equal(withdrawalDeadline(delivered('2027-03-15T10:00:00Z')), '2027-03-30') // lundi de Pâques, 29 mars 2027
  assert.equal(withdrawalDeadline(delivered('2027-04-22T10:00:00Z')), '2027-05-07') // Ascension, 6 mai 2027
  assert.equal(withdrawalDeadline({ status: 'shipped', status_history: [] }), null)

  const lastDay = await setup(makeOrder(delivered('2026-12-09T10:00:00Z'))).find()
  assert.deepEqual([lastDay.deadline, lastDay.late], ['2026-12-23', false])
  // Hors délai d'après le suivi : acceptée et signalée, la vraie date de réception restant à vérifier
  const order = makeOrder(delivered('2026-12-08T10:00:00Z'))
  await setup(order).confirm()
  assert.equal(order.withdrawals[0].late, true)
})

test('remboursement : panneaux choisis, livraison en plus quand toute la commande est rétractée', () => {
  const w = (id, quantity) => ({ id, receivedAt: '2026-12-23T23:30:00Z', lines: [{ index: 0, quantity, unitPrice: 89.9 }] })
  const order = makeOrder({ items: [item({}, { quantity: 2 })], withdrawals: [w('a', 1)] })
  assert.equal(refundAmount(order, order.withdrawals[0]), 89.9)
  order.withdrawals.push(w('b', 1))
  assert.deepEqual(order.withdrawals.map(x => refundAmount(order, x)), [89.9, 97.9])
  assert.equal(refundDeadline(order.withdrawals[0]), '2027-01-07') // reçue le 24 à 0 h 30, heure de Paris
})

test('fonction serveur : déclaration enregistrée, emails demandés avec la clé de service, essais limités', async () => {
  const order = makeOrder()
  const rpcs = []
  let allowed = true
  const query = { select: () => query, eq: () => query, order: () => query, limit: async () => ({ data: [order] }) }
  globalThis.fakeSupabase = {
    from: () => query,
    rpc: async (name, args) => {
      rpcs.push([name, args])
      return { data: name === 'hit_rate_limit' ? allowed : true }
    },
  }
  let handler
  globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: 'http://base', SUPABASE_SERVICE_ROLE_KEY: 'cle' })[k] }, serve: h => { handler = h } }
  const out = await build({
    entryPoints: ['supabase/functions/withdraw-order/index.ts'], bundle: true, format: 'esm', write: false, logLevel: 'error',
    plugins: [{
      name: 'faux-supabase',
      setup(b) {
        b.onResolve({ filter: /^https:/ }, a => ({ path: a.path, namespace: 'faux' }))
        b.onLoad({ filter: /.*/, namespace: 'faux' }, () => ({ contents: 'export const createClient = () => globalThis.fakeSupabase' }))
      },
    }],
  })
  await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  const mails = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => { mails.push([url, init.headers.Authorization, JSON.parse(init.body)]); return new Response('{}') }
  try {
    const call = body => handler(new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'Léa', email: 'lea@exemple.fr', orderNumber: 'AB12CD34', ...body }) }))
    assert.equal((await call({ action: 'find' })).status, 200)
    assert.equal(mails.length, 0)
    const res = await call({ action: 'confirm', requestId: R1, lines: [{ index: 0, quantity: 1 }] })
    assert.equal((await res.json()).acknowledged, true)
    const saved = rpcs.find(([name]) => name === 'record_withdrawal')[1]
    assert.deepEqual([saved.p_order_id, saved.p_entry.id, saved.p_known], [ID, R1, 0])
    assert.deepEqual(mails.map(m => [m[0], m[1], m[2].type, m[2].extraData.withdrawalId]), ['withdrawal_alert', 'withdrawal']
      .map(type => ['http://base/functions/v1/send-order-email', 'Bearer cle', type, R1]))
    assert.equal((await call({ action: 'find', orderNumber: 'ffffffff' })).status, 404)
    allowed = false
    assert.equal((await call({ action: 'find' })).status, 429)
  } finally {
    globalThis.fetch = realFetch
  }
})
