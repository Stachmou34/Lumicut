// Edge Function Supabase — Envoi en batch des demandes d'avis J+10
// Déploiement : supabase functions deploy send-review-requests --no-verify-jwt (l'accès est vérifié ici)
// Appelée chaque jour par pg_cron avec la clé de service (voir la fin de supabase/schema.sql) :
// la clé publique du site ne suffit pas, personne d'autre ne peut déclencher l'envoi.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2?target=deno'
import { sameSecret } from '../_shared/http.js'
import { ordersToReview } from '../_shared/reviewRequests.js'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

Deno.serve(async (req) => {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!sameSecret(token, SERVICE_KEY)) {
    return Response.json({ error: 'Accès refusé' }, { status: 401 })
  }

  try {
    const { data: orders, error } = await supabase
      .from('orders')
      .select('id, status, status_history')
      .eq('status', 'delivered')
    if (error) throw error

    const { data: alreadySent, error: logsError } = await supabase
      .from('email_logs')
      .select('order_id')
      .eq('email_type', 'review_request')
    if (logsError) throw logsError

    // Livrées depuis 10 jours, sans demande déjà envoyée
    const eligible = ordersToReview(orders ?? [], (alreadySent ?? []).map((r: any) => r.order_id))

    let sent = 0
    for (const order of eligible) {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-order-email`, {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${SERVICE_KEY}`,
        },
        body: JSON.stringify({ orderId: order.id, type: 'review_request' }),
      })
      if (res.ok) sent++
      else console.error(`Demande d'avis non envoyée (${order.id}) : ${res.status}`)
    }

    console.log(`Demandes d'avis envoyées : ${sent}/${eligible.length}`)
    return Response.json({ sent, total: eligible.length })

  } catch (err) {
    console.error('send-review-requests error:', err)
    return Response.json({ error: err instanceof Error ? err.message : 'Erreur' }, { status: 500 })
  }
})
