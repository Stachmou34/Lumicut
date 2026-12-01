import * as THREE from 'three'
import { Pass } from 'postprocessing'

// Image du rendu physique posée sur l'image temps réel, dans la chaîne d'effets de la vue 3D :
// juste après le rendu de la scène, avant le bloom et la compression des hautes lumières. Les deux
// rendus passent ainsi par les mêmes effets et le passage de l'un à l'autre se fait en fondu.
//
// Débruitage. Le tracé de chemins reste granuleux longtemps : le soir, sur un mur éclairé par la lampe, un
// grain se voit encore après des centaines d'échantillons par pixel (le grain ne baisse qu'en racine du
// nombre d'échantillons). On s'appuie sur l'image temps réel (même scène, même lumière, calée sur la
// physique, et nette) :
// 1. filtre « à trous » (comme les débruiteurs des moteurs de rendu) : trois passes de plus en plus larges
//    (pas de 1, 2 puis 4 texels, noyau 5 × 5), où chaque pixel n'est moyenné qu'avec ses voisins de même
//    couleur dans l'image temps réel : le grain disparaît sans traverser les contours (découpes du motif,
//    bords du panneau, meubles) ;
// 2. ce filtre est appliqué à l'image physique et, avec exactement les mêmes poids, à l'image temps réel ;
//    leur rapport, lisse, corrige l'image temps réel nette : la lumière vient du calcul physique, les
//    détails fins (veinage du bois, tranches des découpes) de l'image temps réel, sans grain ni flou.
// L'image du traceur est en lumière linéaire, à virgule flottante, sans filtrage : on la lit texel par texel,
// en écrêtant les rares pixels aberrants (lucioles).

// Luminance au-delà de laquelle un pixel isolé est ramené (bien au-dessus du blanc de l'écran)
const MAX_LUMA = 24
// Passes du filtre (pas de 1, 2, 4 texels)
const ITERATIONS = 3
// Écart de couleur toléré dans l'image temps réel (couleurs comprimées, 0 → 1)
const GUIDE_SIGMA = 0.06
// Lumière minimale du rapport (lumière linéaire) : là où l'image temps réel est noire, l'image physique
// filtrée est reprise telle quelle
const RATIO_FLOOR = 0.003

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`

// Image temps réel à la définition du traceur : moyenne de quatre points dans chaque texel, comme le traceur
// qui moyenne ses rayons sur toute la surface du texel (pas de liseré le long des contours nets), écrêtée
// comme lui (les LED vues de face gardent ainsi leur éclat dans le rapport des deux images)
const guideShader = /* glsl */ `
  precision highp float;
  uniform sampler2D raster;
  uniform vec2 size;           // définition du traceur (texels)
  uniform float maxLuma;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  void main() {
    vec2 uv = gl_FragCoord.xy / size;
    vec2 o = 0.25 / size;
    vec3 c = 0.25 * (texture2D(raster, uv + vec2(-o.x, -o.y)).rgb + texture2D(raster, uv + vec2(o.x, -o.y)).rgb
      + texture2D(raster, uv + vec2(-o.x, o.y)).rgb + texture2D(raster, uv + vec2(o.x, o.y)).rgb);
    float l = dot(c, LUMA);
    gl_FragColor = vec4(l > maxLuma ? c * (maxLuma / l) : c, 1.0);
  }
`

// Une passe du filtre, à la définition du traceur. source : image à filtrer (accumulation du traceur,
// image guide, ou passe précédente) ; guide : image temps réel à la même définition
const atrousShader = /* glsl */ `
  precision highp float;
  uniform sampler2D source;
  uniform sampler2D guide;
  uniform float stride;
  uniform float maxLuma;
  uniform float guideSigma;
  varying vec2 vUv;

  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  const float K[3] = float[3](0.375, 0.25, 0.0625);

  // Couleur comprimée (hautes lumières ramenées) pour comparer des pixels clairs et sombres
  vec3 compress(vec3 c) {
    return c / (1.0 + dot(c, LUMA));
  }
  vec3 sourceAt(ivec2 px) {
    vec3 c = texelFetch(source, px, 0).rgb;
    float l = dot(c, LUMA);
    return l > maxLuma ? c * (maxLuma / l) : c;
  }

  void main() {
    ivec2 last = textureSize(guide, 0) - 1;
    ivec2 p = clamp(ivec2(gl_FragCoord.xy), ivec2(0), last);
    vec3 g0 = compress(texelFetch(guide, p, 0).rgb);
    int s = int(stride);
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int j = -2; j <= 2; j++) {
      for (int i = -2; i <= 2; i++) {
        ivec2 q = clamp(p + ivec2(i, j) * s, ivec2(0), last);
        vec3 g = compress(texelFetch(guide, q, 0).rgb) - g0;
        float w = K[abs(i)] * K[abs(j)] * exp(-dot(g, g) / (2.0 * guideSigma * guideSigma));
        sum += sourceAt(q) * w;
        total += w;
      }
    }
    gl_FragColor = vec4(sum / max(total, 1e-6), 1.0);
  }
