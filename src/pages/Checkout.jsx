import { useState, useEffect, useMemo, forwardRef } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from '@stripe/react-stripe-js'
import { motion, AnimatePresence } from 'framer-motion'
import { useCartStore } from '../store/cartStore'
import { shippingLabel } from '../lib/shippingCalc'
import { quoteOrder } from '../lib/orderPricing'
import { materialLabel } from '../lib/materials'
import { isPersonalised, WITHDRAWAL_DAYS } from '../lib/withdrawal'
import { createOrder, orderItemsFromCart, rememberOrder, resetCheckoutId, rememberCustomer, savedCustomer } from '../lib/createOrder'
import { getStripe } from '../lib/stripeClient'
import Header from '../components/shared/Header'
import PanelThumb from '../components/shared/PanelThumb'
import { formatEuros } from '../lib/formatEuros'

const money = v => formatEuros(v, { cents: true })
const COUNTRY_LABELS = { FR: 'France', BE: 'Belgique', LU: 'Luxembourg', MC: 'Monaco', CH: 'Suisse', OTHER: 'Autre pays' }

// ─── Validation Zod ────────────────────────────────────────────────────────
const addressSchema = z.object({
  firstName:  z.string().min(2, 'Prénom requis'),
  lastName:   z.string().min(2, 'Nom requis'),
  email:      z.string().email('Email invalide'),
  phone:      z.string().optional().or(z.literal('')),
  address1:   z.string().min(5, 'Adresse requise'),
  address2:   z.string().optional().or(z.literal('')),
  postalCode: z.string().min(4, 'Code postal requis'),
  city:       z.string().min(2, 'Ville requise'),
  country:    z.string().min(2, 'Pays requis'),
})

// ─── Indicateur d'étapes ────────────────────────────────────────────────────
const STEPS = ['Coordonnées', 'Récapitulatif', 'Paiement']

