// Edge Function Supabase — Envoi des emails transactionnels via Resend
// Sans React Email (incompatible Deno) — HTML inline simple et fiable
// Appelée par les autres fonctions serveur (clé de service) ou par un administrateur connecté : personne d'autre.
// Déploiement : supabase functions deploy send-order-email --no-verify-jwt (l'accès est vérifié ici)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2?target=deno'
import { Resend } from 'npm:resend@3'
import { callerRole } from '../_shared/http.js'
import { escapeHtml } from '../_shared/escapeHtml.js'
import {
  COMPANY, formatEuros, isPersonalised, panelLabel, refundAmount, refundDeadline, formatDay, formatDateTime, WITHDRAWAL_DAYS,
} from '../_shared/lumicut.js'

const resend   = new Resend(Deno.env.get('RESEND_API_KEY') ?? '')
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  SERVICE_KEY,
  { auth: { persistSession: false } },
)
const FROM = Deno.env.get('EMAIL_FROM') ?? 'LumiCut <onboarding@resend.dev>'
const EMAIL_TYPES = ['confirmation', 'production', 'shipped', 'review_request', 'referral_reward', 'withdrawal', 'withdrawal_alert']
// Boîte de l'atelier, prévenue des rétractations
const SHOP_EMAIL = Deno.env.get('SHOP_EMAIL') || COMPANY.email

// Lien de suivi colis : seulement une adresse web (jamais « javascript: » ou autre)
function safeUrl(value: unknown): string | null {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  }

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  // Seuls les fonctions serveur et les administrateurs connectés peuvent envoyer un email
  const role = await callerRole(req, supabase, SERVICE_KEY)
  if (!role) {
    return Response.json({ error: 'Accès refusé' }, { status: 401, headers: corsHeaders })
  }

  try {
    const { orderId, type, resend: again = false, extraData = {} } = await req.json()

    if (!orderId || !EMAIL_TYPES.includes(type)) {
      return Response.json({ error: 'orderId et type valide requis' }, { status: 400, headers: corsHeaders })
    }

    // Récupérer la commande
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single()

    if (orderError || !order) {
      return Response.json({ error: 'Commande introuvable' }, { status: 404, headers: corsHeaders })
    }

    // Rétractation : l'email porte sur une déclaration (la dernière si elle n'est pas précisée)
    const isWithdrawal = type === 'withdrawal' || type === 'withdrawal_alert'
    const declarations = order.withdrawals ?? []
    const withdrawal = isWithdrawal
      ? (extraData?.withdrawalId ? declarations.find((w: any) => w.id === extraData.withdrawalId) : declarations.at(-1))
      : null
    if (isWithdrawal && !withdrawal) {
      return Response.json({ error: 'Déclaration de rétractation introuvable' }, { status: 404, headers: corsHeaders })
    }
    // Une commande peut avoir plusieurs déclarations : le doublon se juge sur l'accusé de réception de chacune
    if (type === 'withdrawal' && withdrawal.acknowledgedAt && role !== 'admin') {
      return Response.json({ skipped: true }, { headers: corsHeaders })
    }

    // Un seul email de chaque autre type par commande, sauf renvoi demandé par un administrateur (suivi corrigé)
    const { data: alreadySent } = await supabase
      .from('email_logs')
      .select('id')
      .eq('order_id', orderId)
      .eq('email_type', type)
      .limit(1)

    if (!isWithdrawal && alreadySent?.length && !(again === true && role === 'admin')) {
      return Response.json({ skipped: true }, { headers: corsHeaders })
    }

    // Générer le contenu
    const { subject, html } = isWithdrawal ? withdrawalEmail(type, order, withdrawal) : buildEmail(type, order, extraData)
    const recipient = type === 'withdrawal_alert' ? SHOP_EMAIL : order.customer_email

    // Envoyer via Resend
    const { data: sent, error: sendError } = await resend.emails.send({
      from:    FROM,
      to:      recipient,
      subject,
      html,
    })

    if (sendError) throw new Error(JSON.stringify(sendError))

    // Logger
    await supabase.from('email_logs').insert({
      order_id:   orderId,
      email_type: type,
      recipient,
      resend_id:  sent?.id ?? null,
      status:     'sent',
    })
    if (type === 'withdrawal') {
      const { error } = await supabase.rpc('mark_withdrawal', { p_order_id: orderId, p_withdrawal_id: withdrawal.id, p_step: 'acknowledgedAt' })
      if (error) console.error('Accusé de réception envoyé mais non noté :', error.message)
    }

    return Response.json({ success: true, id: sent?.id }, { headers: corsHeaders })

  } catch (err) {
    console.error('send-order-email error:', err)
    return Response.json(
      { error: err instanceof Error ? err.message : 'Erreur interne' },
      { status: 500, headers: corsHeaders }
    )
  }
})

