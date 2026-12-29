import { Filaments } from './Filaments'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { AdditiveBlending, Group, MathUtils, Mesh, Points, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import * as shader from './shaders'

interface SceneProps {
  angle: { current: number }
  progress: { current: number }
  redraw: { current: () => void }
  paused: boolean
  onReady: () => void
  onFailure: () => void
  active: boolean
}

const lesion = new Vector3(51, 14, -30)
const levels = [0, 1, 2, 3, 4, 5, 6]
const dust = { DUST: 1 }
// Start the sections alongside the compressed mesh instead of waiting for Suspense.
useLoader.preload(TextureLoader, '/sections.webp')

function particles(cortex: Mesh, count: number, ambient: boolean) {
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  const point = new Vector3()
  const sampler = ambient ? null : new MeshSurfaceSampler(cortex).build()
  for (let i = 0; i < count; i++) {
    seeds[i] = Math.random()
    if (sampler) {
      sampler.sample(point)
      point.multiplyScalar(1.007 / 32)
    } else {
      const t = Math.random() * Math.PI * 2
      const r = 1 + .31 * Math.random() ** 2
      point.set(100*Math.random()-60, 65*r*Math.cos(t) + 10*Math.sin(3*t), 109*r*Math.sin(t))
    }
    point.toArray(positions, i * 3)
  }
  return { positions, seeds }
}

function Anatomy({ active, angle, progress, paused, redraw, onReady, onFailure, onSlow }: SceneProps & {onSlow: () => void}) {
  const gltf = useLoader(GLTFLoader, '/anatomy.glb', loader => loader.setMeshoptDecoder(MeshoptDecoder))
  const atlas = useLoader(TextureLoader, '/sections.webp')
  const cortex = gltf.scene.getObjectByName('Cortex') as Mesh
  const root = useRef<Group>(null!)
  const body = useRef<Group>(null!)
  const stack = useRef<Group>(null!)
  const halo = useRef<Mesh>(null!)
  const renderer = useThree(state => state.gl)
  const invalidate = useThree(state => state.invalidate)
  const aim = useRef({ x: 0, y: 0 })
  const performance = useRef({ frames: 0, elapsed: 0 })
  const low = useRef(false)
  const points = useMemo(() => [
    particles(cortex, 30000, false), particles(cortex, 3200, true),
  ], [cortex])
  const uniforms = useMemo(() => ({
    time: { value: 0 }, cut: { value: 0 }, density: { value: 1 },
    lesion: { value: lesion }, hideTumor: { value: 0 }, focus: { value: 0 }, atlas: { value: atlas },
  }), [atlas])
  const layers = useMemo(() => levels.map(layer => ({ ...uniforms, layer: { value: layer } })), [uniforms])

  useEffect(() => {
    redraw.current = invalidate
    invalidate()
    return () => { redraw.current = () => {} }
  }, [active, paused, redraw, invalidate])

  useEffect(() => {
    const canvas = renderer.domElement
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || paused || e.buttons || progress.current > .9) return
      aim.current.x = e.clientX / innerWidth - .5
      aim.current.y = e.clientY / innerHeight - .5
    }
    canvas.addEventListener('webglcontextlost', onFailure)
    window.addEventListener('pointermove', move)
    const frame = requestAnimationFrame(onReady)
    return () => {
      window.removeEventListener('pointermove', move)
      canvas.removeEventListener('webglcontextlost', onFailure)
      cancelAnimationFrame(frame)
    }
  }, [renderer, onReady, onFailure, paused, progress])

  useFrame(({ size: { width, height }, camera }, delta) => {
    const dt = paused ? 0 : Math.min(delta, .06)
    const t = uniforms.time.value += dt
    const perf = performance.current
    const p = progress.current
    if (!paused && !low.current && p < .87 && t > .35 && delta < 1) {
      perf.frames++
      perf.elapsed += delta
      if (perf.elapsed > 1.5) {
        if (perf.frames / perf.elapsed < 36) {
          low.current = true
          for (const child of body.current.children) {
            if (child instanceof Points) {
              const { geometry } = child
              geometry.setDrawRange(0, geometry.attributes.position.count / 2)
            }
          }
          onSlow()
        }
        perf.frames = perf.elapsed = 0
      }
    }
    const smooth = MathUtils.smoothstep
    const cut = smooth(p, .16, .87)
    const slide = smooth(p, .74, 1.46)
    const spread = smooth(p, .4, 1.18)
    const focus = smooth(p, 1.7, 2.35) * (1 - smooth(p, 2.77, 3.48))
    const phone = width <= 720 && height >= width
    const short = height < 580 && width > height
    const heroX = short ? -.25 : 0
    const heroY = short ? -.06 : phone ? .16 : .115
    const heroHeight = short ? .71 : phone ? .39 : Math.min(.56, .74 - 128 / height)
    const scale = Math.min(width * (short ? .45 : .91) / 178, height * heroHeight / 130)
    const storyScale = phone ? Math.min(width / 300, height / 755) : Math.min(width / 602, height / 371)
    const zoom = Math.sin(Math.PI * smooth(p, 0, .87)) * .14
    root.current.position.set(width * MathUtils.lerp(heroX, phone ? 0 : .245, slide),
      height * MathUtils.lerp(heroY, phone ? .22 : -.02, smooth(p, 0, 1.46)), 0)
    root.current.scale.setScalar(MathUtils.lerp(scale, storyScale, smooth(p, .35, 1.26)) * (1 + zoom + .14*focus + .005*Math.sin(t*1.1)))
    const orbit = MathUtils.degToRad(angle.current) + .11*Math.sin(.26*t) + .2*aim.current.x
    const yaw = -1.36 + orbit * (1 - cut) + .70*cut + .16*(p-1)*slide
    const tilt = .075 + .15*aim.current.y*(1-cut) + .17*cut
    const r = root.current.rotation
    const targetYaw = MathUtils.lerp(yaw, 0, focus)
    const targetTilt = MathUtils.lerp(tilt, 1.39, focus)
    r.y = paused ? targetYaw : MathUtils.damp(r.y, targetYaw, 12, dt)
    r.x = paused ? targetTilt : MathUtils.damp(r.x, targetTilt, 12, dt)
    // The static sections only need a frame on scroll or while the camera settles.
    if (!paused && (cut < 1 || Math.abs(targetYaw-r.y) + Math.abs(targetTilt-r.x) > .0005)) invalidate()
    body.current.visible = cut < 1
    stack.current.visible = cut > .22
    stack.current.children.forEach((plane, index) => {
      plane.position.y = (index - 3 - focus) * (14 + 20*spread)
      plane.visible = index === 4 || focus < 1
    })
    halo.current.quaternion.copy(root.current.quaternion).invert().multiply(camera.quaternion)
    uniforms.cut.value = cut
    uniforms.density.value = renderer.getPixelRatio() * Math.min(1.25, scale / 3.8)
    uniforms.focus.value = focus
    uniforms.hideTumor.value = smooth(p, 2.21, 2.54) * (1 - smooth(p, 2.77, 3.05))
  })

  return (
    <group ref={root} rotation={[.1,-1.32,0]}>
      <group ref={body}>
        <Filaments time={uniforms.time} cut={uniforms.cut} />
        {gltf.scene.children.map(item => (
          <mesh key={item.name} geometry={(item as Mesh).geometry} scale={1/32}>
            <shaderMaterial transparent onUpdate={material => { material.uniforms = uniforms }}
              vertexShader={shader.surfaceVertex} fragmentShader={shader.surfaceFragment} />
          </mesh>
        ))}
        {points.map(({ positions, seeds }, i) => (
          <points key={i} renderOrder={2}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[positions, 3]} />
              <bufferAttribute attach="attributes-seed" args={[seeds, 1]} />
            </bufferGeometry>
            <shaderMaterial onUpdate={material => { material.uniforms = uniforms }} transparent blending={AdditiveBlending} depthWrite={false}
              defines={i ? dust : undefined} vertexShader={shader.pointVertex} fragmentShader={shader.pointFragment} />
          </points>
        ))}
        <mesh position={lesion} renderOrder={4}>
          <icosahedronGeometry args={[10.8, 16]} />
          <shaderMaterial onUpdate={material => { material.uniforms = uniforms }} transparent depthWrite={false} depthTest={false}
            vertexShader={shader.tumorVertex} fragmentShader={shader.tumorFragment} />
        </mesh>
        <mesh ref={halo} position={lesion} renderOrder={5}>
          <planeGeometry args={[80,80]} />
          <shaderMaterial onUpdate={material => { material.uniforms = uniforms }} transparent depthWrite={false} depthTest={false}
            blending={AdditiveBlending} vertexShader={shader.planeVertex} fragmentShader={shader.glowFragment} />
        </mesh>
      </group>
      <group ref={stack}>
        {layers.map((layer, i) => (
          <mesh key={i} rotation={[-Math.PI / 2,0,0]} renderOrder={i+6}>
            <planeGeometry args={[200,200]} />
            <shaderMaterial onUpdate={material => { material.uniforms = layer }} transparent depthWrite={false} depthTest={false}
              vertexShader={shader.planeVertex} fragmentShader={shader.sectionFragment} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

// Bound the drawing buffer even when a window moves to a larger monitor.
function pixelRatio() {
  return Math.min(devicePixelRatio, 1.5, Math.sqrt(2_100_000 / (innerWidth * innerHeight)))
}

export default function BrainScene({active, ...props}: SceneProps) {
  const [dpr, setDpr] = useState(pixelRatio)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const resize = () => setDpr(pixelRatio())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  return (
    <Canvas orthographic camera={{ position: [0,0,2000], far: 5000 }}
      dpr={slow ? Math.min(dpr, .88) : dpr} frameloop={active ? 'demand' : 'never'} gl={{ alpha: true, antialias: false }}>
      <Suspense fallback={null}>
        <Anatomy active={active} {...props} onSlow={() => setSlow(true)} />
      </Suspense>
    </Canvas>
  )
}
