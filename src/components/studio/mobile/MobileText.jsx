import { useEffect } from 'react'
import { useConfiguratorStore } from '../../../store/configuratorStore'
import { SCALE_LIMITS } from '../../../lib/panelEditing'
import { useTextRoom } from '../../../lib/useTextRoom'
import { FONTS, loadFontSheet } from '../../../lib/fonts'
import { Segmented } from '../StepUI'
import { Slider } from '../TextEditor'

const field = 'w-full bg-slate-800 text-slate-100 text-base rounded-xl px-4 py-3 border border-slate-600 focus:outline-none focus:border-amber-400'
const POSITIONS = [{ id: 'top', label: 'Haut' }, { id: 'center', label: 'Centre' }, { id: 'bottom', label: 'Bas' }]
const ALIGNMENTS = [{ id: 'left', label: 'Gauche' }, { id: 'center', label: 'Centre' }, { id: 'right', label: 'Droite' }]

// Seulement les polices qui se découpent à coup sûr : avec les autres, presque chaque prénom perd l'intérieur
// d'une lettre et bloque la commande. Un design venu de l'ordinateur garde la sienne.
const STENCILS = FONTS.filter(f => f.stencil)

// Texte du panneau sur téléphone : on écrit, on choisit une police, c'est tout ; le reste est replié
// notice : alerte de découpe, sous le champ de saisie
export default function MobileText({ notice = null }) {
  const s = useConfiguratorStore()
  useTextRoom()

  // Volet ouvert : le texte est affiché ; refermé sans rien écrire : le panneau reste sans texte
  useEffect(() => {
    const store = useConfiguratorStore.getState
    store().setShowText(true)
    return () => { if (!store().textContent.trim() && !store().textSecondary.trim()) store().setShowText(false) }
  }, [])
  const fonts = STENCILS.some(f => f.id === s.textFont) ? STENCILS : [...STENCILS, ...FONTS.filter(f => f.id === s.textFont)]
  useEffect(() => { loadFontSheet(s.textFont).catch(() => {}) }, [s.textFont])

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <input
          type="text"
          maxLength={30}
          value={s.textContent}
          onChange={e => s.setTextContent(e.target.value)}
          placeholder="Prénom, mot, date…"
          aria-label="Texte du panneau"
          enterKeyHint="done"
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
          className={`${field} pr-14`}
        />
        {s.textContent && (
          <button
            type="button"
            onClick={() => s.setTextContent('')}
            aria-label="Effacer le texte"
            className="absolute right-0 inset-y-0 w-12 text-xl text-slate-400"
          >
            ×
          </button>
        )}
      </div>

      {notice}

      <div className="flex gap-2" role="group" aria-label="Police">
        {fonts.map(f => (
          <button
            key={f.id}
            type="button"
            onClick={() => s.setTextFont(f.id)}
            aria-pressed={s.textFont === f.id}
            aria-label={`Police ${f.label}`}
            className={`flex-1 min-w-0 h-12 px-4 rounded-xl border text-lg text-slate-100 truncate ${s.textFont === f.id ? 'border-amber-400 bg-amber-400/10' : 'border-slate-700 bg-slate-800/60'}`}
            style={{ fontFamily: f.id }}
          >
            {s.textContent || 'Aa'}
          </button>
        ))}
      </div>

      <Segmented options={POSITIONS} value={s.textPosition} onChange={s.setTextPosition} label="Position du texte" />
      <Slider label="Taille" value={s.textSize} min={SCALE_LIMITS.text[0]} max={SCALE_LIMITS.text[1]} step={1} unit="%" onChange={s.setTextSize} />

      <details className="group">
        <summary className="list-none py-2 text-sm text-amber-400 cursor-pointer">
          Plus de réglages <span className="inline-block transition-transform group-open:rotate-90">›</span>
        </summary>
        <div className="flex flex-col gap-4 pt-2">
          <input
            type="text"
            maxLength={40}
            value={s.textSecondary}
            onChange={e => s.setTextSecondary(e.target.value)}
            placeholder="Deuxième ligne (facultatif)"
            aria-label="Deuxième ligne"
            className={field}
          />
          <Segmented options={ALIGNMENTS} value={s.textAlign} onChange={s.setTextAlign} label="Alignement du texte" />
          <Slider label="Espacement" value={s.textLetterSpacing} min={-2} max={10} step={0.5} unit="px" onChange={s.setTextLetterSpacing} />
        </div>
      </details>
    </div>
  )
}