// ─── Génération HTML ──────────────────────────────────────────────────────────

function buildEmail(type: string, order: any, extraData: any): { subject: string; html: string } {
  const shortId   = order.id.slice(0, 8).toUpperCase()
  // Prénom en texte brut pour l'objet, échappé pour le corps HTML (un nom ne peut pas injecter de code)
  const firstNameText = (order.customer_name?.split(' ')[0] ?? 'Client').slice(0, 60)
  const firstName = escapeHtml(firstNameText)
  // Suivi enregistré avec la commande : un renvoi depuis la page Emails le contient aussi
  const tracking = order.tracking?.number
    ? {
        carrier: escapeHtml(String(order.tracking.carrier ?? '').slice(0, 60)),
        number: escapeHtml(String(order.tracking.number).slice(0, 60)),
        url: safeUrl(order.tracking.url),
      }
    : null
  const rewardCode = escapeHtml(String(extraData?.rewardCode ?? 'LUMI-XXXX').slice(0, 40))
  const total     = formatEuros(order.price_ttc, { cents: true })
  const deliveryDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

  switch (type) {

    case 'confirmation':
      return {
        subject: `✅ Commande #${shortId} confirmée — Merci ${firstNameText} !`,
        html: layout(`Merci ${firstName} ! 🎉`, `
          <p style="font-size:16px;color:#475569;">Votre commande est confirmée. On commence la fabrication tout de suite.</p>

          <div style="background:#f8fafc;border-left:4px solid #fbbf24;border-radius:8px;padding:16px 20px;margin:20px 0;">
            <p style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:.05em;margin:0 0 4px;">Numéro de commande</p>
            <p style="font-size:24px;font-weight:900;color:#0f172a;margin:0;">#${shortId}</p>
          </div>

          <div style="background:#0f172a;border-radius:8px;padding:16px 20px;margin:16px 0;display:flex;justify-content:space-between;">
            <span style="color:#94a3b8;font-size:14px;">Total payé</span>
            <span style="color:#fbbf24;font-size:22px;font-weight:900;">${total}</span>
          </div>

          <h3 style="font-size:14px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.06em;margin:24px 0 12px;">Et maintenant ?</h3>
          ${timeline([
            ['🎨', 'Design en cours', 'Nous préparons votre fichier de découpe'],
            ['⚡', 'Fabrication : 3 à 5 jours', 'Découpe laser de votre panneau, sur mesure'],
            ['📦', 'Expédition', 'Vous recevrez un numéro de suivi'],
            ['🏠', 'Livraison estimée', deliveryDate],
          ])}

          ${rightsNotice(order)}

          <div style="text-align:center;margin:28px 0;">
            <a href="https://lumicut.fr" style="background:#fbbf24;color:#000;font-weight:700;font-size:15px;padding:14px 32px;border-radius:9999px;text-decoration:none;display:inline-block;">
              Suivre ma commande →
            </a>
          </div>
        `),
      }

    case 'production':
      return {
        subject: `⚡ #${shortId} — Votre panneau est en cours de fabrication`,
        html: layout(`Votre panneau est en fabrication ✨`, `
          <p style="font-size:16px;color:#475569;">Bonjour ${firstName}, notre équipe a commencé la fabrication de votre panneau !</p>
          <div style="background:#fef9c3;border-left:4px solid #fbbf24;border-radius:8px;padding:16px 20px;margin:20px 0;">
            <p style="font-size:18px;font-weight:700;color:#78350f;margin:0;">⚡ Fabrication en cours</p>
          </div>
          ${timeline([
            ['✅', 'Commande reçue & payée', ''],
            ['✅', 'Design validé', 'Fichier de découpe prêt'],
            ['⚡', 'Découpe laser en cours', 'En ce moment'],
            ['⏳', 'Assemblage du panneau', ''],
            ['⏳', 'Expédition', `Estimée : ${deliveryDate}`],
          ])}
        `),
      }

    case 'shipped':
      return {
        subject: `📦 #${shortId} — Votre panneau est en route !`,
        html: layout(`Votre panneau est en route ! 📦`, `
          <p style="font-size:16px;color:#475569;">Bonjour ${firstName}, votre panneau a été expédié !</p>
          ${tracking ? `
            <div style="background:#f0fdf4;border-left:4px solid #22c55e;border-radius:8px;padding:16px 20px;margin:20px 0;">
              <p style="font-size:11px;color:#166534;text-transform:uppercase;margin:0 0 4px;">${tracking.carrier}</p>
              <p style="font-size:20px;font-weight:800;color:#15803d;font-family:monospace;margin:0 0 12px;">${tracking.number}</p>
              ${tracking.url ? `<a href="${escapeHtml(tracking.url)}" style="background:#22c55e;color:#fff;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none;">Suivre mon colis →</a>` : ''}
            </div>
          ` : ''}
          <p style="color:#475569;">Livraison estimée : <strong>${deliveryDate}</strong></p>
          <p style="color:#475569;">Le ruban LED est dans le colis, non posé : collez-le au dos du panneau, au fond du creux, contre le bord, en partant de l’encoche du câble, puis branchez-le. <a href="https://lumicut.fr/pose" style="color:#b45309;font-weight:700;">Voir le guide de pose →</a></p>
        `),
      }

    case 'review_request':
      return {
        subject: `⭐ Comment s'est passée votre expérience LumiCut ?`,
        html: layout(`Votre avis compte ! ⭐`, `
          <p style="font-size:16px;color:#475569;">Bonjour ${firstName}, vous avez reçu votre panneau LumiCut. On espère qu'il illumine votre espace !</p>
          <div style="text-align:center;margin:28px 0;">
            <a href="mailto:contact@lumicut.fr?subject=${encodeURIComponent(`Mon avis, commande #${shortId}`)}" style="background:#fbbf24;color:#000;font-weight:700;font-size:15px;padding:14px 32px;border-radius:9999px;text-decoration:none;display:inline-block;">
              Donner mon avis par email →
            </a>
          </div>
          <p style="color:#94a3b8;font-size:13px;text-align:center;">Votre avis aide d'autres personnes à créer leur panneau parfait. Merci 🙏</p>
        `),
      }

    case 'referral_reward':
      return {
        subject: `🎉 Vous avez gagné 15€ de bon d'achat !`,
        html: layout(`Vous avez gagné 15€ ! 🎉`, `
          <p style="font-size:16px;color:#475569;">Bonjour ${firstName}, votre filleul a passé commande grâce à vous !</p>
          <div style="background:#020617;border-radius:12px;padding:28px;text-align:center;margin:20px 0;">
            <p style="font-size:13px;color:#64748b;text-transform:uppercase;letter-spacing:.1em;margin:0 0 8px;">Votre bon d'achat</p>
            <p style="font-size:36px;font-weight:900;color:#fbbf24;font-family:monospace;margin:0 0 8px;">${rewardCode}</p>
            <p style="font-size:28px;font-weight:800;color:#fff;margin:0;">15€ offerts</p>
          </div>
          <div style="text-align:center;">
            <a href="https://lumicut.fr/studio" style="background:#fbbf24;color:#000;font-weight:700;font-size:15px;padding:14px 32px;border-radius:9999px;text-decoration:none;display:inline-block;">
              Utiliser mon bon →
            </a>
          </div>
        `),
      }

    default:
      return { subject: 'LumiCut', html: layout('Message LumiCut', '<p>Bonjour !</p>') }
  }
}

// Rétractation : accusé de réception du client (contenu, date et heure de sa déclaration), ou alerte de l'atelier
function withdrawalEmail(type: string, order: any, w: any): { subject: string; html: string } {
  const shortId = order.id.slice(0, 8).toUpperCase()
  const shipped = ['shipped', 'delivered'].includes(order.status)
  const receivedAt = `${formatDateTime(w.receivedAt)} (heure de Paris)`
  const declaration = `
    <div style="background:#f8fafc;border-left:4px solid #fbbf24;border-radius:8px;padding:16px 20px;margin:20px 0;color:#0f172a;font-size:14px;">
      <p style="margin:0 0 8px;">Rétractation du contrat de vente portant sur :</p>
      <ul style="margin:0 0 8px;padding-left:18px;">${w.lines.map((l: any) => `<li>${l.quantity} × ${escapeHtml(l.label)}</li>`).join('')}</ul>
      <p style="margin:0;">Commande n° ${shortId}<br>Nom : ${escapeHtml(w.name)}<br>Email : ${escapeHtml(w.email)}<br>Reçue le ${receivedAt}</p>
    </div>`
  const p = (text: string) => `<p style="color:#475569;">${text}</p>`

  if (type === 'withdrawal_alert') {
    return {
      subject: `Rétractation reçue, commande #${shortId}`,
      html: layout('Rétractation reçue', `
        ${declaration}
        ${w.late ? p(`Reçue après la fin du délai (${formatDay(w.deadline)}) : vérifier la date de réception du colis.`) : ''}
        ${shipped ? '' : p('<strong>La commande n’est pas encore partie : arrêter la fabrication de ces panneaux.</strong>')}
        ${p(`À rembourser dans Stripe : ${formatEuros(refundAmount(order, w), { cents: true })}, au plus tard le ${formatDay(refundDeadline(w))}. Détail dans l’admin, fiche de la commande.`)}
      `),
    }
  }

  const address = COMPANY.returnAddress ?? COMPANY.address
  const next = w.late
    ? p(`D’après notre suivi, le délai de rétractation s’est terminé le ${formatDay(w.deadline)}. Nous vérifions la date de réception de votre colis et vous répondons par email. Ne renvoyez rien avant notre réponse.`)
    : `${shipped
        ? p(`Renvoyez les panneaux complets et bien protégés dans les ${WITHDRAWAL_DAYS} jours, au plus tard le ${formatDay(refundDeadline(w))}, ${address ? `à : <strong>${escapeHtml(address)}</strong>` : 'à l’adresse que nous vous envoyons par email'}. Les frais de renvoi sont à votre charge.`)
        : p('Votre commande n’est pas encore partie : vous n’avez rien à renvoyer.')}
      ${p(`Nous vous remboursons au plus tard le ${formatDay(refundDeadline(w))}, par le même moyen de paiement.${shipped ? ' Nous pouvons attendre d’avoir reçu les panneaux ou une preuve de leur envoi.' : ''}`)}`
  return {
    subject: `Accusé de réception de votre rétractation, commande #${shortId}`,
    html: layout('Nous avons reçu votre rétractation', `
      ${p('Cet email accuse réception de votre déclaration. Conservez-le.')}
      ${declaration}
      ${next}
      ${p('Une question ? Écrivez à contact@lumicut.fr.')}
    `),
  }
}

// Droits du client, rappelés dans la confirmation : rétractation panneau par panneau, garanties légales
function rightsNotice(order: any): string {
  const items = Array.isArray(order.items) ? order.items : []
  const lines = items.map((item: any) => {
    const name = escapeHtml(panelLabel(item))
    return `<li>${name} : ${isPersonalised(item.design)
      ? 'panneau personnalisé, pas de droit de rétractation (article L221-28, 3° du Code de la consommation)'
      : `rétractation possible pendant ${WITHDRAWAL_DAYS} jours après la réception`}</li>`
  }).join('')
  return `
    <div style="font-size:13px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px;margin-top:24px;">
      <p style="font-weight:700;color:#0f172a;margin:0 0 8px;">Vos droits</p>
      ${lines ? `<ul style="margin:0 0 8px;padding-left:18px;">${lines}</ul>` : ''}
      <p style="margin:0 0 8px;">Pour vous rétracter avant la fin du délai : <a href="https://lumicut.fr/retractation?commande=${order.id.slice(0, 8).toUpperCase()}">renoncer au contrat ici</a>, ou écrivez à contact@lumicut.fr. Vous renvoyez le panneau à vos frais dans les 14 jours ; le prix et la livraison standard vous sont remboursés.</p>
      <p style="margin:0;">Tous les panneaux sont couverts par la garantie légale de conformité (2 ans après la livraison) et par la garantie des vices cachés. Conditions complètes : <a href="https://lumicut.fr/cgv">lumicut.fr/cgv</a>.</p>
    </div>`
}

function timeline(steps: [string, string, string][]): string {
  return steps.map(([emoji, title, detail]) => `
    <div style="display:flex;align-items:flex-start;gap:12px;padding:8px 0;border-bottom:1px solid #f1f5f9;">
      <span style="font-size:18px;width:24px;flex-shrink:0;">${emoji}</span>
      <div>
        <p style="font-size:14px;font-weight:600;color:#0f172a;margin:0;">${title}</p>
        ${detail ? `<p style="font-size:13px;color:#64748b;margin:2px 0 0;">${detail}</p>` : ''}
      </div>
    </div>
  `).join('')
}

function layout(title: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:20px 0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">
    <!-- Header -->
    <div style="background:#020617;padding:28px 40px;text-align:center;">
      <p style="color:#fbbf24;font-size:24px;font-weight:900;letter-spacing:-.5px;margin:0;">LumiCut</p>
      <p style="color:#64748b;font-size:12px;margin:4px 0 0;">Panneaux rétroéclairés découpés sur mesure</p>
    </div>
    <!-- Contenu -->
    <div style="padding:32px 40px;">
      <h1 style="font-size:24px;font-weight:800;color:#0f172a;margin:0 0 16px;">${title}</h1>
      ${content}
    </div>
    <!-- Footer -->
    <div style="padding:20px 40px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
      <p style="color:#94a3b8;font-size:12px;margin:0 0 6px;">LumiCut — Panneaux décoratifs découpés sur mesure</p>
      <p style="color:#cbd5e1;font-size:11px;margin:0;">Vous recevez cet email car vous avez passé commande sur lumicut.fr.</p>
    </div>
  </div>
</body>
</html>`
}
