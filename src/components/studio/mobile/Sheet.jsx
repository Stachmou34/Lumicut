import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'

// Volet du studio sur téléphone : il recouvre les choix, jamais l'aperçu, pour voir chaque réglage en direct
export default function Sheet({ title, onClose, header = null, children }) {
  const ref = useRef(null)

  // Lecteurs d'écran et clavier : on arrive dans le volet, Échap le referme
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <motion.div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={title}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%', transition: { duration: 0.18, ease: 'easeIn' } }}
      transition={{ type: 'spring', stiffness: 420, damping: 42 }}
      className="absolute inset-0 z-20 flex flex-col bg-slate-900 rounded-t-3xl border-t border-slate-700 focus:outline-none"
    >
      <div className="flex-shrink-0 flex items-center gap-3 pl-5 pr-3 pt-2.5 pb-2">
        <h2 className="flex-1 text-lg font-semibold text-white truncate">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="h-11 px-5 rounded-full bg-slate-100 text-slate-900 text-sm font-semibold"
        >
          OK
        </button>
      </div>
      {header && <div className="flex-shrink-0 px-4 pb-3">{header}</div>}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </motion.div>
  )
}
