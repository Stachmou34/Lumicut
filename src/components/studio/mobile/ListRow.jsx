// Ligne à toucher sur toute sa largeur : libellé, valeur, prix, et chevron (ou interrupteur)
export default function ListRow({ icon = null, label, value = null, aside = null, onClick, toggled }) {
  const isSwitch = toggled !== undefined
  return (
    <button
      type="button"
      onClick={onClick}
      role={isSwitch ? 'switch' : undefined}
      aria-checked={isSwitch ? toggled : undefined}
      className="w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 text-left active:bg-slate-800/70 transition-colors"
    >
      {icon && <span aria-hidden="true" className="w-7 text-center text-xl">{icon}</span>}
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-medium text-slate-100">{label}</span>
        {value && <span className="block text-sm text-slate-400 leading-snug">{value}</span>}
      </span>
      {aside && <span className="text-sm text-slate-300 tabular-nums whitespace-nowrap">{aside}</span>}
      {isSwitch ? (
        <span aria-hidden="true" className={`relative w-12 h-7 flex-shrink-0 rounded-full transition-colors ${toggled ? 'bg-amber-400' : 'bg-slate-600'}`}>
          <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${toggled ? 'translate-x-5' : ''}`} />
        </span>
      ) : (
        <span aria-hidden="true" className="text-slate-500 text-xl leading-none">›</span>
      )}
    </button>
  )
}

// Groupe de lignes, séparées par un trait
export function ListGroup({ children }) {
  return <div className="rounded-2xl border border-slate-800 bg-slate-800/30 divide-y divide-slate-800 overflow-hidden">{children}</div>
}