function StepIndicator({ current }) {
  return (
    <div className="flex items-center justify-center gap-0 mb-6 sm:mb-10">
      {STEPS.map((label, i) => {
        const step = i + 1
        const done    = step < current
        const active  = step === current
        return (
          <div key={step} className="flex items-center">
            <div className="flex flex-col items-center">
              <div
                className={[
                  'w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-colors',
                  done   ? 'bg-emerald-500 text-white' :
                  active ? 'bg-amber-400 text-black'   :
                           'bg-slate-700 text-slate-400',
                ].join(' ')}
              >
                {done ? '✓' : step}
              </div>
              <span className={[
                'text-[11px] mt-1 whitespace-nowrap',
                active ? 'text-white' : 'text-slate-500',
              ].join(' ')}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={[
                'w-16 h-px mb-5 mx-1',
                done ? 'bg-emerald-500' : 'bg-slate-700',
              ].join(' ')} />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Champ formulaire réutilisable ──────────────────────────────────────────
function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="block text-xs text-slate-400 mb-1">{label}</span>
      {children}
      {error && <span role="alert" className="block text-red-400 text-xs mt-1">{error}</span>}
    </label>
  )
}

// ─── Champ input avec ref forwarding (requis pour react-hook-form) ──────────
const Input = forwardRef(function Input({ className = '', ...props }, ref) {
  return (
    <input
      ref={ref}
      className={[
        // 16 px au moins sur téléphone : en dessous, l'iPhone zoome dans la page à chaque champ
        'w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-3 sm:py-2.5 text-base sm:text-sm text-white',
        'placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors',
        className,
      ].join(' ')}
      {...props}
    />
  )
})

// ─── Étape 1 : Coordonnées ──────────────────────────────────────────────────
function StepAddress({ customer, onNext }) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(addressSchema),
    // Retour depuis le récapitulatif : les coordonnées déjà saisies sont reprises
    defaultValues: customer ?? {
      firstName: '', lastName: '', email: '', phone: '',
      address1: '', address2: '', postalCode: '', city: '', country: 'FR',
    },
  })
  // Complément d'adresse : rarement utile, il ne prend de la place que si on le demande
  const [more, setMore] = useState(Boolean(customer?.address2))

  return (
    <motion.form
      key="step-address"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      onSubmit={handleSubmit(onNext)}
      className="flex flex-col gap-4"
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Prénom *" error={errors.firstName?.message}>
          <Input placeholder="Jean" autoComplete="given-name" {...register('firstName')} />
        </Field>
        <Field label="Nom *" error={errors.lastName?.message}>
          <Input placeholder="Dupont" autoComplete="family-name" {...register('lastName')} />
        </Field>
      </div>

      <Field label="Email *" error={errors.email?.message}>
        <Input type="email" placeholder="jean@exemple.fr" autoComplete="email" {...register('email')} />
      </Field>

      <Field label="Téléphone (facultatif, pour le livreur)" error={errors.phone?.message}>
        <Input type="tel" placeholder="+33 6 12 34 56 78" autoComplete="tel" {...register('phone')} />
      </Field>

      <Field label="Adresse *" error={errors.address1?.message}>
        <Input placeholder="12 rue de la Paix" autoComplete="shipping address-line1" {...register('address1')} />
      </Field>

      {more ? (
        <Field label="Complément d'adresse" error={errors.address2?.message}>
          <Input autoFocus={!customer?.address2} placeholder="Appartement, étage…" autoComplete="shipping address-line2" {...register('address2')} />
        </Field>
      ) : (
        <button type="button" onClick={() => setMore(true)} className="self-start -my-2 py-2.5 text-sm text-amber-400 hover:text-amber-300">
          + Appartement, étage, bâtiment…
        </button>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label="Code postal *" error={errors.postalCode?.message}>
          <Input placeholder="75001" inputMode={watch('country') === 'OTHER' ? 'text' : 'numeric'} autoComplete="shipping postal-code" {...register('postalCode')} />
        </Field>
        <Field label="Ville *" error={errors.city?.message}>
          <Input placeholder="Paris" autoComplete="shipping address-level2" {...register('city')} />
        </Field>
      </div>

      <Field label="Pays *" error={errors.country?.message}>
        <select
          className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-3 sm:py-2.5 text-base sm:text-sm text-white focus:outline-none focus:border-amber-400 transition-colors"
          autoComplete="shipping country"
          {...register('country')}
        >
          {Object.entries(COUNTRY_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </Field>

      <button
        type="submit"
        className="mt-2 w-full py-3.5 bg-amber-400 hover:bg-amber-300 text-black font-bold rounded-xl transition-colors"
      >
        Continuer →
      </button>
    </motion.form>
  )
}

// ─── Étape 2 : Récapitulatif + frais de port ────────────────────────────────
// Les prix affichés sont recalculés avec le même code que le serveur ; c'est le serveur qui fixe le montant payé.
function StepRecap({ customer, onBack, onNext }) {
  const items     = useCartStore(s => s.items)
  const clearCart = useCartStore(s => s.clearCart)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)
  const [accepted, setAccepted] = useState(false) // conditions générales de vente

  const { quote, quoteError } = useMemo(() => {
    try {
      return { quote: quoteOrder({ items: orderItemsFromCart(items), country: customer.country }), quoteError: null }
    } catch (err) {
      return { quote: null, quoteError: err.message }
    }
  }, [items, customer.country])

  async function handleConfirm() {
    setLoading(true)
    setError(null)
    try {
      const order = await createOrder({ customer, items })
      onNext(order)
    } catch (err) {
      if (err.code === 'already_paid') {
        // Paiement déjà abouti (autre onglet, retour arrière) : la commande est enregistrée
        clearCart()
        resetCheckoutId()
        setError('Cette commande a déjà été payée : vous allez recevoir un email de confirmation.')
      } else {
        setError(err.message ?? 'Erreur lors de la création de la commande')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <motion.div
      key="step-recap"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="flex flex-col gap-6"
    >
      {/* Adresse de livraison */}
      <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4">
        <div className="flex justify-between items-start">
          <div>
            <p className="text-sm font-semibold text-slate-200">
              {customer.firstName} {customer.lastName}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {customer.address1}{customer.address2 ? `, ${customer.address2}` : ''}
            </p>
            <p className="text-xs text-slate-400">
              {customer.postalCode} {customer.city} — {COUNTRY_LABELS[customer.country]}
            </p>
            <p className="text-xs text-slate-400">{customer.email}</p>
          </div>
          <button
            onClick={onBack}
            className="-m-3 p-3 text-sm sm:text-xs text-amber-400 hover:text-amber-300 transition-colors"
          >
            Modifier
          </button>
        </div>
      </div>

      {/* Articles */}
      <div className="flex flex-col gap-2">
        {items.map((item, i) => {
          const line = quote?.lines[i]
          return (
            <div
              key={item.id}
              className="flex justify-between items-center gap-3 bg-slate-800/40 rounded-lg px-4 py-3 border border-slate-700/60"
            >
              <PanelThumb config={item.config} className="w-20 h-14 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-slate-200">
                  {item.config.motif?.name ?? 'Panneau personnalisé'}
                </p>
                <p className="text-xs text-slate-500">
                  {line ? `${line.panel.width}×${line.panel.height} cm` : `${item.config.width}×${item.config.height} cm`} ·{' '}
                  {materialLabel(item.config.material)}
                </p>
                {/* Information obligatoire avant de payer : rétractation possible ou non, panneau par panneau */}
                {line && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isPersonalised(line.panel)
                      ? 'Panneau personnalisé : pas de droit de rétractation'
                      : `Rétractation possible ${WITHDRAWAL_DAYS} jours après réception`}
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-white">
                  {line ? money(line.lineTotal) : '—'}
                </p>
                {item.quantity > 1 && (
                  <p className="text-xs text-slate-500">×{item.quantity}</p>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Totaux */}
      {quote && (
        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-5 flex flex-col gap-3">
          <div className="flex justify-between text-sm text-slate-400">
            <span>Sous-total</span>
            <span className="text-slate-200">{money(quote.subtotal)}</span>
          </div>
          <div className="flex justify-between text-sm text-slate-400">
            <span>Livraison</span>
            <span className={quote.shipping === 0 ? 'text-emerald-400 font-medium' : 'text-slate-200'}>
              {shippingLabel(quote.shipping)}
            </span>
          </div>
          <div className="border-t border-slate-700 pt-3 flex justify-between">
            <span className="font-semibold">Total TTC</span>
            <span className="text-xl font-bold">{money(quote.total)}</span>
          </div>
        </div>
      )}

      {quoteError && (
        <div className="text-amber-300 text-sm bg-amber-400/10 border border-amber-400/20 rounded-lg p-3">
          {quoteError}{' '}
          <Link to="/cart" className="underline">Revoir le panier</Link>
        </div>
      )}

      {error && (
        <p className="text-red-400 text-sm text-center bg-red-400/10 rounded-lg p-3">{error}</p>
      )}

      <label className="flex items-start gap-3 py-1 text-sm text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={accepted}
          onChange={e => setAccepted(e.target.checked)}
          className="mt-0.5 w-6 h-6 sm:w-4 sm:h-4 flex-shrink-0 accent-amber-400"
        />
        <span>
          J’ai lu et j’accepte les{' '}
          <a href="/cgv" target="_blank" rel="noreferrer" className="text-amber-400 hover:text-amber-300 underline">conditions générales de vente</a>,
          dont le droit de rétractation et son exception pour les panneaux personnalisés.
        </span>
      </label>

      <button
        onClick={handleConfirm}
        disabled={loading || !quote || !accepted}
        className="w-full py-3.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-bold rounded-xl transition-colors"
      >
        {loading ? 'Création de la commande…' : 'Procéder au paiement →'}
      </button>

      <button
        onClick={onBack}
        className="py-2.5 text-center text-sm sm:text-xs text-slate-400 hover:text-slate-300 transition-colors"
      >
        ← Modifier mes coordonnées
      </button>
    </motion.div>
  )
}

// ─── Formulaire Stripe (interne à <Elements>) ───────────────────────────────
function PaymentForm({ order, email }) {
  const stripe   = useStripe()
  const elements = useElements()
  const [loading, setLoading] = useState(false)
  const [error, setError]   = useState(null)

  async function handlePay(e) {
    e.preventDefault()
    if (!stripe || !elements) return
    setLoading(true)
    setError(null)

    // Résumé pour la page de confirmation (le panier n'est vidé qu'une fois le paiement confirmé)
    rememberOrder({ orderId: order.orderId, total: order.total, email })

    const { error: confirmError } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/order-confirmation?order_id=${order.orderId}`,
      },
    })

    // On n'arrive ici qu'en cas d'erreur immédiate (carte refusée, champ invalide…) : sinon, redirection
    setError(confirmError?.message ?? 'Le paiement n\'a pas pu aboutir.')
    setLoading(false)
  }

  return (
    <form onSubmit={handlePay} className="flex flex-col gap-5">
      <PaymentElement options={{ layout: 'tabs' }} />

      {error && (
        <p className="text-red-400 text-sm bg-red-400/10 rounded-lg p-3">{error}</p>
      )}

      <button
        type="submit"
        disabled={!stripe || loading}
        className="w-full py-3.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
      >
        {loading ? (
          <>
            <span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
            Paiement en cours…
          </>
        ) : (
          `🔒 Commander et payer ${money(order.total)}`
        )}
      </button>

      <p className="text-center text-xs text-slate-600">
        Paiement sécurisé par Stripe. Vos données bancaires ne transitent pas par LumiCut.
      </p>
    </form>
  )
}

// ─── Étape 3 : Paiement Stripe ──────────────────────────────────────────────
// Montant et paiement viennent du serveur (fonction create-order) : rien n'est calculé ici.
function StepPayment({ order, email, onBack }) {
  const stripeOptions = {
    clientSecret: order.clientSecret,
    appearance: {
      theme: 'night',
      variables: {
        colorPrimary:    '#fbbf24',
        colorBackground: '#1e293b',
        colorText:       '#f8fafc',
        borderRadius:    '8px',
      },
    },
  }

  return (
    <motion.div
      key="step-payment"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="flex flex-col gap-6"
    >
      {/* Montant à payer */}
      <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex flex-col gap-1">
        <div className="flex justify-between items-center">
          <span className="text-sm text-slate-400">Montant total</span>
          <span className="text-2xl font-bold text-white">{money(order.total)}</span>
        </div>
        <p className="text-xs text-slate-500">
          Commande n° {order.orderId.slice(0, 8).toUpperCase()} · dont livraison {shippingLabel(order.shipping)}
        </p>
      </div>

      <Elements key={order.clientSecret} stripe={getStripe()} options={stripeOptions}>
        <PaymentForm order={order} email={email} />
      </Elements>

      <button
        onClick={onBack}
        className="py-2.5 text-center text-sm sm:text-xs text-slate-400 hover:text-slate-300 transition-colors"
      >
        ← Retour au récapitulatif
      </button>
    </motion.div>
  )
}

// ─── Page Checkout ──────────────────────────────────────────────────────────
export default function Checkout() {
  const items       = useCartStore(s => s.items)
  const [customer, setCustomer] = useState(savedCustomer)
  const [order, setOrder]       = useState(null)
  // L'étape est notée dans l'historique : le bouton « retour » du téléphone revient à l'étape d'avant,
  // au lieu de quitter la caisse et de perdre l'adresse. Page actualisée pendant le paiement : récapitulatif.
  const { state } = useLocation()
  const navigate = useNavigate()
  const wanted = state?.step ?? 1
  const step = wanted >= 3 && order ? 3 : wanted >= 2 && customer ? 2 : 1
  const openStep = n => navigate('/checkout', { state: { step: n } })

  // Chaque étape s'ouvre en haut de la page
  useEffect(() => { window.scrollTo(0, 0) }, [step])

  // Panier vide → retour au panier
  if (items.length === 0 && step === 1) {
    return <Navigate to="/cart" replace />
  }

  function handleAddressNext(data) {
    setCustomer(data)
    rememberCustomer(data)
    openStep(2)
  }

  function handleRecapNext(createdOrder) {
    setOrder(createdOrder)
    openStep(3)
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <Header minimal />

      <div className="max-w-xl mx-auto px-4 sm:px-6 pt-20 sm:pt-28 pb-12 sm:pb-20">
        <h1 className="mb-5 sm:mb-8 text-center text-2xl font-bold">Finaliser la commande</h1>

        <StepIndicator current={step} />

        <AnimatePresence mode="wait">
          {step === 1 && (
            <StepAddress key="step-1" customer={customer} onNext={handleAddressNext} />
          )}
          {step === 2 && customer && (
            <StepRecap
              key="step-2"
              customer={customer}
              onBack={() => navigate(-1)}
              onNext={handleRecapNext}
            />
          )}
          {step === 3 && order && (
            <StepPayment
              key="step-3"
              order={order}
              email={customer?.email}
              onBack={() => navigate(-1)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
