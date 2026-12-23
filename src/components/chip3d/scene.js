import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group,
  InstancedBufferAttribute, InstancedMesh, LineDashedMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Raycaster, RingGeometry, Scene, ShaderMaterial, ShadowMaterial,
  SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { bondWires, gullWingLead, plate, randomizer, traces } from './geometry';

const BODY = 6, BODY_Y = .3, FLOOR = 1, DIE = 4.45, DIE_TOP = 1.32, RIM = 1.72;
const PINS = 15, PIN_PITCH = .72;
// Layer heights and camera for: 0 package closed, 1 interconnect, 2 silicon (exploded).
const VIEWS = [
  { lid: RIM, metal: DIE_TOP + .06, lidAlpha: 1.1, metalAlpha: .5, tint: 1, pitch: .62, target: .7, span: .98 },
  { lid: 7.4, metal: 3.7, lidAlpha: .3, metalAlpha: 1, tint: 0, pitch: .66, target: 2.7, span: .98 },
  { lid: 8.7, metal: 5.4, lidAlpha: 1, metalAlpha: 1, tint: 0, pitch: .53, target: 3.5, span: 1 },
];
const HOME_YAW = Math.PI / 4;
const damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

const traceVertex = `
attribute vec2 aAlong; attribute vec3 aInfo;
varying vec2 vAlong; varying vec3 vInfo; varying vec2 vPos;
void main() { vAlong = aAlong; vInfo = aInfo; vPos = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const traceFragment = `
uniform float uTime, uTrack, uPeriod, uFade, uOpacity, uCore; uniform vec4 uGlow; uniform vec3 uColorA, uColorB, uHot;
varying vec2 vAlong; varying vec3 vInfo; varying vec2 vPos;
void main() {
  float d = abs(vAlong.y), aa = fwidth(d);
  float core = 1. - smoothstep(uCore - aa, uCore + aa, d);
  float halo = exp(-d * d * 7.) * (1. - d);
  float phase = fract(vAlong.x / uPeriod - uTime * vInfo.z + vInfo.y);
  float packet = pow(phase, 16.) * smoothstep(1., .985, phase);
  float glow = vInfo.x < -.5 ? 1. : vInfo.x < .5 ? uGlow.x : vInfo.x < 1.5 ? uGlow.y : vInfo.x < 2.5 ? uGlow.z : uGlow.w;
  vec3 tint = mix(uColorA, uColorB, step(.5, fract(vInfo.y * 7.3)));
  float alpha = core * uTrack * glow + packet * (core + halo * .75) * min(glow, 1.4);
  alpha *= uFade > 0. ? 1. - smoothstep(uFade * .55, uFade, length(vPos)) : 1.;
  gl_FragColor = vec4(mix(tint, uHot, packet * core), clamp(alpha, 0., 1.) * uOpacity);
  #include <colorspace_fragment>
}`;

// Soft-box studio used only for reflections: this is what makes the metal and glass read as real.
function studio(renderer) {
  const room = new Scene();
  room.background = new Color('#26263d');
  const panel = (color, power, w, h, x, y, z) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }));
    mesh.position.set(x, y, z); mesh.lookAt(0, 0, 0); room.add(mesh);
  };
  panel('#ffffff', 9, 7, 2.2, -4, 7, -6);
  panel('#e9e2ff', 5, 2, 8, 8, 3, -3);
  panel('#a883ff', 6, 3, 7, -9, 1.5, 2);
  panel('#5fe0f0', 5, 6, 1.6, 3, 1, 9);
  panel('#ffd9a8', 3, 3, 3, 6, 7, 5);
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, .03);
  pmrem.dispose();
  room.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
  return target;
}

function textTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

const box = new BoxGeometry(1, 1, 1).translate(0, .5, 0);
const dummy = new Object3D();
// items: { x, y, z, w, h, d, color, phase }
function boxes(items, material) {
  const mesh = new InstancedMesh(box.clone(), material, items.length);
  const color = new Color();
  mesh.geometry.setAttribute('aPhase', new InstancedBufferAttribute(new Float32Array(items.map(item => item.phase ?? -1)), 1));
  items.forEach((item, i) => {
    dummy.position.set(item.x, item.y ?? 0, item.z); dummy.scale.set(item.w, item.h, item.d); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, color.set(item.color));
  });
  return mesh;
}

// Every block shows the shape of the architecture it stands for.
const BLOCK = 3.75, FIELD = 2.75;
const layouts = {
  // 4 x 4 state array, each byte a small S-box
  'aes-256'(add) {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let i = 0; i < 9; i++)
      add(-1.29 + c * .86 + (i % 3 - 1) * .25, -.99 + r * .66 + (Math.floor(i / 3) - 1) * .19, .2, .14, .1 + ((r * 5 + c * 3 + i * 7) % 5) * .045, ((c + 4 - r) % 4) / 4 + i * .01);
  },
  // unpack, exponent and mantissa datapaths, normalise: long pipelined rows
  'floating-point-alu'(add) {
    [[.3, 10], [.5, 5], [.3, 14], [.5, 7], [.3, 10], [.24, 18]].reduce((z, [depth, count], row) => {
      for (let i = 0; i < count; i++) add(-1.72 + (i + .5) * 3.44 / count, z + depth / 2, 3.44 / count - .06, depth, .1 + (row % 2) * .16 + (i % 3) * .03, i / count * .6 + row * .07);
      return z + depth + .1;
    }, -1.33);
  },
  // 8 x 8 multiply-accumulate array
  'tiny-mnist'(add) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      add(-1.52 + c * .435, -1.18 + r * .337, .34, .25, .1, (r + c) / 16);
      add(-1.52 + c * .435 - .05, -1.18 + r * .337, .17, .15, .27, (r + c) / 16);
    }
  },
  // quasi-cyclic parity-check matrix: shifted diagonals inside each sub-block
  'qc-ldpc'(add) {
    const shift = [0, 2, 5, 1, 3, 4, 1, 0, 2, 5, 3, 1];
    for (let b = 0; b < 12; b++) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const on = (i + shift[b]) % 6 === j;
      add(-1.68 + (b % 4) * .89 + j * .138, -1.22 + Math.floor(b / 4) * .91 + i * .138, .115, .115, on ? .34 : .06, on ? b / 12 + i * .03 : -1);
    }
  },
};
const tints = { 'aes-256': ['#2f6f86', '#6df0ee'], 'floating-point-alu': ['#5d4a9c', '#b69aff'], 'tiny-mnist': ['#34599c', '#7db6ff'], 'qc-ldpc': ['#7a4596', '#eaa0ff'] };

function buildBlock(macro, owner, time) {
  const group = new Group();
  group.position.set(owner % 2 ? 2.08 : -2.08, DIE_TOP, owner > 1 ? 2.08 : -2.08);
  const [body, light] = tints[macro.id];
  const uniforms = { uTime: time, uGlow: { value: 1 }, uLight: { value: new Color(light) } };
  const base = new Mesh(new BoxGeometry(BLOCK, .12, BLOCK), new MeshStandardMaterial({ color: '#1b1c33', metalness: .7, roughness: .38, emissive: light, emissiveIntensity: .02 }));
  base.position.y = .06;
  const cells = [];
  layouts[macro.id]((x, z, w, d, h, phase) => cells.push({ x, z: z - .42, y: .12, w, d, h, phase, color: body }));
  const material = new MeshStandardMaterial({ metalness: .55, roughness: .32 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPhase; varying float vPhase; varying float vTop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPhase = aPhase; vTop = position.y * step(.5, normal.y) + position.y * .25;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime, uGlow; uniform vec3 uLight; varying float vPhase; varying float vTop;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        diffuseColor.rgb *= mix(.12, 1., min(uGlow, 1.));
        float wave = vPhase < 0. ? 0. : pow(.5 + .5 * cos(6.2832 * (uTime * .28 - vPhase)), 5.);
        totalEmissiveRadiance += uLight * vTop * uGlow * ((vPhase < 0. ? .03 : .13) + wave * .75);`);
  };
  const cellMesh = boxes(cells, material);
  // glowing outline on the block edge
  const edge = BLOCK / 2 - .05;
  const frameItems = [[0, -edge, BLOCK, .05], [0, edge, BLOCK, .05], [-edge, 0, .05, BLOCK], [edge, 0, .05, BLOCK]].map(([x, z, w, d]) => ({ x, z, y: .12, w, d, h: .035, color: '#ffffff' }));
  const frameMaterial = new MeshBasicMaterial({ color: light, transparent: true, opacity: .6 });
  const texture = textTexture(768, 144, ctx => {
    ctx.font = '600 104px "Space Grotesk", Inter, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f7f3ff';
    ctx.fillText(macro.name, 12, 78);
    ctx.fillStyle = light; ctx.fillRect(720, 52, 40, 40);
  });
  const label = new Mesh(new PlaneGeometry(3.36, .63).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  label.position.set(0, .14, 1.42);
  group.add(base, cellMesh, boxes(frameItems, frameMaterial), label);
  group.children.forEach(child => { child.castShadow = child === base || child === cellMesh; child.receiveShadow = child.castShadow; });
  return { group, base, uniforms, frameMaterial, label, lift: 0, glow: 1 };
}

