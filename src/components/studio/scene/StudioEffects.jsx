import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer } from '@react-three/postprocessing'
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing'
import { useDamped } from '../../../lib/useDamped'

// Traitement de l'image de la vue 3D, comme un appareil photo : la scène est calculée en lumière
// linéaire (valeurs au-delà du blanc de l'écran possibles), puis
// 1. bloom : les zones plus lumineuses que le blanc débordent légèrement (éblouissement de l'objectif),
//    au lieu de faire briller tout le halo comme un néon ;
// 2. compression des hautes lumières (Khronos PBR Neutral, conçue pour les visuels de produits) : couleurs
//    fidèles jusqu'aux tons moyens, hautes lumières qui tendent vers le blanc au lieu d'être écrêtées en
//    aplats de couleur.
// 3. léger tramage (moins d'un niveau de l'écran) : les dégradés sombres du soir ne se cassent plus en paliers.
// Le rendu physique (PhysicalRender) pose son image juste avant ces effets : même traitement.
// Les effets sont créés une fois et réglés ensuite : leur ordre dans la chaîne ne change jamais.

// Exposition, comme un appareil photo en réglage automatique : plus longue le soir, dans la pièce sombre.
// adaptation (≥ 1) : l'œil qui s'habitue à la lumière du motif d'un grand panneau (nightAdaptation),
// appliquée le soir et en fondu quand le format change
const EXPOSURE = { night: 1.8, day: 1 }

// Bloom : seuil en luminance linéaire (1 = blanc de l'écran)
const BLOOM = {
  night: { threshold: 0.85, smoothing: 0.4, intensity: 0.55, radius: 0.62 },
  day: { threshold: 1.1, smoothing: 0.3, intensity: 0.25, radius: 0.55 },
}

const StudioEffects = forwardRef(function StudioEffects({ night, adaptation = 1 }, ref) {
  const composer = useRef(null)
  useImperativeHandle(ref, () => composer.current)
  const invalidate = useThree(s => s.invalidate)
  const gl = useThree(s => s.gl)
  const bloom = useMemo(() => new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true }), [])
  const toneMapping = useMemo(() => new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), [])

  useEffect(() => {
    const b = night ? BLOOM.night : BLOOM.day
    bloom.luminanceMaterial.threshold = b.threshold
    bloom.luminanceMaterial.smoothing = b.smoothing
    bloom.intensity = b.intensity
    bloom.mipmapBlurPass.radius = b.radius
    invalidate()
  }, [night, bloom, invalidate])

  // Exposition en fondu (jour, soir, adaptation au format)
  const exposure = useDamped(night ? EXPOSURE.night * adaptation : EXPOSURE.day, 4)
  useFrame(() => {
    gl.toneMappingExposure = exposure.current
    // Passe recréée par la bibliothèque quand la chaîne change : tramage remis au besoin
    composer.current?.passes.forEach(p => { if (p.dithering === false) p.dithering = true })
  })

  useEffect(() => () => {
    bloom.dispose()
    toneMapping.dispose()
  }, [bloom, toneMapping])

  return (
    <EffectComposer ref={composer} multisampling={4} enableNormalPass={false}>
      <primitive object={bloom} />
      <primitive object={toneMapping} />
    </EffectComposer>
  )
})

export default StudioEffects
