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
    for (let i = 0; i < 55; i++) {
      const curve = new CubicBezierCurve3(
        new Vector3(0, 38 + jitter()*35, sign*68),
        new Vector3(8, 24 + jitter()*20, sign*(166+jitter()*40)),
        new Vector3(5, -55 + jitter()*24, sign*(102+jitter()*25)),
        new Vector3(-3, -64 + jitter()*32, sign*(8+jitter()*42)),
      )
      const samples = curve.getPoints(55)
      const energy = .06 + .075*(jitter()+.5)
      for (let j = 0; j < samples.length-1; j++) {
        vertices.push(...samples[j].toArray(), ...samples[j+1].toArray())
        weights.push(energy, energy)
      }
    }
  }
  // A few bundles sweep toward the brainstem across the near hemisphere.
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 44; i++) {
      const arc = new CubicBezierCurve3(
        new Vector3(30, 8 + jitter()*40, sign*(69+jitter()*20)),
        new Vector3(76, 30 + jitter()*40, sign*(34+jitter()*23)),
        new Vector3(70, -21 + jitter()*22, 6 + jitter()*10),
        new Vector3(21, -48 + jitter()*14, -5 + jitter()*13),
      ).getPoints(40)
      for (let k = 0; k < arc.length-1; k++) {
        vertices.push(...arc[k].toArray(), ...arc[k+1].toArray())
        const strength = .19 * Math.sin(Math.PI * k / 40)
        weights.push(strength, strength)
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