export function createChipScene(canvas, { macros, onHover, onPick, onFrame, onFail }) {
  // Without real GPU acceleration the page would stutter, so the caller falls back to the SVG chip.
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new Scene();
  const environment = studio(renderer);
  scene.environment = environment.texture;
  const camera = new PerspectiveCamera(24, 1, 5, 120);
  const time = { value: 3 };
  const random = randomizer(2026);

  const key = new DirectionalLight('#fff3e6', 2.4);
  key.position.set(-7, 15, 5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.normalBias = .03;
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 2, far: 32 });
  const violet = new PointLight('#a57bff', 90, 24); violet.position.set(-8, 3.5, -5);
  const cyan = new PointLight('#4fe0f0', 70, 22); cyan.position.set(7, 2.2, 8);
  scene.add(key, violet, cyan);

  const traceMaterial = options => new ShaderMaterial({
    vertexShader: traceVertex, fragmentShader: traceFragment, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uTime: time, uGlow: { value: [1, 1, 1, 1] }, uTrack: { value: .4 }, uPeriod: { value: 9 }, uFade: { value: 0 }, uOpacity: { value: 1 }, uCore: { value: .16 }, uColorA: { value: new Color('#6fe3ea') }, uColorB: { value: new Color('#ab8cff') }, uHot: { value: new Color('#ffffff') },
      ...Object.fromEntries(Object.entries(options).map(([name, value]) => [name, { value }])) },
  });

  // Board: shadow catcher, fan-out routing and vias.
  const shadow = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: .5 }));
  shadow.receiveShadow = true;
  const pinAt = i => (i - (PINS - 1) / 2) * PIN_PITCH;
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // outward direction of each package side
  const place = ([ox, oz], out, across) => ox ? [ox * out, across] : [across, oz * out];
  const boardPaths = [], vias = [];
  sides.forEach((side, s) => {
    for (let i = 0; i < PINS; i++) {
      const p = pinAt(i), spread = p * .62, start = BODY + 1.05;
      const reach = start + Math.abs(spread) + 1 + random() * 5;
      const points = [[start, p], [start + .5, p], [start + .5 + Math.abs(spread), p + spread], [reach + 1, p + spread]];
      if (i % 4 === 1) points.push([reach + 1.45, p + spread + .45], [reach + 2.6, p + spread + .45]);
      const world = points.map(([out, across]) => place(side, out, across));
      const [ex, ez] = world.at(-1), [px, pz] = world[0];
      const owner = (px > 0 ? 1 : 0) + (pz > 0 ? 2 : 0);
      boardPaths.push({ points: (i + s) % 3 ? world : world.reverse(), y: .02, owner, seed: random(), speed: .16 + random() * .3 });
      vias.push([ex, ez]);
    }
  });
  const boardMaterial = traceMaterial({ uFade: 14 });
  const viaMaterial = new MeshBasicMaterial({ color: '#8fd8e8', transparent: true, opacity: .55, depthWrite: false });
  const viaMesh = new InstancedMesh(new RingGeometry(.07, .14, 16).rotateX(-Math.PI / 2), viaMaterial, vias.length);
  vias.forEach(([x, z], i) => { dummy.position.set(x, .025, z); dummy.scale.setScalar(Math.max(.001, 1 - Math.max(0, Math.hypot(x, z) - 11) / 4)); dummy.updateMatrix(); viaMesh.setMatrixAt(i, dummy.matrix); });
  scene.add(shadow, new Mesh(traces(boardPaths, .34), boardMaterial), viaMesh);

  // Package body with an open cavity, leads and gold bond wires.
  const epoxy = new MeshPhysicalMaterial({ color: '#25233a', metalness: .25, roughness: .42, clearcoat: .35, clearcoatRoughness: .4, envMapIntensity: .5 });
  const gold = new MeshStandardMaterial({ color: '#f0c27c', metalness: 1, roughness: .24 });
  const steel = new MeshStandardMaterial({ color: '#a9a4bd', metalness: 1, roughness: .3 });
  const floor = new Mesh(plate({ half: BODY, height: FLOOR - BODY_Y }), epoxy);
  floor.position.y = BODY_Y;
  const rim = new Mesh(plate({ half: BODY, height: RIM - FLOOR + .04, hole: 5.3 }), epoxy);
  rim.position.y = FLOOR - .04;
  const leads = new InstancedMesh(gullWingLead(.36), steel, PINS * 4);
  sides.forEach((side, s) => { for (let i = 0; i < PINS; i++) {
    const [x, z] = place(side, BODY - .02, pinAt(i));
    dummy.position.set(x, 0, z); dummy.scale.setScalar(1); dummy.rotation.set(0, Math.atan2(-side[1], side[0]), 0); dummy.updateMatrix();
    leads.setMatrixAt(s * PINS + i, dummy.matrix);
  } });
  dummy.rotation.set(0, 0, 0);
  const pads = [], wires = [];
  sides.forEach(side => { for (let i = 0; i < 24; i++) {
    const p = (i - 11.5) * .345, q = p * 1.12;
    const [dx, dz] = place(side, DIE - .14, p), [lx, lz] = place(side, 4.98, q);
    pads.push({ x: dx, z: dz, y: DIE_TOP, w: .16, d: .16, h: .03, color: '#ffffff' });
    pads.push({ x: lx, z: lz, y: FLOOR, w: side[0] ? .46 : .15, d: side[0] ? .15 : .46, h: .04, color: '#ffffff' });
    wires.push([[dx, DIE_TOP + .02, dz], [lx, FLOOR + .04, lz], DIE_TOP + .24 + (i % 2) * .06]);
  } });
  const die = new Mesh(plate({ half: DIE, height: DIE_TOP - FLOOR, radius: .05, bevel: .02 }), new MeshPhysicalMaterial({ color: '#1d1a38', metalness: .75, roughness: .28, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMaximum: 260 }));
  die.position.y = FLOOR;
  scene.add(floor, rim, leads, boxes(pads, gold), new Mesh(bondWires(wires), gold), die);

  const blocks = macros.map((macro, i) => buildBlock(macro, i, time));
  blocks.forEach(block => scene.add(block.group));
  // On-die buses between the blocks.
  const diePaths = [[-.09, 0], [.09, 2]].flatMap(([o, k]) => [
    { points: [[-4.15, o], [4.15, o]], seed: .1 + k * .2, speed: .3 }, { points: [[o, 4.15], [o, -4.15]], seed: .35 + k * .2, speed: .24 },
  ]).map(path => ({ ...path, y: DIE_TOP + .03 }));
  const dieMaterial = traceMaterial({ uPeriod: 4.5, uTrack: .7 });
  scene.add(new Mesh(traces(diePaths, .2), dieMaterial));

  // Interconnect: three metal levels in alternating directions, joined by vias.
  const metal = new Group();
  const copper = ['#d98a55', '#e8b27a', '#c9794a'], metalItems = [];
  const lay = (level, pitch, width, height, gapChance) => {
    for (let track = -4.05; track <= 4.05; track += pitch) for (let from = -4.1; from < 4;) {
      const length = 1 + random() * 5.5, to = Math.min(4.1, from + length), mid = (from + to) / 2;
      if (random() > gapChance && to - from > .4) {
        const alongX = level % 2 === 0;
        metalItems.push({ x: alongX ? mid : track, z: alongX ? track : mid, y: level * .2, w: alongX ? to - from : width, d: alongX ? width : to - from, h: height, color: copper[Math.floor(random() * 3)] });
        const end = alongX ? [to - .06, track] : [track, to - .06];
        if (level < 2) metalItems.push({ x: end[0], z: end[1], y: level * .2, w: width * 1.3, d: width * 1.3, h: .24, color: '#ffe0b0' });
      }
      from = to + .16;
    }
  };
  lay(0, .27, .07, .06, .34); lay(1, .36, .09, .07, .4); lay(2, 1.35, .2, .09, .12);
  const metalMaterial = new MeshStandardMaterial({ metalness: 1, roughness: .26, transparent: true });
  const oxide = new MeshPhysicalMaterial({ color: '#8fa0ff', metalness: 0, roughness: .12, transparent: true, opacity: .1, depthWrite: false, clearcoat: 1 });
  const oxidePlate = new Mesh(plate({ half: 4.3, height: .1, radius: .08, bevel: .03 }), oxide);
  oxidePlate.position.y = -.1;
  const signalMaterial = traceMaterial({ uPeriod: 7, uTrack: .15, uCore: .2 });
  const signalPaths = Array.from({ length: 12 }, (_, i) => {
    const a = -3.8 + i * .69, turn = -3 + random() * 6, b = -3.8 + random() * 7.6;
    return { points: i % 2 ? [[-4.1, a], [turn, a], [turn, b], [4.1, b]] : [[a, 4.1], [a, turn], [b, turn], [b, -4.1]], y: .54, seed: random(), speed: .2 + random() * .3 };
  });
  metal.add(oxidePlate, boxes(metalItems, metalMaterial), new Mesh(traces(signalPaths, .26), signalMaterial));

  // Glass lid with laser marking.
  const lid = new Group();
  const glass = new MeshPhysicalMaterial({ color: '#b9a8ff', metalness: 0, roughness: .06, transparent: true, opacity: .2, depthWrite: false, clearcoat: 1, clearcoatRoughness: .03, iridescence: .8, iridescenceIOR: 1.5, iridescenceThicknessMaximum: 320, envMapIntensity: 1.3 });
  const mark = textTexture(1024, 512, ctx => {
    ctx.fillStyle = '#f1ebff'; ctx.font = '600 176px "Space Grotesk", Inter, sans-serif'; ctx.fillText('TV–RTL', 40, 230);
    ctx.font = '400 62px "JetBrains Mono", monospace'; ctx.fillStyle = '#cfc2f5'; ctx.fillText('DIGITAL IC · REV A', 48, 330);
    ctx.beginPath(); ctx.arc(70, 432, 20, 0, 7); ctx.fill();
  });
  const markMaterial = new MeshBasicMaterial({ map: mark, transparent: true, depthWrite: false });
  const marking = new Mesh(new PlaneGeometry(7.4, 3.7).rotateX(-Math.PI / 2), markMaterial);
  marking.position.set(-1.4, .27, -2.6);
  const rimLight = new MeshBasicMaterial({ color: '#d9ccff', transparent: true, opacity: .8, depthWrite: false });
  const lidEdge = BODY - .1;
  const edgeMesh = boxes([[0, -1, 1, 0], [0, 1, 1, 0], [-1, 0, 0, 1], [1, 0, 0, 1]].map(([x, z, w, d]) => ({ x: x * lidEdge, z: z * lidEdge, y: .25, w: w ? 11.5 : .035, d: d ? 11.5 : .035, h: .01, color: '#ffffff' })), rimLight);
  const glassTint = new Color('#b9a8ff'), smoke = new Color('#0f0c20');
  const sheen = textTexture(512, 512, ctx => {
    const light = ctx.createLinearGradient(0, 0, 512, 512);
    [[0, .3], [.18, .06], [.36, .02], [.42, .26], [.5, .3], [.53, .03], [.58, .14], [.61, .02], [1, .16]].forEach(([at, alpha]) => light.addColorStop(at, `rgba(214, 200, 255, ${alpha})`));
    ctx.fillStyle = light; ctx.fillRect(0, 0, 512, 512);
  });
  const sheenMaterial = new MeshBasicMaterial({ map: sheen, transparent: true, depthWrite: false });
  const sheenMesh = new Mesh(new PlaneGeometry(11.7, 11.7).rotateX(-Math.PI / 2), sheenMaterial);
  sheenMesh.position.y = .265;
  lid.add(sheenMesh, new Mesh(plate({ half: BODY, height: .26, bevel: .07 }), glass), marking, edgeMesh);
  scene.add(metal, lid);

  const guideMaterial = new LineDashedMaterial({ color: '#8dcae2', transparent: true, opacity: .4, dashSize: .16, gapSize: .2 });
  const guideGeometry = new BufferGeometry();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  guideGeometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap(([x, z]) => [x * 5.75, 0, z * 5.75, x * 5.75, 1, z * 5.75]), 3));
  const guides = new LineSegments(guideGeometry, guideMaterial);
  scene.add(guides);

  [floor, rim, leads, die].forEach(mesh => { mesh.castShadow = mesh.receiveShadow = true; });
  // Transparent parts drawn bottom to top.
  scene.traverse(node => { if (node.material?.transparent) node.renderOrder = 2; });
  [shadow, viaMesh].forEach(node => { node.renderOrder = 0; });
  metal.traverse(node => { node.renderOrder = 3; });
  lid.traverse(node => { node.renderOrder = 5; });
  marking.renderOrder = 6;

  // ---- state ----
  const state = { layer: 2, focus: null, scroll: 0, running: true, visible: true, instant: false, dark: true, shift: 0 };
  const now = { ...VIEWS[2], metalAlpha: 1, yaw: HOME_YAW - .5, tilt: 0 };
  const spin = { yaw: 0, tilt: 0 };       // from dragging, springs back
  const lean = { yaw: 0, tilt: 0 };       // from the pointer position
  let drag = null, frame = 0, last = 0, width = 1, height = 1, ratio = Math.min(devicePixelRatio, 1.75), slow = 0, fast = 0, disposed = false;

  function step(dt) {
    const view = VIEWS[state.layer], k = state.instant ? 1e6 : 1;
    let moving = 0;
    const go = (name, to, rate) => { const next = damp(now[name], to, rate * k, dt); moving = Math.max(moving, Math.abs(to - next)); now[name] = next; };
    const open = state.layer ? state.scroll : 0;
    go('lid', view.lid + open * 1.2, 4); go('metal', view.metal + open * .6 + (state.focus && state.layer === 2 ? .7 : 0), 4);
    go('lidAlpha', view.lidAlpha * (state.focus && state.layer === 2 ? .55 : 1), 5);
    go('metalAlpha', state.focus && state.layer === 2 ? .16 : view.metalAlpha, 6);
    go('pitch', view.pitch, 4); go('target', view.target, 4); go('span', view.span, 4); go('tint', view.tint, 4);
    const layersMoving = moving > .004;
    blocks.forEach((block, i) => {
      const own = macros[i].id === state.focus;
      block.lift = damp(block.lift, own ? .75 : 0, 7 * k, dt);
      block.glow = damp(block.glow, own ? 2.1 : state.focus ? .25 : 1, 7 * k, dt);
      moving = Math.max(moving, Math.abs((own ? .75 : 0) - block.lift));
      block.group.position.y = DIE_TOP + block.lift;
      block.uniforms.uGlow.value = block.glow;
      block.frameMaterial.opacity = Math.min(1, .55 * block.glow);
      block.base.material.emissiveIntensity = .02 + block.lift * .12;
      block.label.material.opacity = Math.min(1, .2 + block.glow * .8);
      boardMaterial.uniforms.uGlow.value[i] = block.glow;
    });
    if (drag) { spin.yaw = damp(spin.yaw, drag.yaw, 18 * k, dt); spin.tilt = damp(spin.tilt, drag.tilt, 18 * k, dt); }
    else { spin.yaw = damp(spin.yaw, 0, 1.6 * k, dt); spin.tilt = damp(spin.tilt, 0, 1.6 * k, dt); }
    const sway = state.running && !state.instant ? Math.sin(time.value * .32) * .16 : 0;
    go('yaw', HOME_YAW + sway + lean.yaw, 2.4); go('tilt', lean.tilt, 3);
    const breathe = Math.sin(time.value * .9) * .07;
    lid.position.y = now.lid + (state.layer ? breathe : 0);
    metal.position.y = now.metal + (state.layer ? breathe * .6 : 0);
    glass.opacity = (.14 + now.tint * .5) * now.lidAlpha; glass.color.copy(glassTint).lerp(smoke, now.tint); sheenMaterial.opacity = Math.min(1, now.lidAlpha); markMaterial.opacity = Math.min(1, .92 * now.lidAlpha); rimLight.opacity = Math.min(1, .8 * now.lidAlpha);
    metalMaterial.opacity = now.metalAlpha; metalMaterial.depthWrite = now.metalAlpha > .6; oxide.opacity = .1 * now.metalAlpha; signalMaterial.uniforms.uOpacity.value = now.metalAlpha;
    guides.position.y = RIM; guides.scale.y = Math.max(.001, lid.position.y - RIM); guideMaterial.opacity = .4 * Math.min(1, now.lidAlpha) * Math.min(1, (now.lid - RIM) / 3);
    if (layersMoving || moving > .004) renderer.shadowMap.needsUpdate = true;
    return moving > .002 || Math.abs(spin.yaw) > .002 || Math.abs(spin.tilt) > .002 || !!drag;
  }

  const point = new Vector3();
  const toScreen = (x, y, z) => { point.set(x, y, z).project(camera); return [(point.x * .5 + .5) * width, (.5 - point.y * .5) * height]; };
  function draw() {
    const yaw = now.yaw + spin.yaw, pitch = Math.min(1.25, Math.max(.2, now.pitch + now.tilt + spin.tilt));
    // Fit the 21-unit wide scene into the free part of the stage, whatever its shape.
    const free = width * (1 - state.shift * 2);
    const distance = now.span * Math.max(20.6 / (free / height), 14.6) / (2 * Math.tan(camera.fov * Math.PI / 360));
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * distance, now.target + Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance);
    camera.lookAt(0, now.target, 0);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    const corner = (half, y) => corners.map(([x, z]) => toScreen(x * half, y, z * half)).reduce((a, b) => b[0] > a[0] ? b : a);
    onFrame({
      anchors: [corner(5.9, lid.position.y + .2), corner(4.25, metal.position.y), corner(5.9, RIM)],
      blocks: blocks.map(({ group: { position: p } }) => toScreen(p.x, p.y + .2, p.z)),
    });
  }

  function loop(stamp) {
    frame = 0;
    if (disposed || !state.visible) { last = 0; return; }
    const gap = last ? (stamp - last) / 1000 : 1 / 60, dt = Math.min(gap, .05);
    if (last && gap < .25 && !state.instant) {
      // Lower the resolution when the GPU cannot keep up, instead of dropping frames.
      if (gap > 1 / 42) slow++; else fast++;
      if (slow + fast >= 50) { if (slow > 25 && ratio > .8) { ratio = Math.max(.8, ratio * .8); resize(); } slow = fast = 0; }
    }
    last = stamp;
    if (state.running) time.value += dt;
    const settling = step(dt);
    draw();
    if (state.running || settling) frame = requestAnimationFrame(loop); else last = 0;
  }
  function wake() { if (!frame && !disposed) frame = requestAnimationFrame(loop); }
  function resize() {
    width = canvas.clientWidth || 1; height = canvas.clientHeight || 1;
    state.shift = width > 560 ? .115 : 0; // leave room for the callouts on the right
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, width * state.shift, 0, width, height);
    camera.updateProjectionMatrix();
    wake();
  }

  // ---- pointer ----
  const raycaster = new Raycaster(), mouse = new Vector2();
  function hit(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    raycaster.setFromCamera(mouse, camera);
    const found = raycaster.intersectObjects(blocks.map(block => block.base), false)[0];
    return found ? macros[blocks.findIndex(block => block.base === found.object)].id : null;
  }
  let hovered = null;
  const hover = id => { if (id !== hovered) { hovered = id; canvas.style.cursor = id ? 'pointer' : ''; onHover(id); } };
  const listeners = {
    pointerdown(event) { if (event.button) return; drag = { x: event.clientX, y: event.clientY, yaw: spin.yaw, tilt: spin.tilt, fromYaw: spin.yaw, fromTilt: spin.tilt, moved: false, touch: event.pointerType === 'touch' }; },
    pointermove(event) {
      if (drag) {
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; canvas.setPointerCapture?.(event.pointerId); canvas.classList.add('is-dragging'); hover(null); }
        if (drag.moved) { drag.yaw = drag.fromYaw - dx * .008; drag.tilt = drag.touch ? 0 : Math.min(.6, Math.max(-.35, drag.fromTilt + dy * .005)); wake(); }
        return;
      }
      if (event.pointerType === 'touch') return;
      if (state.running) { lean.yaw = -mouse.x * .12; lean.tilt = -mouse.y * .06; }
      hover(state.layer ? hit(event) : null);
    },
    pointerup(event) { const click = drag && !drag.moved; release(); if (click && state.layer) { const id = hit(event); if (id) onPick(id); } },
    pointercancel: release,
    pointerleave() { lean.yaw = lean.tilt = 0; if (!drag?.moved) { drag = null; } hover(null); },
    webglcontextlost(event) { event.preventDefault(); onFail(); },
  };
  function release() { drag = null; canvas.classList.remove('is-dragging'); wake(); }
  Object.entries(listeners).forEach(([type, listener]) => canvas.addEventListener(type, listener));
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  return {
    update(next) {
      Object.assign(state, next);
      if ('dark' in next) {
        const dark = state.dark;
        renderer.toneMappingExposure = dark ? 1.15 : 1.3;
        shadow.material.opacity = dark ? .5 : .16;
        boardMaterial.uniforms.uColorA.value.set(dark ? '#6fe3ea' : '#0e7490'); boardMaterial.uniforms.uColorB.value.set(dark ? '#ab8cff' : '#6d28d9');
        boardMaterial.uniforms.uHot.value.set(dark ? '#ffffff' : '#3b0fa0'); boardMaterial.uniforms.uTrack.value = dark ? .4 : .5;
        viaMaterial.color.set(dark ? '#8fd8e8' : '#0e7490');
        rimLight.color.set(dark ? '#d9ccff' : '#7c5cd6'); guideMaterial.color.set(dark ? '#8dcae2' : '#0e7490');
        markMaterial.color.set(dark ? '#ffffff' : '#3a2375');
        glassTint.set(dark ? '#b9a8ff' : '#8f78e8');
      }
      if ('scroll' in next && Object.keys(next).length === 1 && !state.visible) return;
      wake();
    },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect();
      Object.entries(listeners).forEach(([type, listener]) => canvas.removeEventListener(type, listener));
      scene.traverse(node => { node.geometry?.dispose(); if (node.material) { node.material.map?.dispose(); node.material.dispose(); } node.dispose?.(); });
      environment.dispose(); renderer.dispose();
    },
  };
}
