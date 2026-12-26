import { useEffect, useRef } from 'react'
import { useConfiguratorStore } from '../store/configuratorStore'
import { designFromState } from './panelDesign'
import { stripBandMm } from './stripBand'
import { motifBesideText } from './textRoom'

// Dès qu'un texte est écrit, le motif lui laisse sa place ; texte effacé, il reprend la sienne.
// Un motif déplacé ou tourné par le client n'est jamais touché, ni un design déjà composé (lien partagé).
export function useTextRoom() {
  const { showText, textContent, textSecondary, textFont, textPosition, textSize, textY } = useConfiguratorStore()
  const composed = useRef(Boolean(showText && (textContent || textSecondary)))
  useEffect(() => {
    const s = useConfiguratorStore.getState()
    // À l'ouverture, un texte déjà en place reste comme il est ; il n'est rangé que s'il est modifié
    if (composed.current) { composed.current = false; return }
    const { textRoom } = s
    const ours = textRoom && s.motifScale === textRoom.motifScale && s.motifY === textRoom.motifY
    if (s.motifX !== 0 || s.motifRotation !== 0 || s.textY !== null || !(s.motifY === 0 || ours)) return
    const base = ours ? textRoom.base : s.motifScale
    const place = motifBesideText(designFromState(s), base, stripBandMm(s.lightModel, s.material))
    if (place) s.setMotifTransform({ ...place, textRoom: { ...place, base } })
    else if (ours) s.setMotifTransform({ motifScale: base, motifY: 0, textRoom: null })
  }, [showText, textContent, textSecondary, textFont, textPosition, textSize, textY])
}
