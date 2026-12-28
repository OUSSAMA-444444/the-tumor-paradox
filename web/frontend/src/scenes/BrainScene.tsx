import { Filaments } from './Filaments'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { AdditiveBlending, Group, MathUtils, Mesh, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import * as shader from './shaders'

interface SceneProps {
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
      const r = 1 + .26 * Math.random() ** 2
      point.set(100*Math.random()-60, 62*r*Math.cos(t) + 10*Math.sin(3*t), 107*r*Math.sin(t))
    }
    point.toArray(positions, i * 3)
  }
  return { positions, seeds }
}

function Anatomy({ progress, paused, redraw, onReady, onFailure, onSlow }: Omit<SceneProps, 'active'> & {onSlow: () => void}) {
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
  const [low, setLow] = useState(false)
  const points = useMemo(() => [
    particles(cortex, 32000, false), particles(cortex, 2400, true),
  ], [cortex])
  const uniforms = useMemo(() => ({
    time: { value: 0 }, cut: { value: 0 }, density: { value: 1 },
    lesion: { value: lesion }, hideTumor: { value: 0 }, focus: { value: 0 }, atlas: { value: atlas },
  }), [atlas])
  const layers = useMemo(() => levels.map(layer => ({ ...uniforms, layer: { value: layer } })), [uniforms])

  useEffect(() => {
    if (paused) redraw.current = invalidate
    return () => { redraw.current = () => {} }
  }, [paused, redraw, invalidate])

  useEffect(() => {
    const canvas = renderer.domElement
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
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
  }, [renderer, onReady, onFailure])

  useFrame(({ size: { width, height }, camera }, delta) => {
    const dt = paused ? 0 : Math.min(delta, .06)
    const t = uniforms.time.value += dt
    const perf = performance.current
    if (!paused && !low && t > 1 && delta < .25) {
      perf.frames++
      perf.elapsed += delta
      if (perf.elapsed > 1.5) {
        if (perf.frames / perf.elapsed < 36) {
          setLow(true)
          onSlow()
        }
        perf.frames = perf.elapsed = 0
      }
    }
    const p = progress.current
    const smooth = MathUtils.smoothstep
    const cut = smooth(p, .16, .87)
    const slide = smooth(p, .74, 1.46)
    const spread = smooth(p, .4, 1.18)
    const focus = smooth(p, 1.7, 2.35) * (1 - smooth(p, 2.77, 3.48))
    const phone = width <= 720 && height > width
    const short = height < 580 && width > height
    const heroX = short ? -.25 : 0
    const heroY = short ? -.06 : width < 600 ? .14 : width <= height ? .12 : .10
    const scale = Math.min(width * (short ? .45 : .93) / 178, height * (short ? .71 : .64) / 130)
    const storyScale = phone ? Math.min(width / 300, height / 755) : Math.min(width / 602, height / 371)
    const zoom = Math.sin(Math.PI * smooth(p, 0, .87)) * .14
    root.current.position.set(width * MathUtils.lerp(heroX, phone ? 0 : .245, slide),
      height * MathUtils.lerp(heroY, phone ? .22 : -.02, smooth(p, 0, 1.46)), 0)
    root.current.scale.setScalar(MathUtils.lerp(scale, storyScale, smooth(p, .35, 1.26)) * (1 + zoom + .14*focus + .005*Math.sin(t*1.1)))
    const yaw = -1.32 + .155*Math.sin(.28*t) + .32*aim.current.x*(1-.75*cut) + .66*cut + .16*(p-1)*slide
    const tilt = .055 + .16*aim.current.y*(1-.8*cut) + .16*cut
    const r = root.current.rotation
    const targetYaw = MathUtils.lerp(yaw, 0, focus)
    const targetTilt = MathUtils.lerp(tilt, 1.39, focus)
    r.y = paused ? targetYaw : MathUtils.damp(r.y, targetYaw, 9, dt)
    r.x = paused ? targetTilt : MathUtils.damp(r.x, targetTilt, 9, dt)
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
            <bufferGeometry drawRange={{ start: 0, count: low ? seeds.length / 2 : seeds.length }}>
              <bufferAttribute attach="attributes-position" args={[positions, 3]} />
              <bufferAttribute attach="attributes-seed" args={[seeds, 1]} />
            </bufferGeometry>
            <shaderMaterial onUpdate={material => { material.uniforms = uniforms }} transparent blending={AdditiveBlending} depthWrite={false}
              defines={i ? dust : undefined} vertexShader={shader.pointVertex} fragmentShader={shader.pointFragment} />
          </points>
        ))}
        <mesh position={lesion} renderOrder={4}>
          <icosahedronGeometry args={[10.8, 24]} />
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

export default function BrainScene({active, ...props}: SceneProps) {
  const [dpr, setDpr] = useState(Math.min(devicePixelRatio, 1.5))
  return (
    <Canvas orthographic camera={{ position: [0,0,2000], far: 5000 }}
      dpr={dpr} frameloop={!active ? 'never' : props.paused ? 'demand' : 'always'} gl={{ alpha: true, antialias: true }}>
      <Suspense fallback={null}>
        <Anatomy {...props} onSlow={() => setDpr(.82)} />
      </Suspense>
    </Canvas>
  )
}
