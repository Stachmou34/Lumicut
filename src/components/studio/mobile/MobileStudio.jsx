import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useConfiguratorStore } from '../../../store/configuratorStore'
import { useCartStore } from '../../../store/cartStore'
import { computePrice } from '../../../lib/computePrice'
import { formatEuros } from '../../../lib/formatEuros'
import { hasWebGL } from '../../../lib/panelMaterials'
import { isLibraryMotif } from '../../../lib/library/libraryClient'
import { orderBlocker } from '../../../lib/useCutCheckSync'
import { useAddToCart } from '../../../lib/useAddToCart'
import { MOBILE_STEPS, SHEETS, cutNotice, mobileStep, mobileStepIndex, fixTarget } from '../../../lib/mobileSteps'
import PanelPreview from '../PanelPreview'
import LibraryBrowser from '../LibraryBrowser'
import AIAdvisor from '../AIAdvisor'
import GiftWizard from '../GiftWizard'
import ARViewer from '../ARViewer'
import { Segmented } from '../StepUI'
import Sheet from './Sheet'
import SheetContent from './SheetContent'
import MobileSize from './MobileSize'
import MobileFinish from './MobileFinish'
import MobileRecap from './MobileRecap'

const Studio3D = lazy(() => import('../scene/Studio3D'))

const EDIT_TABS = [
  { id: 'text', label: 'Texte' },
  { id: 'style', label: 'Style' },
  { id: 'place', label: 'Position' },
]

// En-tête : retour, les quatre étapes, et le panier dès qu'il contient quelque chose
function TopBar({ index, onBack, onStep }) {
  const count = useCartStore(s => s.items.reduce((n, i) => n + i.quantity, 0))
  return (
    <header className="flex-shrink-0 h-12 flex items-stretch bg-slate-900 border-b border-slate-800">
      <button
        type="button"
        onClick={onBack}
        aria-label={index === 0 ? 'Quitter le studio' : `Étape précédente : ${MOBILE_STEPS[index - 1].label}`}
        className="w-12 h-12 flex-shrink-0 text-3xl leading-none pb-1 text-slate-200"
      >
        ‹
      </button>
      <nav aria-label="Étapes de configuration" className="flex-1 min-w-0">
        <ol className="grid grid-cols-4 h-full gap-1">
          {MOBILE_STEPS.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onStep(s.id)}
                aria-current={i === index ? 'step' : undefined}
                className={`relative w-full h-12 text-sm transition-colors ${i === index ? 'text-white font-semibold' : 'text-slate-400'}`}
              >
                {s.label}
                <span aria-hidden="true" className={`absolute inset-x-1 bottom-1 h-[3px] rounded-full transition-colors duration-300 ${i <= index ? 'bg-amber-400' : 'bg-slate-700'}`} />
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {count > 0 ? (
        <Link to="/cart" aria-label={`Panier (${count} article${count > 1 ? 's' : ''})`} className="relative w-12 h-12 flex-shrink-0 grid place-items-center text-slate-200">
          <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M6 7h12l-1 13H7L6 7Z" strokeLinejoin="round" />
            <path d="M9 7a3 3 0 0 1 6 0" />
          </svg>
          <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-amber-400 text-black text-[10px] font-bold grid place-items-center">{count}</span>
        </Link>
      ) : <span className="w-3 flex-shrink-0" />}
    </header>
  )
}

