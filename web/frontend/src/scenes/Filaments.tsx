import { useMemo } from 'react'
import { AdditiveBlending, CubicBezierCurve3, Vector3 } from 'three'

// Bundle fine arcs into a single draw call. These are artistic trails, not tracts.
function traceBundles() {
  const vertices: number[] = []
  const weights: number[] = []
  let seed = 41
  const jitter = () => {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647 - .5
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 80; i++) {
      const curve = new CubicBezierCurve3(
        new Vector3(0, 38 + jitter()*35, sign*68),
        new Vector3(8, 24 + jitter()*20, sign*(146+jitter()*40)),
        new Vector3(5, -55 + jitter()*24, sign*(88+jitter()*25)),
        new Vector3(-3, -64 + jitter()*32, sign*(8+jitter()*42)),
      )
      const samples = curve.getPoints(55)
      const energy = .014 + .022*(jitter()+.5)
      for (let j = 0; j < samples.length-1; j++) {
        vertices.push(...samples[j].toArray(), ...samples[j+1].toArray())
        weights.push(energy, energy)
      }
    }
  }
  return { positions: new Float32Array(vertices), weights: new Float32Array(weights) }
}

export function Filaments({ time, cut }: {time: {value:number}, cut: {value:number}}) {
  const { positions, weights } = useMemo(traceBundles, [])
  return (
    <lineSegments renderOrder={1}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions,3]} />
        <bufferAttribute attach="attributes-energy" args={[weights,1]} />
      </bufferGeometry>
      <shaderMaterial transparent depthWrite={false} blending={AdditiveBlending}
        onUpdate={material => { material.uniforms = { time, cut } }}
        vertexShader={`
          attribute float energy;
          uniform float time, cut;
          varying float strength;
          void main(){
            vec3 p = position;
            p.y += 3.*sin(p.z*.075+time*.56);
            p.z += 3.*sin(p.y*.067+time*.42);
            strength = energy*(1.-cut)*(.72+.28*sin(p.z*.12+time));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
          }`}
        fragmentShader={`
          varying float strength;
          void main(){gl_FragColor=vec4(.13,.74,1.,strength);}`} />
    </lineSegments>
  )
}
