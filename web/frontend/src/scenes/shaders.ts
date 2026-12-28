// Display-referred colors, in atlas coordinates. All highlights are illustrative.
export const surfaceVertex = `
  attribute float _light;
  varying float exposure;
  varying vec3 local, facing;
  void main() {
    local = position / 32.0;
    exposure = _light;
    facing = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`

export const surfaceFragment = `
  varying float exposure;
  varying vec3 local, facing;
  uniform float cut, time;
  uniform vec3 lesion;
  void main() {
    vec3 n = normalize(facing);
    float rim = pow(1. - abs(n.z), 2.);
    float key = max(0., dot(n, normalize(vec3(-.25,.84,.42))));
    float groove = smoothstep(.08, .95, exposure);
    float distanceToCut = abs(mod(local.y + 7., 14.) - 7.);
    float coverage = 1. - smoothstep(.02, .38, cut);
    float band = 1. - smoothstep(7. - 6.99*cut, 7.5 - 6.99*cut, distanceToCut);
    float alpha = (1. - smoothstep(.42, 1., cut)) * mix(band, 1., coverage);
    if (alpha < .01) discard;

    vec3 base = vec3(.006,.045,.112);
    base += vec3(.005,.105,.19) * groove;
    base += vec3(.015,.32,.49) * key * (.24 + .76*groove);
    base += vec3(.22,.80,1.) * rim * (.25 + .75*groove);
    base += vec3(.3,.55,.72) * pow(key,8.) * groove;
    float wave = local.y + 4.*sin(local.z*.11 + local.x*.088) + 2.*sin(local.y*.28 + local.z*.15);
    float fibers = pow(abs(sin(wave*1.25 + .08*time)), 26.);
    base += vec3(.12,.48,.64) * fibers * (.05 + .3*rim + .16*key);
    float heat = exp(-.0021 * dot(local-lesion, local-lesion));
    base = mix(base, vec3(1.,.28,.14) + .36*rim, heat*.85);
    base += vec3(.26,.86,1.) * smoothstep(.8,1.,band) * (1.-coverage) * .32;
    gl_FragColor = vec4(base,alpha*(.84+.16*rim));
  }`

export const pointVertex = `
  uniform float time, density, cut;
  attribute float seed;
  varying float energy;
  void main() {
    vec3 p = position;
    #ifdef DUST
      p.y += 3.*sin(time*.22 + seed*50.);
      p.x += 5.*cos(time*.15 + seed*60.);
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
    float flash = .66 + .34*sin(seed * 210. + time * 1.4);
    energy = flash*(1. - smoothstep(.05,.75,cut));
    gl_PointSize = density * (1.4 + 2.8 * pow(seed, 5.));
  }`

export const pointFragment = `
  varying float energy;
  void main() {
    float r = length(gl_PointCoord-.5);
    gl_FragColor = vec4(.49,.91,1., energy*(1.-smoothstep(.06,.5,r)));
  }`

export const planeVertex = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`

export const sectionFragment = `
  varying vec2 coord;
  uniform sampler2D atlas;
  uniform float layer, cut, time, hideTumor, focus;
  uniform vec3 lesion;
  void main() {
    // The texture stores seven horizontal intersections of the same mesh.
    vec2 uv = vec2(coord.x, (coord.y + 6. - layer) / 7.);
    float tissue = texture2D(atlas,uv).r;
    vec2 edge = min(coord,1.-coord);
    float frame = 1.-smoothstep(.001,.0015+fwidth(min(edge.x,edge.y)),min(edge.x,edge.y));
    float speckle = fract(sin(dot(floor(coord*350.),vec2(12.98,78.23)))*43758.);
    vec3 col = vec3(.015,.067,.11) + vec3(.62,.75,.9)*tissue*(.86+.25*speckle);
    float alpha = max(.085, smoothstep(.03,.38,tissue)*.94);
    col += frame*vec3(.12,.79,.99);
    alpha = max(alpha,frame*.8);
    vec3 p = vec3((coord.x-.5)*200., (layer-3.)*14., (.5-coord.y)*200.);
    float radius = length(p - lesion);
    float boundary = radius + .7*sin(p.z)+.6*cos(p.x);
    float tumor = 1.-smoothstep(10.,12.,boundary);
    col = mix(col, mix(vec3(1.,.32,.14),vec3(.03,.08,.14),hideTumor), tumor);
    col += vec3(1.,.38,.13)*exp(-.009*radius*radius)*(.7+.15*sin(time*2.))*(1.-hideTumor);
    alpha = max(alpha, tumor);
    col += vec3(1.,.33,.16) * hideTumor * (1.-smoothstep(.3,1.2,abs(boundary-11.)));
    if (layer != 4.) alpha *= 1.-smoothstep(0.,.66,focus);
    gl_FragColor = vec4(col,alpha*smoothstep(.22,.94,cut));
  }`

export const tumorVertex = `
  uniform float time;
  varying float fold, edge;
  void main() {
    vec3 p = position;
    fold = sin(p.x*.77 + sin(p.z)) * cos(p.y*.82) + .6*sin(p.z*1.4+p.x*.55);
    p *= 1. + .083*fold + .026*sin(time*2.);
    edge = 1.-abs(normalize(normalMatrix*normal).z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }`

export const tumorFragment = `
  varying float fold, edge;
  uniform float cut;
  void main() {
    float vein = pow(abs(sin(fold*6.)),10.);
    vec3 col = vec3(.95,.205,.09) + vec3(.15,.16,.13)*(fold+.32) + vec3(.33,.31,.26)*(edge+vein*.65);
    gl_FragColor = vec4(col,1.-smoothstep(.48,.97,cut));
  }`

export const glowFragment = `
  varying vec2 coord;
  uniform float time, cut;
  void main() {
    float glow = pow(max(0.,1. - length(coord-.5)*2.),3.);
    gl_FragColor = vec4(1.,.29,.09, glow*(1.-cut)*(.9+.12*sin(time*2.)));
  }`
