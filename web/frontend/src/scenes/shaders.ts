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
    float fresnel = 1. - abs(n.z);
    float rim = fresnel * fresnel;
    float key = max(0., dot(n, normalize(vec3(-.44,.83,.31))));
    float groove = smoothstep(.08, .95, exposure);
    float sky = smoothstep(-54., 63., local.y);
    float distanceToCut = abs(mod(local.y + 7., 14.) - 7.);
    float coverage = 1. - smoothstep(.02, .38, cut);
    float band = 1. - smoothstep(7. - 6.99*cut, 7.5 - 6.99*cut, distanceToCut);
    float alpha = (1. - smoothstep(.42, 1., cut)) * mix(band, 1., coverage);
    if (alpha < .01) discard;

    // Baked cavity light from the atlas keeps the dark sulci between the lit folds.
    float scatter = .13 + .87 * groove;
    vec3 base = mix(vec3(.006,.035,.086), vec3(.01,.132,.24), groove);
    base += vec3(.1,.34,.49) * key * scatter * (.48 + .52*sky);
    base += vec3(.49,.84,1.) * rim * (.25 + scatter);
    base += vec3(.31,.52,.65) * pow(key, 13.) * groove;
    float back = max(0., dot(n, normalize(vec3(.85,-.54,-.22))));
    base += vec3(.13,.46,.59) * back * groove;
    // Travel along curved contours, fading the fine filaments below pixel scale.
    float line = local.y + 5.*sin(local.z*.085 + local.x*.065) + 1.7*sin(local.y*.21 + local.z*.14);
    float fiber = pow(abs(sin(line*1.53 + .06*time)), 14.) * (1.-smoothstep(.38,1.3,fwidth(line)));
    base += vec3(.34,.73,1.) * fiber * (.1 + .26*rim + .14*key) * scatter;
    float d2 = dot(local-lesion, local-lesion);
    float heat = exp(-.00175 * d2);
    base = mix(base, vec3(.97,.22,.11) + .4*rim + .18*key, heat*.86);
    base += vec3(.26,.86,1.) * smoothstep(.8,1.,band) * (1.-coverage) * .32;
    gl_FragColor = vec4(base,alpha*(.78+.22*rim));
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
    gl_PointSize = density * (1.58 + 2.3 * pow(seed, 6.));
  }`

export const pointFragment = `
  varying float energy;
  void main() {
    float r = length(gl_PointCoord-.5);
    gl_FragColor = vec4(.53,.9,1., .86*energy*(1.-smoothstep(.06,.5,r)));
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
    float frame = 1.-smoothstep(.001,.002+fwidth(min(edge.x,edge.y))*1.6,min(edge.x,edge.y));
    float speckle = fract(52.982 * fract(dot(floor(coord*350.),vec2(.06711,.00584))));
    vec3 col = vec3(.015,.067,.11) + vec3(.62,.75,.9)*tissue*(.94+.1*speckle);
    float alpha = max(.055, smoothstep(.03,.38,tissue)*.94);
    col += frame*vec3(.12,.68,.85) * (.55 + .45*focus);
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
  varying vec3 vLocal, vNormal;
  varying float lobes;
  void main() {
    vec3 p = position;
    lobes = sin(p.x*.56 + .7*sin(p.z)) * cos(p.y*.51) + .68*sin(p.z*.71+p.x*.47) + .3*sin(p.y*1.32+p.z);
    p *= vec3(.93,1.,1.1) * (1. + .135*lobes + .025*sin(time*1.85));
    vLocal = p;
    vNormal = normalMatrix*normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }`

export const tumorFragment = `
  varying vec3 vLocal, vNormal;
  varying float lobes;
  uniform float cut;
  void main() {
    vec3 n = normalize(vNormal);
    float edge = 1.-abs(n.z);
    float tissue = sin(vLocal.y*1.25 + 2.*sin(vLocal.z*.65)) + cos(vLocal.x*1.57 + vLocal.z);
    float fold = smoothstep(-1.,1.4, lobes + .38*tissue);
    float light = max(0.,dot(n,normalize(vec3(-.6,.8,.36))));
    vec3 col = mix(vec3(.68,.03,.065),vec3(1.,.345,.19),fold);
    col += vec3(.54,.42,.32) * (light*.54 + edge*edge + .17*tissue);
    gl_FragColor = vec4(col,1.-smoothstep(.48,.97,cut));
  }`

export const glowFragment = `
  varying vec2 coord;
  uniform float time, cut;
  void main() {
    float glow = pow(max(0.,1. - length(coord-.5)*2.),3.);
    gl_FragColor = vec4(.9,.19,.085, glow*(1.-cut)*(.74+.14*sin(time*1.85)));
  }`