`

// Image finale : image temps réel corrigée par le rapport des deux images filtrées, en fondu
const compositeShader = /* glsl */ `
  precision highp float;
  uniform sampler2D raster;
  uniform sampler2D traced;    // image physique filtrée
  uniform sampler2D guide;     // image temps réel filtrée avec les mêmes poids
  uniform float opacity;
  uniform float floorLight;
  varying vec2 vUv;

  void main() {
    vec3 base = texture2D(raster, vUv).rgb;
    vec3 t = texture2D(traced, vUv).rgb;
    vec3 g = texture2D(guide, vUv).rgb;
    vec3 physical = max((base + floorLight) * (t + floorLight) / (g + floorLight) - floorLight, 0.0);
    gl_FragColor = vec4(mix(base, physical, opacity), 1.0);
  }
`

function createTarget() {
  return new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  })
}

export class PathTracerPass extends Pass {
  constructor() {
    super('PathTracerPass')
    const material = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    })
    this.guideMaterial = material(guideShader, {
      raster: { value: null },
      size: { value: new THREE.Vector2(1, 1) },
      maxLuma: { value: MAX_LUMA },
    })
    this.atrous = material(atrousShader, {
      source: { value: null },
      guide: { value: null },
      stride: { value: 1 },
      maxLuma: { value: MAX_LUMA },
      guideSigma: { value: GUIDE_SIGMA },
    })
    this.composite = material(compositeShader, {
      raster: { value: null },
      traced: { value: null },
      guide: { value: null },
      opacity: { value: 0 },
      floorLight: { value: RATIO_FLOOR },
    })
    this.fullscreenMaterial = this.composite
    // Images intermédiaires, à la définition du traceur : image guide, puis deux pour filtrer l'image
    // physique et deux pour filtrer l'image guide
    this.targets = Array.from({ length: 5 }, createTarget)
    // Image du traceur (texture de son accumulation), opacité du fondu (0 : rendu temps réel seul)
    // et nombre d'échantillons déjà calculés (pour information)
    this.map = null
    this.opacity = 0
    this.samples = 0
  }

  draw(renderer, material, target) {
    this.fullscreenMaterial = material
    renderer.setRenderTarget(target)
    renderer.render(this.scene, this.camera)
  }

  // Filtre une image à la définition du traceur ; renvoie la texture filtrée
  filter(renderer, source, guide, pair) {
    const u = this.atrous.uniforms
    u.guide.value = guide
    let input = source
    for (let k = 0; k < ITERATIONS; k++) {
      u.source.value = input
      u.stride.value = 2 ** k
      this.draw(renderer, this.atrous, pair[k % 2])
      input = pair[k % 2].texture
    }
    return input
  }

  render(renderer, inputBuffer, outputBuffer) {
    // Rien à poser : l'image temps réel passe telle quelle au passage suivant
    this.needsSwap = Boolean(this.map) && this.opacity > 0
    if (!this.needsSwap) return
    const width = this.map.image?.width ?? 1
    const height = this.map.image?.height ?? 1
    for (const t of this.targets) {
      if (t.width !== width || t.height !== height) t.setSize(width, height)
    }
    const [guideTarget, a, b, c, d] = this.targets
    this.guideMaterial.uniforms.raster.value = inputBuffer.texture
    this.guideMaterial.uniforms.size.value.set(width, height)
    this.draw(renderer, this.guideMaterial, guideTarget)
    const traced = this.filter(renderer, this.map, guideTarget.texture, [a, b])
    const guide = this.filter(renderer, guideTarget.texture, guideTarget.texture, [c, d])

    const u = this.composite.uniforms
    u.raster.value = inputBuffer.texture
    u.traced.value = traced
    u.guide.value = guide
    u.opacity.value = this.opacity
    this.draw(renderer, this.composite, this.renderToScreen ? null : outputBuffer)
  }

  // Libère les matériaux et les images intermédiaires de la passe : les textures affichées appartiennent
  // au traceur et à la chaîne d'effets (le dispose() de Pass libérerait aussi les textures qu'elle référence)
  dispose() {
    this.map = null
    this.guideMaterial.dispose()
    this.atrous.dispose()
    this.composite.dispose()
    for (const t of this.targets) t.dispose()
  }
}
