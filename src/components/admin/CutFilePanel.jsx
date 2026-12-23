import { useEffect, useMemo, useState } from 'react'
import { orderPanels, prepareCutFiles, cutFileName, downloadBlob, savedSettings, saveSettings, parseSetting } from '../../lib/workshop'
import { CUT_LAYERS, FOLD_LAYER } from '../../lib/cutFiles'
import { isFolded } from '../../lib/panelProfile'
import { materialLabel } from '../../lib/materials'
import { hasWhiteBack } from '../../lib/panelMaterials'

const num = (v, digits = 1) => Number(v.toFixed(digits)).toLocaleString('fr-FR')

// Un panneau : préparation à la demande (quelques secondes en XL), aperçu, pièces, téléchargement
function PanelFiles({ panel, settings }) {
  const [state, setState] = useState({ status: 'idle' })
  // Un réglage change les pièces : un fichier déjà préparé n'est plus bon
  useEffect(() => { setState({ status: 'idle' }) }, [settings, panel])

  const prepare = async () => {
    setState({ status: 'busy' })
    // Laisse s'afficher « Préparation… » avant le calcul
    await new Promise(r => setTimeout(r, 30))
    try {
      setState({ status: 'ready', files: await prepareCutFiles(panel, settings) })
    } catch (err) {
      setState({ status: 'error', error: err.message })
    }
  }

  const { files } = state
  const preview = useMemo(() => files && `data:image/svg+xml;charset=utf-8,${encodeURIComponent(files.preview)}`, [files])

  return (
    <div className="bg-gray-800 rounded-lg px-3 py-3 text-sm space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-white font-medium">
          {panel.quantity} × {panel.name}
          <span className="text-gray-400 font-normal"> · {num(panel.design.width)} × {num(panel.design.height)} cm</span>
        </span>
        {state.status !== 'ready' && (
          <button
            type="button"
            onClick={prepare}
            disabled={state.status === 'busy'}
            className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:bg-gray-700 text-white text-sm rounded-lg transition-colors whitespace-nowrap"
          >
            {state.status === 'busy' ? 'Préparation…' : 'Préparer le fichier'}
          </button>
        )}
      </div>

      {state.status === 'error' && <p role="alert" className="text-red-300">⚠️ {state.error}</p>}

      {files && (
        <>
          {files.warnings.map(w => <p key={w} role="alert" className="text-amber-300">⚠️ {w}</p>)}
          <img src={preview} alt="Aperçu des pièces à découper" className="w-full max-h-96 object-contain bg-white rounded-lg p-2" />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
            {CUT_LAYERS.filter(l => files.fold || l.id !== FOLD_LAYER).map(l => (
              <span key={l.id} className="inline-flex items-center gap-1.5">
                <svg viewBox="0 0 16 4" className="w-4 h-1 rounded bg-white" aria-hidden="true"><rect width="16" height="4" fill={l.color} /></svg>
                {l.label}
              </span>
            ))}
          </div>
          <ul className="text-gray-300 text-xs space-y-0.5">
            {files.pieces.map(p => (
              <li key={p.id}>
                {p.label} : {num(p.bounds[2] - p.bounds[0])} × {num(p.bounds[3] - p.bounds[1])} mm
                {p.folds.length > 0 && ` (${num(p.width)} × ${num(p.height)} mm une fois pliée)`}
                {p.id === 'facade' && ` · ${p.openings.length} découpe${p.openings.length > 1 ? 's' : ''}, ${p.circles.length} trou${p.circles.length > 1 ? 's' : ''}`}
              </li>
            ))}
          </ul>
          {files.fold && (
            <p className="text-gray-300 text-xs">
              4 plis à 90° vers l’arrière, axe à {num(files.pieces[0].folds[0][0][1] - files.pieces[0].bounds[1])} mm du bord de la plaque
              (rayon intérieur {num(files.fold.radiusMm)} mm, perte au pli {num(files.fold.lossMm, 2)} mm).
              Désactivez le calque des plis dans le logiciel du laser.
            </p>
          )}
          <p className="text-gray-400 text-xs">
            Plaque : {materialLabel(files.material)}, {num(files.thicknessMm)} mm{hasWhiteBack(files.material) ? ', dos blanc' : ''}.
            {' '}Planche {num(files.width, 0)} × {num(files.height, 0)} mm, {num(files.lengthMm / 1000)} m de découpe.
            {panel.quantity > 1 && ` À découper ${panel.quantity} fois.`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadBlob(files.dxf, cutFileName(panel, files, 'dxf'), 'application/dxf')}
              className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg transition-colors"
            >
              ⬇ DXF
            </button>
            <button
              type="button"
              onClick={() => downloadBlob(files.svg, cutFileName(panel, files, 'svg'), 'image/svg+xml')}
              className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
            >
              ⬇ SVG
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// Réglage de l'atelier, enregistré en quittant le champ ; une saisie hors limites est ignorée
function Setting({ label, name, settings, onChange, placeholder }) {
  const show = v => (v == null ? '' : String(v).replace('.', ','))
  const [draft, setDraft] = useState(() => show(settings[name]))
  const commit = () => {
    const v = parseSetting(name, draft)
    if (v !== undefined && v !== settings[name]) onChange({ ...settings, [name]: v })
    setDraft(show(v === undefined ? settings[name] : v))
  }
  return (
    <label className="flex items-center gap-2 text-sm text-gray-300">
      <span className="flex-1">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        placeholder={placeholder}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="w-20 bg-gray-800 border border-gray-700 text-white rounded-lg px-2 py-1 text-right focus:outline-none focus:border-violet-500"
      />
      mm
    </label>
  )
}

// Fichiers de découpe d'une commande : un par panneau, en millimètres réels, kerf et plis de l'atelier compris
export default function CutFilePanel({ order }) {
  const panels = useMemo(() => orderPanels(order), [order])
  const [settings, setSettings] = useState(savedSettings)
  const folded = panels.some(p => isFolded(p.design.material))
  const change = next => {
    setSettings(next)
    saveSettings(next)
  }

  return (
    <section>
      <h3 className="text-gray-300 font-semibold text-sm mb-3 uppercase tracking-wider">Fichiers de découpe</h3>
      <div className="space-y-2">
        <Setting label="Kerf (largeur du trait du laser)" name="kerfMm" settings={settings} onChange={change} />
        <p className="text-gray-500 text-xs">
          Pour le mesurer : découpez un carré de 100 mm sans compensation. S’il mesure 99,8 mm, le kerf est de 0,2 mm.
          Laissez la compensation du logiciel du laser à zéro : elle est déjà dans le fichier. Dessin en millimètres.
        </p>
        {folded && (
          <>
            <Setting label="Rayon intérieur du pli" name="radiusMm" settings={settings} onChange={change} placeholder="4" />
            <Setting label="Perte au pli" name="lossMm" settings={settings} onChange={change} placeholder="calculée" />
            <p className="text-gray-500 text-xs">
              Pour mesurer la perte : pliez à 90° une chute de 100 mm de long, de la même plaque, puis additionnez les deux
              cotes extérieures. Si elles font 106,6 mm, la perte est de 6,6 mm. Champ vide : valeur calculée d’après le rayon.
            </p>
          </>
        )}
        {panels.map(panel => <PanelFiles key={panel.key} panel={panel} settings={settings} />)}
      </div>
    </section>
  )
}
