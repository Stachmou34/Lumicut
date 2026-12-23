import { useEffect, useId, useMemo, useState } from 'react'
import { deserializeDesign } from '../../lib/designSerializer'
import { ensureFont } from '../../lib/fonts'
import { panelDrawing, recolor, MATERIAL_COLORS } from '../../lib/panelDrawing'

// Vignette d'un panneau du panier, dessinée à partir de l'article : motif figé, texte, matière et couleur de lumière.
// Rien n'est affiché pour un article trop ancien pour contenir son dessin.
export default function PanelThumb({ config, className = '' }) {
  const uid = useId().replace(/:/g, '')
  const design = useMemo(() => (config.design ? deserializeDesign(config.design) : null), [config.design])
  const [, setFontReady] = useState(false)
  const text = design?.showText ? `${design.textContent ?? ''}${design.textSecondary ?? ''}` : ''

  // La place du texte dépend de sa police : nouveau dessin quand elle est chargée
  useEffect(() => {
    if (text) ensureFont(design.textFont, text).then(() => setFontReady(true))
  }, [design, text])

  if (!design || !config.motif?.svg) return null
  const drawing = panelDrawing(design, config.motif)
  const { panel, border } = MATERIAL_COLORS[design.material] ?? MATERIAL_COLORS['acrylic-black']
  const gradient = design.ledMode === 'gradient' && design.ledGradient?.length > 1 ? design.ledGradient : null
  const light = gradient ? `url(#light-${uid})` : (design.ledColor ?? '#ffa757')
  const [x, y, w, h] = drawing.viewBox.split(' ')

  return (
    <svg viewBox={drawing.viewBox} role="img" aria-label={`Aperçu : ${config.motif.name ?? 'panneau'}`} className={className}>
      {gradient && (
        <defs>
          <linearGradient id={`light-${uid}`} gradientUnits="userSpaceOnUse" x1={x} x2={Number(x) + Number(w)} y1="0" y2="0">
            {gradient.map((c, i) => <stop key={i} offset={i / (gradient.length - 1)} stopColor={c} />)}
          </linearGradient>
        </defs>
      )}
      <rect x={x} y={y} width={w} height={h} fill={panel} stroke={border} strokeWidth="4" />
      {/* Bois clair assombri, comme le soir : la lumière y reste lisible */}
      {design.material === 'birch-plywood' && <rect x={x} y={y} width={w} height={h} fill="black" opacity="0.45" />}
      {/* Traits fins (1,6 mm en vrai) épaissis d'un pixel : ils disparaîtraient à cette taille */}
      <g
        stroke={light}
        strokeWidth="0.8"
        className="[&_path:not([stroke])]:[vector-effect:non-scaling-stroke]"
        transform={drawing.motifTransform}
        dangerouslySetInnerHTML={{ __html: recolor(drawing.motifMarkup, light) }}
      />
      {text && (
        <g transform={drawing.textTransform} fill={light}>
          {design.textContent && <text {...drawing.mainText}>{design.textContent}</text>}
          {design.textSecondary && <text {...drawing.subText}>{design.textSecondary}</text>}
        </g>
      )}
    </svg>
  )
}