// Bas de l'écran : le prix et une seule action
function BottomBar({ index, onStep, onFix }) {
  const config = useConfiguratorStore()
  const addToCart = useAddToCart()
  const { total, freeShipping } = computePrice(config)
  const next = MOBILE_STEPS[index + 1]
  const blocker = next ? null : orderBlocker(config)
  const action = next ? () => onStep(next.id) : blocker ? () => onFix(blocker.step) : addToCart
  return (
    <div className="flex-shrink-0 flex items-center gap-4 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-slate-900 border-t border-slate-800">
      <div>
        <div className="text-xl font-semibold tabular-nums text-white leading-tight whitespace-nowrap">{formatEuros(total, { cents: true })}</div>
        <div className="text-xs text-slate-400 whitespace-nowrap">{freeShipping ? 'TTC, port offert' : 'TTC, hors port'}</div>
      </div>
      <button
        type="button"
        onClick={action}
        disabled={Boolean(blocker && !blocker.step)}
        className="flex-1 h-[52px] rounded-full bg-amber-400 active:bg-amber-300 disabled:bg-slate-700 disabled:text-slate-400 text-black text-base font-semibold transition-colors"
      >
        {next ? `Suivant : ${next.label}` : blocker ? blocker.label : 'Ajouter au panier'}
      </button>
    </div>
  )
}

