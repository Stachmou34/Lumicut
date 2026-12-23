// Fonction serveur « withdraw-order » : rétractation en ligne (page /retractation).
// action « find » : retrouver la commande ; action « confirm » : enregistrer la déclaration et en accuser réception.
// Déploiement : supabase functions deploy withdraw-order --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2?target=deno'
import { findWithdrawable, confirmWithdrawal, supabaseWithdrawalStore } from '../_shared/withdrawalService.js'
import { corsHeaders, json, clientKey, underRateLimit } from '../_shared/http.js'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

// Email envoyé par send-order-email ; faux s'il n'est pas parti
async function sendEmail(type: string, orderId: string, withdrawalId: string): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-order-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICE_KEY}` },
      body: JSON.stringify({ orderId, type, extraData: { withdrawalId } }),
    })
    if (!res.ok) console.error(`${type} : ${res.status} ${await res.text()}`)
    return res.ok
  } catch (err) {
    console.error(`${type} :`, err)
    return false
  }
}

const notify = {
  customer: (orderId: string, id: string) => sendEmail('withdrawal', orderId, id),
  shop: (orderId: string, id: string) => sendEmail('withdrawal_alert', orderId, id),
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  try {
    // 20 essais par tranche de 10 minutes et par adresse IP : empêche de deviner des numéros de commande
    if (!(await underRateLimit(supabase, `withdraw:${await clientKey(req)}`, 20, 600))) {
      return json({ error: 'Trop de tentatives : réessayez dans quelques minutes.' }, 429)
    }
    const input = await req.json().catch(() => null)
    const db = supabaseWithdrawalStore(supabase)
    return json(input?.action === 'confirm'
      ? await confirmWithdrawal(input, { db, notify })
      : await findWithdrawable(input, { db }))
  } catch (err) {
    if (err?.name === 'WithdrawalError') return json({ error: err.message, code: err.code }, err.code === 'not_found' ? 404 : 400)
    console.error('withdraw-order :', err)
    return json({ error: 'Le service ne répond pas pour le moment.' }, 500)
  }
})