// Studio sur téléphone : un aperçu dégagé, un choix par écran, une action en bas.
// Étape et volet ouverts sont notés dans l'historique : le bouton « retour » du téléphone ferme le volet,
// puis revient à l'étape d'avant, au lieu de quitter le studio.
export default function MobileStudio({ sharedBanner, onCloseBanner }) {
  const location = useLocation()
  const navigate = useNavigate()
  const step = mobileStep(location.state?.step)
  const index = mobileStepIndex(step.id)
  const sheet = SHEETS[location.state?.sheet] ? location.state.sheet : null

  const cutCheck = useConfiguratorStore(s => s.cutCheck)
  const previewMode = useConfiguratorStore(s => s.previewMode)
  const styled = useConfiguratorStore(s => isLibraryMotif(s.motifId) && s.libraryStyles !== false)
  const [view, setView] = useState({ id: null, n: 0 })
  const [physical, setPhysical] = useState(false)
  const [overlay, setOverlay] = useState(null) // 'ar' | 'gift' | 'advisor' : plein écran
  const webgl = hasWebGL()
  const show3D = webgl && previewMode === '3d'
  const editing = sheet === 'text' || sheet === 'place'
  const editTabs = EDIT_TABS.filter(t => t.id !== 'style' || styled)

  const scroller = useRef(null)
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [step.id])

  // L'ancien lien partagé n'est pas repris : seule la page compte
  const open = (state, options) => navigate('/studio', { ...options, state })
  const goTo = id => {
    if (id === step.id && !sheet) return
    // Depuis un volet, l'étape remplace le volet dans l'historique
    open({ step: id, inside: true }, { replace: Boolean(sheet) })
  }
  const openSheet = id => open({ step: step.id, sheet: id, inside: true }, { replace: Boolean(sheet) })
  const leaving = useRef(null)
  const closeSheet = () => {
    // Un double appui ne doit pas reculer deux fois
    if (!sheet || leaving.current === location.key) return
    leaving.current = location.key
    if (location.state?.inside) navigate(-1)
    else open({ step: step.id }, { replace: true })
  }
  const back = () => {
    if (index === 0) navigate('/')
    else if (location.state?.inside) navigate(-1)
    else open({ step: MOBILE_STEPS[index - 1].id }, { replace: true })
  }
  const fix = target => {
    const t = fixTarget(target, cutCheck)
    if (t.sheet) openSheet(t.sheet)
    else goTo(t.step)
  }
  const openOverlay = id => () => { closeSheet(); setOverlay(id) }

  const notice = cutNotice(cutCheck)
  const shot = SHEETS[sheet]?.shot ?? step.shot

  return (
    <div className="flex flex-col h-dvh overflow-hidden bg-slate-950 text-slate-100">
      <TopBar index={index} onBack={back} onStep={goTo} />

      <div className="flex-1 min-h-0 flex flex-col landscape:flex-row">
        <section aria-label="Aperçu" className="relative h-[38dvh] flex-shrink-0 landscape:h-auto landscape:w-[46%] overflow-hidden">
          {show3D ? (
            // En attendant la 3D (connexion lente), le panneau s'affiche déjà à plat
            <Suspense fallback={<PanelPreview editable={false} />}>
              <Studio3D compact focus={step.id} shot={shot} view={view} editable={editing} physicalOn={physical} />
            </Suspense>
          ) : (
            <PanelPreview editable={editing} />
          )}

          {/* Deux commandes, pas plus : modifier le dessin, régler la vue */}
          {!sheet && step.id === 'motif' && (
            <button
              type="button"
              onClick={() => openSheet('text')}
              className="absolute bottom-3 left-3 h-11 px-4 rounded-full bg-slate-900/85 backdrop-blur border border-slate-600 text-sm font-medium text-white"
            >
              ✎ Personnaliser
            </button>
          )}
          {!sheet && (
            <button
              type="button"
              onClick={() => openSheet('view')}
              aria-label="Régler l’aperçu : angle, jour ou nuit, pièce"
              className="absolute bottom-3 right-3 w-11 h-11 grid place-items-center rounded-full bg-slate-900/85 backdrop-blur border border-slate-600 text-white"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" strokeLinejoin="round" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          )}
          {/* Le contrôle de découpe ne se montre que s'il y a quelque chose à corriger */}
          {(notice === 'blocked' || notice === 'fix') && !sheet && (
            <button
              type="button"
              onClick={() => openSheet('check')}
              className={`absolute top-3 left-3 h-11 px-4 rounded-full backdrop-blur border text-sm font-medium ${notice === 'blocked' ? 'bg-red-900/85 border-red-500/60 text-red-100' : 'bg-amber-900/85 border-amber-500/60 text-amber-100'}`}
            >
              ⚠ {notice === 'blocked' ? 'Découpe impossible' : 'Découpe à vérifier'} · Corriger
            </button>
          )}
        </section>

        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
          <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto overscroll-contain" inert={sheet ? '' : undefined}>
            <motion.div
              key={step.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="px-4 pt-4 pb-6"
            >
              {sharedBanner && (
                <p className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-amber-400/10 pl-4 text-sm text-amber-200">
                  Un design partagé avec vous
                  <button type="button" onClick={onCloseBanner} aria-label="Fermer" className="w-11 h-11 text-lg">×</button>
                </p>
              )}
              {step.id === 'motif' && <LibraryBrowser onIdeas={() => openSheet('ideas')} />}
              {step.id === 'size' && <MobileSize />}
              {step.id === 'finish' && <MobileFinish onSheet={openSheet} />}
              {step.id === 'recap' && <MobileRecap onStep={goTo} onSheet={openSheet} onAR={() => setOverlay('ar')} />}
            </motion.div>
          </div>
          <div inert={sheet ? '' : undefined}>
            <BottomBar index={index} onStep={goTo} onFix={fix} />
          </div>

          <AnimatePresence>
            {sheet && (
              <Sheet
                key={['text', 'style', 'place'].includes(sheet) ? 'edit' : sheet}
                title={SHEETS[sheet].title}
                onClose={closeSheet}
                header={['text', 'style', 'place'].includes(sheet)
                  ? <Segmented options={editTabs} value={sheet} onChange={openSheet} label="Que modifier ?" />
                  : null}
              >
                <SheetContent
                  sheet={sheet}
                  onSheet={openSheet}
                  onGift={openOverlay('gift')}
                  onAdvisor={openOverlay('advisor')}
                  view={{
                    webgl,
                    view: view.id ?? shot,
                    onView: id => setView(v => ({ id, n: v.n + 1 })),
                    physical,
                    onPhysical: () => setPhysical(v => !v),
                  }}
                />
              </Sheet>
            )}
          </AnimatePresence>
        </div>
      </div>

      <GiftWizard show={overlay === 'gift'} onClose={() => setOverlay(null)} />
      <ARViewer show={overlay === 'ar'} onClose={() => setOverlay(null)} />
      <AIAdvisor open={overlay === 'advisor'} onClose={() => setOverlay(null)} />
    </div>
  )
}
