import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  CHAPTER_PALETTES,
  CHAPTERS,
  ChapterId,
  CUBE_PIECES,
  CubePieceNode,
} from '../data/cvVault';
import {
  CHAPTER_MORPH_SHAPE,
  createMorphTargetLibrary,
  MORPH_PARTICLE_COUNT,
  MorphShapeId,
} from '../utils/morphTargets';
import { soundEngine } from '../utils/soundEngine';

export type CubeThemeMode = 'obsidian' | 'light';

interface ObsidianBrainCanvasProps {
  activeChapter: ChapterId;
  activeNodeId: string;
  scrollProgress: number; // 0..1 across entire CV scroll
  homeExitProgress: number; // 0 at Home top, 1 once scrolled past Home
  cubeManuallyExploded: boolean;
  onToggleCubeExplode: () => void;
  onSelectPiece: (piece: CubePieceNode) => void;
  autoOrbit: boolean;
  resetSignal: number;
  stageSide: 'right' | 'left' | 'center';
  theme: CubeThemeMode;
}

// Tunnel depth span traversed along -Z as user advances through the 10 3D rooms
const ROOM_TUNNEL_SPAN = 44.0;
const TRAIL_POINT_COUNT = 8;
const SMOKE_POOL_SIZE = 110;
const SPARK_POOL_SIZE = 140;
const TUNNEL_DUST_COUNT = 420;
const FAR_STAR_COUNT = 260;
const FOREGROUND_MOTE_COUNT = 80;

// Pre-allocated scratch objects at module scope (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _frontDir = new THREE.Vector3(0.14, 0.08, 1.0).normalize();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _targetQuat = new THREE.Quaternion();
const _swayQuat = new THREE.Quaternion();
const _gazeQuat = new THREE.Quaternion();
const _gazeEuler = new THREE.Euler();
const _swayEuler = new THREE.Euler();
const _camDesiredPos = new THREE.Vector3();
const _coreProjected = new THREE.Vector3();
const _invAssemblyMatrix = new THREE.Matrix4();
const _smokeRay = new THREE.Ray();
const _smokePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _smokeHit = new THREE.Vector3();
const _mouseWorldTarget = new THREE.Vector3();
const _mouseWorldSmooth = new THREE.Vector3();
const _mouseLocal = new THREE.Vector3();
const _emptyVec3Array = Array.from({ length: TRAIL_POINT_COUNT }, () => new THREE.Vector3(0.5, 0.5, 0));

// Theme accent colors for central sphere breathing & dual-theme transitions (zero GC in loop)
const BREATH_ACCENT_TEAL = new THREE.Color(0x5eead4);
const BREATH_ACCENT_SKY = new THREE.Color(0x38bdf8);
const BREATH_ACCENT_VIOLET = new THREE.Color(0xa78bfa);
const BREATH_ACCENT_EMERALD = new THREE.Color(0x34d399);
const BREATH_ACCENT_ROSE = new THREE.Color(0xf472b6);
const _obsidianBg = new THREE.Color(0x04070a);
const _lightBg = new THREE.Color(0xf4f7fb);
const _hemiObsidianSky = new THREE.Color(0xa5b4fc);
const _hemiLightSky = new THREE.Color(0xf8fbff);
const _hemiObsidianGround = new THREE.Color(0x04070a);
const _hemiLightGround = new THREE.Color(0xcbd5e1);
const _cubettoDarkBody = new THREE.Color(0x080d14);
const _cubettoLightBody = new THREE.Color(0xe2e8f0);
const _cubettoLightActiveBody = new THREE.Color(0x0f172a);
const _lightEdgeTint = new THREE.Color();
const _lightCoreCenter = new THREE.Color(0x0f766e);
const _darkCoreCenter = new THREE.Color(0xf0fdfa);
const _farStarDarkCol = new THREE.Color(0x94a3b8);
const _farStarLightCol = new THREE.Color(0x475569);
const _portalObsidianCol = new THREE.Color();
const _portalLightCol = new THREE.Color();
const _activeChapterTargetColor = new THREE.Color(0x5eead4);
const _activeChapterColor = new THREE.Color(0x5eead4);
const _activeChapterLightColor = new THREE.Color(0x0f766e);
const _morphColorA = new THREE.Color(0x5eead4);
const _morphColorB = new THREE.Color(0x22d3ee);
const _breathCoreColor = new THREE.Color();
const _breathMidColor = new THREE.Color();
const _breathAuraColor = new THREE.Color();
const _breathOrbitColor = new THREE.Color();
const _pieceEdgeTarget = new THREE.Color();
const _highlightEdgeWhite = new THREE.Color(0xf8fafc);

// Custom Volumetric Light-Bleed + Liquid Smoke Wake & Fluid Distortion ShaderPass
const LightBleedShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCoreUv: { value: new THREE.Vector2(0.5, 0.5) },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uExplosion: { value: 0.0 },
    uPulse: { value: 0.5 },
    uThemeLight: { value: 0.0 },
    uTime: { value: 0.0 },
    uChapterColor: { value: new THREE.Color(0x5eead4) },
    uTrail: { value: _emptyVec3Array },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCoreUv;
    uniform vec2 uTexelSize;
    uniform float uExplosion;
    uniform float uPulse;
    uniform float uThemeLight;
    uniform float uTime;
    uniform vec3 uChapterColor;
    uniform vec3 uTrail[${TRAIL_POINT_COUNT}];
    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    void main() {
      // Liquid fluid distortion & diffused bioluminescent mist from pointer Smoke Trail
      vec2 wakeWarp = vec2(0.0);
      float wakeGlow = 0.0;
      float aspect = uTexelSize.y / max(uTexelSize.x, 0.00001);

      for (int i = 0; i < ${TRAIL_POINT_COUNT}; i++) {
        vec3 tp = uTrail[i];
        if (tp.z > 0.002) {
          vec2 diff = vUv - tp.xy;
          vec2 diffAspect = vec2(diff.x * aspect, diff.y);
          float d = length(diffAspect);
          float radius = 0.095 + (1.0 - tp.z) * 0.06;
          float falloff = exp(-(d * d) / (radius * radius));
          float swirl = sin(d * 34.0 - uTime * 5.2 + float(i) * 0.9);
          vec2 dir = diffAspect / max(d, 0.0005);
          wakeWarp += (dir * swirl * 0.55 + vec2(-dir.y, dir.x) * 0.45) * falloff * tp.z;
          wakeGlow += falloff * tp.z;
        }
      }

      vec2 distortedUv = clamp(vUv + wakeWarp * 0.0055, vec2(0.001), vec2(0.999));
      vec4 base = texture2D(tDiffuse, distortedUv);

      // Radial screen-space light-bleed marching toward the glowing center sphere
      vec2 toCore = uCoreUv - distortedUv;
      float distToCore = length(toCore);
      vec2 dir = toCore / max(distToCore, 0.0001);
      float marchDist = min(distToCore, 0.24);
      vec2 stepUv = dir * (marchDist / 10.0);

      vec3 radialAccum = vec3(0.0);
      vec2 sampleUv = distortedUv;
      float decay = 1.0;

      for (int i = 0; i < 10; i++) {
        sampleUv += stepUv;
        vec2 clampedUv = clamp(sampleUv, vec2(0.001), vec2(0.999));
        vec3 s = texture2D(tDiffuse, clampedUv).rgb;
        float bright = smoothstep(0.28, 1.25, luma(s));
        radialAccum += s * bright * decay;
        decay *= 0.84;
      }
      radialAccum /= 10.0;

      // Subtle 4-tap chromatic edge halation to separate flying cubetto silhouettes
      vec2 off = uTexelSize * (2.5 + wakeGlow * 1.4);
      vec3 sR = texture2D(tDiffuse, clamp(distortedUv + vec2(off.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
      vec3 sL = texture2D(tDiffuse, clamp(distortedUv - vec2(off.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
      vec3 sU = texture2D(tDiffuse, clamp(distortedUv + vec2(0.0, off.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 sD = texture2D(tDiffuse, clamp(distortedUv - vec2(0.0, off.y), vec2(0.001), vec2(0.999))).rgb;

      vec3 edgeHalo = (
        sR * smoothstep(0.45, 1.4, luma(sR)) +
        sL * smoothstep(0.45, 1.4, luma(sL)) +
        sU * smoothstep(0.45, 1.4, luma(sU)) +
        sD * smoothstep(0.45, 1.4, luma(sD))
      ) * 0.25;

      float radialAtten = exp(-distToCore * 2.8);
      float bleedStrength = 0.11 + uPulse * 0.05 + uExplosion * 0.04;
      vec3 mysticTint = mix(vec3(0.68, 1.0, 0.96), vec3(0.84, 0.75, 1.0), smoothstep(0.05, 0.55, distToCore));

      vec3 lightBleed = (radialAccum * radialAtten * bleedStrength * mysticTint + edgeHalo * 0.06) * (1.0 - uThemeLight);
      vec3 smokeAura = uChapterColor * min(wakeGlow, 1.4) * 0.095;
      vec3 darkComposite = base.rgb + lightBleed + smokeAura;
      vec3 lightMist = mix(base.rgb, uChapterColor * 0.68, clamp(wakeGlow * 0.22, 0.0, 0.24));
      gl_FragColor = vec4(mix(darkComposite, lightMist, uThemeLight), base.a);
    }
  `,
};

const CHAPTER_CAMERA_OFFSET: Record<ChapterId, [number, number, number]> = {
  home: [0, 0.25, 7.6],
  about: [-0.75, 0.45, 8.9],
  skills: [1.05, 0.72, 9.2],
  experience: [-1.15, -0.35, 9.0],
  certifications: [0.85, -0.7, 9.3],
  publications: [0.0, 1.15, 9.1],
  education: [0.8, 0.58, 9.2],
  projects: [-1.0, 0.48, 9.25],
  cinema: [0.0, -0.85, 9.4],
  contact: [0.0, 0.22, 8.8],
};

function createBeveledCubettoGeometry(size: number, bevel: number): THREE.ExtrudeGeometry {
  const half = size / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: size - bevel * 2,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.center();
  return geo;
}

function createObsidianMicroTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(220, 220, 220, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 256; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.strokeStyle = 'rgba(40, 40, 40, 0.38)';
    ctx.strokeRect(32, 32, 192, 192);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createVolumetricBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 256);
    const vGrad = ctx.createLinearGradient(0, 256, 0, 0);
    vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    vGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.65)');
    vGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
    vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, 128, 256);

    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    hGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.85)');
    hGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
    hGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.85)');
    hGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 128, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createParticleSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(210, 255, 248, 0.85)');
    grad.addColorStop(0.65, 'rgba(94, 234, 212, 0.28)');
    grad.addColorStop(1.0, 'rgba(94, 234, 212, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Organic wispy smoke puff sprite (soft multi-lobe volumetric cloud texture)
function createSmokeWispTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const lobes = [
      [64, 64, 58, 0.36],
      [48, 56, 38, 0.24],
      [78, 58, 36, 0.22],
      [58, 78, 40, 0.2],
      [70, 46, 34, 0.18],
    ];
    for (const [cx, cy, r, alpha] of lobes) {
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0.0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(0.48, `rgba(235, 250, 255, ${alpha * 0.45})`);
      grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function ObsidianBrainCanvas({
  activeChapter,
  activeNodeId,
  scrollProgress,
  homeExitProgress,
  cubeManuallyExploded,
  onToggleCubeExplode,
  onSelectPiece,
  autoOrbit,
  resetSignal,
  stageSide,
  theme,
}: ObsidianBrainCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredPiece, setHoveredPiece] = useState<CubePieceNode | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const stateRef = useRef({
    activeChapter,
    activeNodeId,
    scrollProgress,
    homeExitProgress,
    cubeManuallyExploded,
    autoOrbit,
    resetSignal,
    lastResetSignal: resetSignal,
    userInteracting: false,
    stageSide,
    theme,
  });

  stateRef.current.activeChapter = activeChapter;
  stateRef.current.activeNodeId = activeNodeId;
  stateRef.current.scrollProgress = scrollProgress;
  stateRef.current.homeExitProgress = homeExitProgress;
  stateRef.current.cubeManuallyExploded = cubeManuallyExploded;
  stateRef.current.autoOrbit = autoOrbit;
  stateRef.current.resetSignal = resetSignal;
  stateRef.current.stageSide = stageSide;
  stateRef.current.theme = theme;

  const callbacksRef = useRef({ onToggleCubeExplode, onSelectPiece });
  callbacksRef.current = { onToggleCubeExplode, onSelectPiece };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isSoftwareGl = false;
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) {
        setWebglUnavailable(true);
        return;
      }
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param) || '');
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x04070a);
    scene.fog = new THREE.FogExp2(0x04070a, 0.024);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 140);
    camera.position.set(0, 0.25, 7.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Studio Lighting Rig + Diffused Interactive Cursor Light
    const hemiLight = new THREE.HemisphereLight(0xa5b4fc, 0x04070a, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.0);
    keyLight.position.set(7, 10, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.55);
    rimLight.position.set(-8, -5, -7);
    scene.add(rimLight);

    const corePointLight = new THREE.PointLight(0x5eead4, 2.5, 22, 1.35);
    corePointLight.position.set(0, 0, 0);
    scene.add(corePointLight);

    const mysticVioletLight = new THREE.PointLight(0xa78bfa, 1.8, 18, 1.45);
    mysticVioletLight.position.set(0.15, -0.1, 0.15);
    scene.add(mysticVioletLight);

    const cursorPointLight = new THREE.PointLight(0x5eead4, 0, 8.5, 1.45);
    scene.add(cursorPointLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.rotateSpeed = 0.65;

    controls.addEventListener('start', () => {
      stateRef.current.userInteracting = true;
    });
    controls.addEventListener('end', () => {
      stateRef.current.userInteracting = false;
    });

    // =========================================================================
    // LAYER 1 & 2: 3D SPATIAL ROOM CORRIDOR, PORTAL GATES & MULTI-DEPTH PARALLAX
    // =========================================================================
    const spatialWorldGroup = new THREE.Group();
    scene.add(spatialWorldGroup);

    const portalBaseGeo = new THREE.RingGeometry(4.2, 4.24, 6);
    const portalCornerGeo = new THREE.RingGeometry(4.75, 4.82, 4);

    interface PortalGate {
      group: THREE.Group;
      ringMat: THREE.MeshBasicMaterial;
      zPos: number;
      chapterId: ChapterId;
      baseAngle: number;
    }
    const portalGates: PortalGate[] = [];

    CHAPTERS.forEach((chapter, idx) => {
      const zPos = -(idx / Math.max(1, CHAPTERS.length - 1)) * ROOM_TUNNEL_SPAN;
      const palette = CHAPTER_PALETTES[chapter.id];
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(palette.obsidian),
        transparent: true,
        opacity: idx === 0 ? 0.04 : 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const gateGroup = new THREE.Group();
      gateGroup.position.set(
        Math.sin(idx * 0.9) * 0.75,
        Math.cos(idx * 0.7) * 0.45,
        zPos
      );

      const hexRing = new THREE.Mesh(portalBaseGeo, ringMat);
      hexRing.rotation.z = idx * 0.28;
      gateGroup.add(hexRing);

      const bracketRing = new THREE.Mesh(portalCornerGeo, ringMat);
      bracketRing.rotation.z = Math.PI / 4 + idx * 0.18;
      bracketRing.position.z = -0.35;
      gateGroup.add(bracketRing);

      spatialWorldGroup.add(gateGroup);
      portalGates.push({
        group: gateGroup,
        ringMat,
        zPos,
        chapterId: chapter.id,
        baseAngle: idx * 0.28,
      });
    });

    // Mid-depth 3D tunnel data dust distributed throughout the full -Z room corridor
    const moteSprite = createParticleSpriteTexture();
    const smokeWispSprite = createSmokeWispTexture();

    const tunnelPos = new Float32Array(TUNNEL_DUST_COUNT * 3);
    const tunnelCol = new Float32Array(TUNNEL_DUST_COUNT * 3);
    const tunnelPalette = [
      new THREE.Color(0x5eead4),
      new THREE.Color(0x38bdf8),
      new THREE.Color(0xa78bfa),
      new THREE.Color(0x34d399),
      new THREE.Color(0xf472b6),
    ];
    for (let i = 0; i < TUNNEL_DUST_COUNT; i++) {
      const t = i / TUNNEL_DUST_COUNT;
      const angle = i * 2.3999632;
      const radius = 2.6 + ((i * 17) % 100) * 0.085;
      tunnelPos[i * 3 + 0] = Math.cos(angle) * radius;
      tunnelPos[i * 3 + 1] = Math.sin(angle) * radius * 0.72;
      tunnelPos[i * 3 + 2] = 6.5 - t * (ROOM_TUNNEL_SPAN + 18.0);
      const col = tunnelPalette[i % tunnelPalette.length];
      tunnelCol[i * 3 + 0] = col.r;
      tunnelCol[i * 3 + 1] = col.g;
      tunnelCol[i * 3 + 2] = col.b;
    }
    const tunnelDustGeo = new THREE.BufferGeometry();
    tunnelDustGeo.setAttribute('position', new THREE.BufferAttribute(tunnelPos, 3));
    tunnelDustGeo.setAttribute('color', new THREE.BufferAttribute(tunnelCol, 3));
    const tunnelDustMat = new THREE.PointsMaterial({
      size: 0.13,
      map: moteSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const tunnelDustPoints = new THREE.Points(tunnelDustGeo, tunnelDustMat);
    tunnelDustPoints.frustumCulled = false;
    spatialWorldGroup.add(tunnelDustPoints);

    // Far deep-space backdrop stars (slowest parallax layer)
    const farStarGroup = new THREE.Group();
    scene.add(farStarGroup);
    const farPos = new Float32Array(FAR_STAR_COUNT * 3);
    for (let i = 0; i < FAR_STAR_COUNT; i++) {
      const a = i * 1.6180339 * Math.PI * 2;
      const r = 10 + ((i * 37) % 100) * 0.22;
      farPos[i * 3 + 0] = Math.cos(a) * r;
      farPos[i * 3 + 1] = Math.sin(a) * r * 0.7;
      farPos[i * 3 + 2] = -24 + ((i * 53) % 100) * 0.36;
    }
    const farStarGeo = new THREE.BufferGeometry();
    farStarGeo.setAttribute('position', new THREE.BufferAttribute(farPos, 3));
    const farStarMat = new THREE.PointsMaterial({
      size: 0.11,
      map: moteSprite,
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const farStars = new THREE.Points(farStarGeo, farStarMat);
    farStars.frustumCulled = false;
    farStarGroup.add(farStars);

    // Foreground high-parallax motes floating ahead of the assembly
    const foregroundGroup = new THREE.Group();
    scene.add(foregroundGroup);
    const fgPos = new Float32Array(FOREGROUND_MOTE_COUNT * 3);
    for (let i = 0; i < FOREGROUND_MOTE_COUNT; i++) {
      const a = i * 2.13;
      const r = 1.6 + ((i * 29) % 100) * 0.04;
      fgPos[i * 3 + 0] = Math.cos(a) * r * 1.4;
      fgPos[i * 3 + 1] = Math.sin(a) * r * 0.9;
      fgPos[i * 3 + 2] = 2.4 + ((i * 11) % 30) * 0.1;
    }
    const fgGeo = new THREE.BufferGeometry();
    fgGeo.setAttribute('position', new THREE.BufferAttribute(fgPos, 3));
    const fgMat = new THREE.PointsMaterial({
      size: 0.09,
      map: moteSprite,
      color: 0x5eead4,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fgPoints = new THREE.Points(fgGeo, fgMat);
    fgPoints.frustumCulled = false;
    foregroundGroup.add(fgPoints);

    // =========================================================================
    // LAYER 3: MASTER KNOWLEDGE CUBE ASSEMBLY + 2,200 MORPHING PARTICLES
    // =========================================================================
    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    const activePieceLight = new THREE.PointLight(0x5eead4, 0, 5.2, 1.8);
    assemblyGroup.add(activePieceLight);

    // GPU-driven Morphing Particle Sculpture (Cube <-> VS Logo <-> Skills <-> Certifications...)
    const morphLibrary = createMorphTargetLibrary();
    const morphPosA = new Float32Array(morphLibrary.cube);
    const morphPosB = new Float32Array(morphLibrary.cube);
    const morphRandom = new Float32Array(MORPH_PARTICLE_COUNT * 3);
    for (let i = 0; i < MORPH_PARTICLE_COUNT; i++) {
      const th = i * 2.3999632;
      const ph = Math.acos(1 - (2 * (i + 0.5)) / MORPH_PARTICLE_COUNT);
      morphRandom[i * 3 + 0] = Math.sin(ph) * Math.cos(th);
      morphRandom[i * 3 + 1] = Math.cos(ph);
      morphRandom[i * 3 + 2] = Math.sin(ph) * Math.sin(th);
    }

    const morphGeo = new THREE.BufferGeometry();
    morphGeo.setAttribute('position', new THREE.BufferAttribute(morphPosA, 3));
    morphGeo.setAttribute('aPosA', new THREE.BufferAttribute(morphPosA, 3));
    morphGeo.setAttribute('aPosB', new THREE.BufferAttribute(morphPosB, 3));
    morphGeo.setAttribute('aRandom', new THREE.BufferAttribute(morphRandom, 3));

    const morphShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uMorph: { value: 1.0 },
        uBurst: { value: 0.0 },
        uIntro: { value: 0.0 },
        uTime: { value: 0.0 },
        uExplosion: { value: 0.0 },
        uThemeLight: { value: 0.0 },
        uColorA: { value: new THREE.Color(0x5eead4) },
        uColorB: { value: new THREE.Color(0x22d3ee) },
        uMouseLocal: { value: new THREE.Vector3(0, 0, 5) },
        uPixelRatio: { value: dpr },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aPosA;
        attribute vec3 aPosB;
        attribute vec3 aRandom;

        uniform float uMorph;
        uniform float uBurst;
        uniform float uIntro;
        uniform float uTime;
        uniform float uExplosion;
        uniform vec3 uMouseLocal;
        uniform float uPixelRatio;

        varying float vHighlight;
        varying float vBurst;

        void main() {
          float smoothT = smoothstep(0.0, 1.0, uMorph);
          vec3 morphed = mix(aPosA, aPosB, smoothT);

          // Swirl vortex explosion between morph targets
          float angle = uBurst * 3.4 + (1.0 - uIntro) * 4.2 + length(aRandom) * 1.4;
          float c = cos(angle);
          float s = sin(angle);
          vec3 swirled = vec3(
            aRandom.x * c - aRandom.z * s,
            aRandom.y + sin(uTime * 2.0 + aRandom.x * 6.0) * 0.25,
            aRandom.x * s + aRandom.z * c
          );

          vec3 pos = morphed + swirled * (uBurst * 2.15 + (1.0 - uIntro) * 4.4);

          // Organic breathing micro-float
          pos += aRandom * sin(uTime * 1.6 + aRandom.y * 5.0) * 0.035;

          // Liquid magnetic ripple away from pointer in 3D space
          vec3 fromMouse = pos - uMouseLocal;
          float mDist = length(fromMouse);
          float ripple = exp(-mDist * 0.95) * 0.36;
          pos += normalize(fromMouse + vec3(0.0001)) * ripple;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          float depthScale = clamp(18.0 / max(-mvPosition.z, 2.0), 1.0, 7.0);
          float basePt = mix(2.2, 4.4, max(uBurst, uExplosion * 0.45));
          gl_PointSize = (basePt + ripple * 4.5) * depthScale * (uPixelRatio * 0.55);

          vHighlight = clamp(ripple * 2.4 + uBurst * 0.85, 0.0, 1.0);
          vBurst = uBurst;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uExplosion;
        uniform float uThemeLight;
        uniform float uIntro;

        varying float vHighlight;
        varying float vBurst;

        void main() {
          vec2 cxy = 2.0 * gl_PointCoord - 1.0;
          float r2 = dot(cxy, cxy);
          if (r2 > 1.0) discard;

          float soft = pow(1.0 - r2, 1.8);
          vec3 darkCol = mix(uColorA, uColorB, 0.45 + 0.45 * vBurst);
          darkCol = mix(darkCol, vec3(0.95, 1.0, 0.99), vHighlight * 0.55);

          vec3 jewelBase = mix(uColorA, uColorB, 0.45) * 0.68;
          vec3 lightInk = mix(jewelBase, vec3(0.04, 0.14, 0.22), vHighlight * 0.32);
          vec3 col = mix(darkCol, lightInk, uThemeLight);

          float visibility = max(uExplosion * 0.88, max(vBurst * 1.0, (1.0 - uIntro) * 0.95 + 0.22));
          float alpha = soft * visibility * mix(0.86, 0.78, uThemeLight);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const morphPoints = new THREE.Points(morphGeo, morphShaderMat);
    morphPoints.frustumCulled = false;
    assemblyGroup.add(morphPoints);

    // 1. MULTI-INTENSITY LUMINOUS PULSING SPHERE
    const sphereGroup = new THREE.Group();
    assemblyGroup.add(sphereGroup);

    const coreInnerGeo = new THREE.SphereGeometry(0.3, 32, 32);
    const coreInnerMat = new THREE.MeshStandardMaterial({
      color: 0xf0fdfa,
      emissive: 0x5eead4,
      emissiveIntensity: 3.0,
      roughness: 0.08,
      metalness: 0.1,
    });
    const coreInnerMesh = new THREE.Mesh(coreInnerGeo, coreInnerMat);
    sphereGroup.add(coreInnerMesh);

    const coreMidGeo = new THREE.SphereGeometry(0.54, 32, 32);
    const coreMidMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMidMesh = new THREE.Mesh(coreMidGeo, coreMidMat);
    sphereGroup.add(coreMidMesh);

    const coreAuraGeo = new THREE.SphereGeometry(0.98, 24, 24);
    const coreAuraMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreAuraMesh = new THREE.Mesh(coreAuraGeo, coreAuraMat);
    sphereGroup.add(coreAuraMesh);

    const coreOrbitGeo = new THREE.TorusGeometry(0.66, 0.013, 12, 64);
    const coreOrbitMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreOrbitRing = new THREE.Mesh(coreOrbitGeo, coreOrbitMat);
    sphereGroup.add(coreOrbitRing);

    const coreOrbitOuterGeo = new THREE.TorusGeometry(0.84, 0.008, 10, 84);
    const coreOrbitOuterMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreOrbitRingOuter = new THREE.Mesh(coreOrbitOuterGeo, coreOrbitOuterMat);
    coreOrbitRingOuter.rotation.set(0.65, 0.35, 0.4);
    sphereGroup.add(coreOrbitRingOuter);

    // 2. VOLUMETRIC MYSTICAL LIGHT BEAMS POURING OUT THROUGH THE FISSURES
    const beamTexture = createVolumetricBeamTexture();
    const beamPalette = [0x5eead4, 0x38bdf8, 0xa78bfa, 0xf472b6, 0x34d399];
    const lightBeamsGroup = new THREE.Group();
    assemblyGroup.add(lightBeamsGroup);

    const fissureDirections: [number, number, number][] = [
      [0.45, 0.45, 1.0],
      [-0.45, 0.45, 1.0],
      [0.45, -0.45, 1.0],
      [-0.45, -0.45, 1.0],
      [0.45, 0.45, -1.0],
      [-0.45, 0.45, -1.0],
      [0.45, -0.45, -1.0],
      [-0.45, -0.45, -1.0],
      [1.0, 0.45, 0.0],
      [-1.0, 0.45, 0.0],
      [1.0, -0.45, 0.0],
      [-1.0, -0.45, 0.0],
      [0.0, 1.0, 0.45],
      [0.0, 1.0, -0.45],
      [0.0, -1.0, 0.45],
      [0.0, -1.0, -0.45],
      [0.5, 0.0, 0.5],
      [-0.5, 0.0, 0.5],
      [0.5, 0.0, -0.5],
      [-0.5, 0.0, -0.5],
    ];

    const beamPlaneGeo = new THREE.PlaneGeometry(0.42, 3.0);
    beamPlaneGeo.translate(0, 1.5, 0);

    interface BeamRuntime {
      group: THREE.Group;
      mat: THREE.MeshBasicMaterial;
      phase: number;
    }
    const beamsRuntime: BeamRuntime[] = [];

    fissureDirections.forEach((dirArr, idx) => {
      const dir = new THREE.Vector3(...dirArr).normalize();
      const beamColor = beamPalette[idx % beamPalette.length];
      const beamMat = new THREE.MeshBasicMaterial({
        map: beamTexture,
        color: beamColor,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const beamNode = new THREE.Group();
      const p1 = new THREE.Mesh(beamPlaneGeo, beamMat);
      const p2 = new THREE.Mesh(beamPlaneGeo, beamMat);
      p2.rotation.y = Math.PI / 2;
      beamNode.add(p1, p2);

      beamNode.quaternion.setFromUnitVectors(_upAxis, dir);
      lightBeamsGroup.add(beamNode);

      beamsRuntime.push({
        group: beamNode,
        mat: beamMat,
        phase: idx * 0.63,
      });
    });

    // 3. INWARD-FLOWING PARTICLE FIELD SURROUNDING THE CENTRAL GLOWING SPHERE
    const MAX_MOTE_COUNT = 260;
    const motePositions = new Float32Array(MAX_MOTE_COUNT * 3);
    const moteColors = new Float32Array(MAX_MOTE_COUNT * 3);

    interface MoteData {
      dir: THREE.Vector3;
      radius: number;
      maxRadius: number;
      speed: number;
      swirlSpeed: number;
      angle: number;
      color: THREE.Color;
    }

    const motesData: MoteData[] = [];
    const motePalette = [
      new THREE.Color(0x5eead4),
      new THREE.Color(0x38bdf8),
      new THREE.Color(0xa78bfa),
      new THREE.Color(0xf472b6),
    ];

    for (let i = 0; i < MAX_MOTE_COUNT; i++) {
      const theta = i * 2.3999632;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / MAX_MOTE_COUNT);
      const dir = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      ).normalize();
      const maxR = 3.8 + ((i * 19) % 10) * 0.24;
      const startR = 0.6 + ((i * 31) % 100) * 0.045;
      const col = motePalette[i % motePalette.length];

      motesData.push({
        dir,
        radius: startR,
        maxRadius: maxR,
        speed: 0.45 + ((i * 13) % 8) * 0.08,
        swirlSpeed: (i % 2 === 0 ? 1 : -1) * (0.18 + ((i * 7) % 5) * 0.05),
        angle: theta,
        color: col,
      });

      motePositions[i * 3 + 0] = dir.x * startR;
      motePositions[i * 3 + 1] = dir.y * startR;
      motePositions[i * 3 + 2] = dir.z * startR;

      moteColors[i * 3 + 0] = col.r;
      moteColors[i * 3 + 1] = col.g;
      moteColors[i * 3 + 2] = col.b;
    }

    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
    moteGeo.setDrawRange(0, 0);

    const moteMat = new THREE.PointsMaterial({
      size: 0.14,
      map: moteSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const motePoints = new THREE.Points(moteGeo, moteMat);
    motePoints.frustumCulled = false;
    assemblyGroup.add(motePoints);

    // 4. 26 MYSTICAL IRIDESCENT OBSIDIAN CUBETTI
    const cubettoSize = 0.64;
    const assembledSpacing = 0.705;
    const cubettoGeo = createBeveledCubettoGeometry(cubettoSize, 0.042);
    const cubettoEdgesGeo = new THREE.EdgesGeometry(cubettoGeo, 26);

    const microTex = createObsidianMicroTexture();
    microTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const clickableMeshes: THREE.Object3D[] = [];

    interface PieceRuntime {
      node: CubePieceNode;
      group: THREE.Group;
      bodyMesh: THREE.Mesh;
      bodyMat: THREE.MeshPhysicalMaterial;
      edgeMat: THREE.LineBasicMaterial;
      baseColor: THREE.Color;
      assembledPos: THREE.Vector3;
      radialDir: THREE.Vector3;
      explodedPos: THREE.Vector3;
      introStartPos: THREE.Vector3;
      phase: number;
      surgeAmount: number;
      hoverAmount: number;
      worldPos: THREE.Vector3;
    }

    const piecesRuntime: PieceRuntime[] = [];

    CUBE_PIECES.forEach((piece, idx) => {
      const pieceGroup = new THREE.Group();
      const [gx, gy, gz] = piece.gridPos;
      const assembledPos = new THREE.Vector3(
        gx * assembledSpacing,
        gy * assembledSpacing,
        gz * assembledSpacing
      );
      const radialDir = new THREE.Vector3(gx, gy, gz).normalize();
      const explodedPos = radialDir.clone().multiplyScalar(piece.explodedDistance);
      const introStartPos = radialDir.clone().multiplyScalar(4.6 + (idx % 5) * 0.45);

      pieceGroup.position.copy(introStartPos);

      const baseColor = new THREE.Color(piece.tonalColor);

      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x080d14,
        emissive: baseColor,
        emissiveIntensity: 0.14,
        metalness: 0.84,
        roughness: 0.2,
        roughnessMap: microTex,
        bumpMap: microTex,
        bumpScale: 0.006,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
        transparent: true,
        opacity: 1.0,
        depthWrite: true,
        iridescence: isSoftwareGl ? 0 : 0.95,
        iridescenceIOR: 1.45,
        iridescenceThicknessRange: [180, 540],
      });

      const bodyMesh = new THREE.Mesh(cubettoGeo, bodyMat);
      bodyMesh.userData = { pieceId: piece.id };
      pieceGroup.add(bodyMesh);

      const edgeMat = new THREE.LineBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.62,
      });
      const edgeLines = new THREE.LineSegments(cubettoEdgesGeo, edgeMat);
      edgeLines.scale.setScalar(1.002);
      pieceGroup.add(edgeLines);

      assemblyGroup.add(pieceGroup);
      clickableMeshes.push(bodyMesh);

      piecesRuntime.push({
        node: piece,
        group: pieceGroup,
        bodyMesh,
        bodyMat,
        edgeMat,
        baseColor,
        assembledPos,
        radialDir,
        explodedPos,
        introStartPos,
        phase: idx * 0.57,
        surgeAmount: 0,
        hoverAmount: 0,
        worldPos: new THREE.Vector3(),
      });
    });

    // 5. 26 RADIAL TETHER BEAMS
    const tetherPositions = new Float32Array(CUBE_PIECES.length * 6);
    const tetherColors = new Float32Array(CUBE_PIECES.length * 6);
    const tetherGeo = new THREE.BufferGeometry();
    tetherGeo.setAttribute('position', new THREE.BufferAttribute(tetherPositions, 3));
    tetherGeo.setAttribute('color', new THREE.BufferAttribute(tetherColors, 3));

    const tetherMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
    });
    const tetherLines = new THREE.LineSegments(tetherGeo, tetherMat);
    tetherLines.frustumCulled = false;
    assemblyGroup.add(tetherLines);

    // =========================================================================
    // LAYER 4: INTERACTIVE LIQUID SMOKE TRAIL + ENERGETIC SPARKS
    // =========================================================================
    interface TrailParticle {
      active: boolean;
      age: number;
      maxAge: number;
      pos: THREE.Vector3;
      vel: THREE.Vector3;
      seed: number;
      color: THREE.Color;
    }

    const smokePool: TrailParticle[] = Array.from({ length: SMOKE_POOL_SIZE }, (_, i) => ({
      active: false,
      age: 0,
      maxAge: 1.45,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      seed: i * 1.37,
      color: new THREE.Color(0x5eead4),
    }));
    const sparkPool: TrailParticle[] = Array.from({ length: SPARK_POOL_SIZE }, (_, i) => ({
      active: false,
      age: 0,
      maxAge: 0.85,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      seed: i * 2.19,
      color: new THREE.Color(0x38bdf8),
    }));

    const smokePositions = new Float32Array(SMOKE_POOL_SIZE * 3);
    const smokeColors = new Float32Array(SMOKE_POOL_SIZE * 3);
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));
    smokeGeo.setAttribute('color', new THREE.BufferAttribute(smokeColors, 3));
    const smokeMat = new THREE.PointsMaterial({
      size: 1.35,
      map: smokeWispSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const smokePoints = new THREE.Points(smokeGeo, smokeMat);
    smokePoints.frustumCulled = false;
    scene.add(smokePoints);

    const sparkPositions = new Float32Array(SPARK_POOL_SIZE * 3);
    const sparkColors = new Float32Array(SPARK_POOL_SIZE * 3);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.16,
      map: moteSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    sparkPoints.frustumCulled = false;
    scene.add(sparkPoints);

    let smokeCursor = 0;
    let sparkCursor = 0;
    const screenTrailHistory = Array.from({ length: TRAIL_POINT_COUNT }, () => ({
      u: 0.5,
      v: 0.5,
      strength: 0,
    }));
    let trailHeadIdx = 0;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // =========================================================================
    // POST-PROCESSING: DYNAMIC SSAO + VOLUMETRIC LIGHT-BLEED & FLUID WAKE SHADER
    // =========================================================================
    let composer: EffectComposer | null = null;
    let ssaoPass: SSAOPass | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let lightBleedPass: ShaderPass | null = null;
    let outputPass: OutputPass | null = null;

    class VisibilityGuardPass extends Pass {
      private hide: boolean;
      constructor(hide: boolean) {
        super();
        this.hide = hide;
        this.needsSwap = false;
      }
      render() {
        const visible = !this.hide;
        lightBeamsGroup.visible = visible;
        coreMidMesh.visible = visible;
        coreAuraMesh.visible = visible;
        coreOrbitRing.visible = visible;
        coreOrbitRingOuter.visible = visible;
        morphPoints.visible = visible;
        smokePoints.visible = visible;
        sparkPoints.visible = visible;
        spatialWorldGroup.visible = visible;
        foregroundGroup.visible = visible;
      }
    }

    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      composer.addPass(new VisibilityGuardPass(true));

      ssaoPass = new SSAOPass(scene, camera, width, height, 24);
      ssaoPass.kernelRadius = 12;
      ssaoPass.minDistance = 0.004;
      ssaoPass.maxDistance = 0.14;
      ssaoPass.output = SSAOPass.OUTPUT.Default;
      composer.addPass(ssaoPass);

      composer.addPass(new VisibilityGuardPass(false));

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.14,
        0.32,
        0.85
      );
      composer.addPass(bloomPass);

      lightBleedPass = new ShaderPass(LightBleedShader);
      lightBleedPass.uniforms.uTexelSize.value.set(1 / width, 1 / height);
      composer.addPass(lightBleedPass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);
    }

    // =========================================================================
    // POINTER TRACKING, RAYCASTING & SMOKE TRAIL EMISSION
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(0, 0);
    const pointerTarget = new THREE.Vector2(0, 0);
    const pointerSmooth = new THREE.Vector2(0, 0);
    let pointerActive = false;
    let pointerVelocityMag = 0;
    let lastTrailEmitAt = 0;
    let prevPointerClient = { x: width * 0.5, y: height * 0.5, initialized: false };
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverTime = 0;
    let currentHoveredId: string | null = null;
    let roomZ = 0;

    const spawnSmokeAt = (wx: number, wy: number, wz: number, vx: number, vy: number) => {
      const chColor = _activeChapterColor;

      const puff = smokePool[smokeCursor % SMOKE_POOL_SIZE];
      smokeCursor++;
      puff.active = true;
      puff.age = 0;
      puff.maxAge = 1.15 + Math.random() * 0.55;
      puff.pos.set(
        wx + (Math.random() - 0.5) * 0.16,
        wy + (Math.random() - 0.5) * 0.16,
        wz + (Math.random() - 0.5) * 0.25
      );
      puff.vel.set(
        vx * 0.28 + (Math.random() - 0.5) * 0.35,
        vy * 0.28 + 0.18 + Math.random() * 0.22,
        (Math.random() - 0.5) * 0.25
      );
      puff.color.copy(chColor).lerp(BREATH_ACCENT_VIOLET, 0.28);

      for (let k = 0; k < 2; k++) {
        const sp = sparkPool[sparkCursor % SPARK_POOL_SIZE];
        sparkCursor++;
        sp.active = true;
        sp.age = 0;
        sp.maxAge = 0.65 + Math.random() * 0.4;
        sp.pos.set(
          wx + (Math.random() - 0.5) * 0.1,
          wy + (Math.random() - 0.5) * 0.1,
          wz + (Math.random() - 0.5) * 0.2
        );
        sp.vel.set(
          vx * 0.55 + (Math.random() - 0.5) * 1.1,
          vy * 0.55 + (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 0.9
        );
        sp.color.copy(chColor).lerp(_highlightEdgeWhite, 0.35);
      }
    };

    const updateNdcFromClient = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      pointerTarget.set(
        THREE.MathUtils.clamp(pointerNdc.x, -1, 1),
        THREE.MathUtils.clamp(pointerNdc.y, -1, 1)
      );
      pointerActive = true;
    };

    const isOverUiElement = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(
        target.closest('.pointer-events-auto, button, a, input, header, nav, [role="dialog"]')
      );
    };

    const onPointerMove = (e: PointerEvent) => {
      updateNdcFromClient(e.clientX, e.clientY);

      const now = performance.now();
      const dtMove = prevPointerClient.initialized
        ? Math.max(1, now - lastTrailEmitAt)
        : 16;
      const dxPx = prevPointerClient.initialized ? e.clientX - prevPointerClient.x : 0;
      const dyPx = prevPointerClient.initialized ? e.clientY - prevPointerClient.y : 0;
      prevPointerClient = { x: e.clientX, y: e.clientY, initialized: true };

      const moveDist = Math.hypot(dxPx, dyPx);
      if (moveDist > 2.5 && now - lastTrailEmitAt > 18) {
        lastTrailEmitAt = now;
        pointerVelocityMag = Math.min(1.6, moveDist / Math.max(8, dtMove) * 0.32);

        // Record shader fluid distortion wake trail in screen UV
        trailHeadIdx = (trailHeadIdx + 1) % TRAIL_POINT_COUNT;
        screenTrailHistory[trailHeadIdx].u = pointerNdc.x * 0.5 + 0.5;
        screenTrailHistory[trailHeadIdx].v = pointerNdc.y * 0.5 + 0.5;
        screenTrailHistory[trailHeadIdx].strength = Math.min(1.0, 0.45 + moveDist * 0.015);

        // Emit 3D volumetric smoke + energy sparks along the projected room front plane
        _smokePlane.constant = -(roomZ + 1.45);
        _smokeRay.origin.copy(camera.position);
        _vec3D.set(pointerNdc.x, pointerNdc.y, 0.5).unproject(camera);
        _smokeRay.direction.copy(_vec3D).sub(camera.position).normalize();
        if (_smokeRay.intersectPlane(_smokePlane, _smokeHit)) {
          const vx = THREE.MathUtils.clamp(dxPx * 0.032, -3.2, 3.2);
          const vy = THREE.MathUtils.clamp(-dyPx * 0.032, -3.2, 3.2);
          spawnSmokeAt(_smokeHit.x, _smokeHit.y, _smokeHit.z, vx, vy);
        }
      }

      if (now - lastHoverTime < 26) return;
      lastHoverTime = now;

      if (isOverUiElement(e.target)) {
        if (currentHoveredId !== null) {
          currentHoveredId = null;
          document.body.style.cursor = '';
          setHoveredPiece(null);
        }
        return;
      }

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const nextId = hits.length > 0 ? (hits[0].object.userData.pieceId as string) : null;

      if (nextId !== currentHoveredId) {
        currentHoveredId = nextId;
        document.body.style.cursor = nextId ? 'pointer' : '';
        const found = nextId ? CUBE_PIECES.find((p) => p.id === nextId) || null : null;
        setHoveredPiece(found);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      updateNdcFromClient(e.clientX, e.clientY);
      if (isOverUiElement(e.target)) {
        pointerDownPos = { x: -9999, y: -9999 };
        return;
      }
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isOverUiElement(e.target)) return;
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return;

      updateNdcFromClient(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.pieceId as string;
        if (stateRef.current.activeChapter === 'home' && !stateRef.current.cubeManuallyExploded) {
          callbacksRef.current.onToggleCubeExplode();
          return;
        }
        const piece = CUBE_PIECES.find((p) => p.id === pid);
        if (piece) {
          callbacksRef.current.onSelectPiece(piece);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });

    // =========================================================================
    // ANIMATION LOOP
    // =========================================================================
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let currentExplosion = 0;
    let currentViewOffsetX = 0;
    let homeSpinAngle = 0.65;
    let activeFlash = 0;
    let prevActiveChapter: ChapterId = stateRef.current.activeChapter;
    let prevActiveNode = stateRef.current.activeNodeId;
    let wasExploded = false;
    let contactProximitySmoothed = 0;
    let breathPhase = 0;
    let breathHarmonicPhase = 0;
    let breathColorPhase = 0;
    let themeLightBlend = stateRef.current.theme === 'light' ? 1.0 : 0.0;
    let smoothedScrollProgress = stateRef.current.scrollProgress;
    let prevRoomZ = 0;
    let scrollVelocitySmoothed = 0;
    let currentFov = 44;

    // Intro assembly + Morph state
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let introElapsed = prefersReducedMotion ? 1.45 : 0;
    let activeMorphShape: MorphShapeId = CHAPTER_MORPH_SHAPE[stateRef.current.activeChapter];
    let morphProgress = 1.0;

    const triggerMorphTo = (nextShape: MorphShapeId) => {
      if (nextShape === activeMorphShape && morphProgress > 0.85) return;
      const posAttrA = morphGeo.attributes.aPosA as THREE.BufferAttribute;
      const posAttrB = morphGeo.attributes.aPosB as THREE.BufferAttribute;
      const arrA = posAttrA.array as Float32Array;
      const arrB = posAttrB.array as Float32Array;

      // Snapshot current morphed positions into A so mid-flight transitions are seamless
      const t = THREE.MathUtils.smoothstep(morphProgress, 0, 1);
      for (let i = 0; i < arrA.length; i++) {
        arrA[i] = arrA[i] + (arrB[i] - arrA[i]) * t;
      }
      arrB.set(morphLibrary[nextShape]);
      posAttrA.needsUpdate = true;
      posAttrB.needsUpdate = true;

      activeMorphShape = nextShape;
      morphProgress = 0.0;
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const st = stateRef.current;

      // 1. Intro particle-to-cube assembly (0..1 over 1.35s)
      introElapsed = Math.min(1.4, introElapsed + delta);
      const introLinear = THREE.MathUtils.clamp(introElapsed / 1.35, 0, 1);
      const introProgress = 1 - Math.pow(1 - introLinear, 3);

      // 2. Smooth 3D camera travel down -Z tunnel across rooms
      smoothedScrollProgress = THREE.MathUtils.damp(
        smoothedScrollProgress,
        st.scrollProgress,
        5.5,
        delta
      );
      roomZ = -smoothedScrollProgress * ROOM_TUNNEL_SPAN;
      const deltaRoomZ = roomZ - prevRoomZ;
      prevRoomZ = roomZ;

      const instVel = Math.abs(deltaRoomZ) / Math.max(0.008, delta);
      scrollVelocitySmoothed = THREE.MathUtils.damp(
        scrollVelocitySmoothed,
        Math.min(1.0, instVel / 18.0),
        6.0,
        delta
      );

      // Scroll-scrubbed explosion progress
      const targetExplosion = st.cubeManuallyExploded
        ? 1
        : THREE.MathUtils.clamp(st.homeExitProgress * 1.15, 0, 1);
      currentExplosion = THREE.MathUtils.damp(currentExplosion, targetExplosion, 4.8, delta);
      const easedExp = THREE.MathUtils.smootherstep(currentExplosion, 0, 1);

      // Contextual Audio Triggers & Particle Morph Triggers
      const isNowExploded = targetExplosion > 0.28;
      if (isNowExploded !== wasExploded) {
        wasExploded = isNowExploded;
        soundEngine.playExplosionThrum(isNowExploded);
      }

      if (st.activeChapter !== prevActiveChapter) {
        prevActiveChapter = st.activeChapter;
        triggerMorphTo(CHAPTER_MORPH_SHAPE[st.activeChapter]);
        soundEngine.playChapterSignature(st.activeChapter);
      }

      if (st.activeNodeId !== prevActiveNode) {
        prevActiveNode = st.activeNodeId;
        activeFlash = 1.0;
        const piece = CUBE_PIECES.find((p) => p.id === st.activeNodeId);
        if (easedExp > 0.12 || isNowExploded) {
          soundEngine.playCubettoClick(piece?.category ?? st.activeChapter);
        }
      }
      activeFlash = THREE.MathUtils.damp(activeFlash, 0, 3.8, delta);

      // Advance particle morph & scatter burst wave
      if (morphProgress < 1.0) {
        morphProgress = Math.min(1.0, morphProgress + delta * 0.92);
      }
      const morphEase = THREE.MathUtils.smoothstep(morphProgress, 0, 1);
      const morphBurst = Math.sin(Math.PI * morphEase) * (prefersReducedMotion ? 0.15 : 1.0);

      // 3. Continuous 3D Multi-Layer Mouse Parallax (works smoothly even when stationary)
      const parallaxAmp = prefersReducedMotion ? 0.15 : 1.0;
      const targetPx = pointerActive ? pointerTarget.x : Math.sin(elapsed * 0.35) * 0.14;
      const targetPy = pointerActive ? pointerTarget.y : Math.cos(elapsed * 0.28) * 0.1;
      pointerSmooth.x = THREE.MathUtils.damp(pointerSmooth.x, targetPx, 4.4, delta);
      pointerSmooth.y = THREE.MathUtils.damp(pointerSmooth.y, targetPy, 4.4, delta);
      pointerVelocityMag = THREE.MathUtils.damp(pointerVelocityMag, 0, 4.0, delta);

      // Propagate subtle depth parallax to DOM layer via CSS custom properties (zero React re-renders)
      const docStyle = document.documentElement.style;
      docStyle.setProperty('--parallax-x', `${(pointerSmooth.x * -10 * parallaxAmp).toFixed(2)}px`);
      docStyle.setProperty('--parallax-y', `${(pointerSmooth.y * 8 * parallaxAmp).toFixed(2)}px`);

      // Parallax Depth Plane Positioning:
      farStarGroup.position.set(
        -pointerSmooth.x * 0.35 * parallaxAmp,
        -pointerSmooth.y * 0.25 * parallaxAmp,
        roomZ * 0.35
      );
      spatialWorldGroup.position.set(
        -pointerSmooth.x * 0.55 * parallaxAmp,
        -pointerSmooth.y * 0.42 * parallaxAmp,
        0
      );
      foregroundGroup.position.set(
        pointerSmooth.x * 1.1 * parallaxAmp,
        pointerSmooth.y * 0.85 * parallaxAmp,
        roomZ
      );

      // Update Room Portal Rings along Z-tunnel
      for (let p = 0; p < portalGates.length; p++) {
        const pg = portalGates[p];
        const chPal = CHAPTER_PALETTES[pg.chapterId];
        _portalObsidianCol.set(chPal.obsidian);
        _portalLightCol.set(chPal.lightInk);
        pg.ringMat.color.copy(_portalObsidianCol).lerp(_portalLightCol, themeLightBlend);

        const dist = pg.zPos - roomZ;
        const isCurrentGate = pg.chapterId === st.activeChapter;
        const proximity = Math.exp(-Math.abs(dist) * 0.14);
        pg.group.rotation.z = pg.baseAngle + elapsed * 0.06 * (p % 2 === 0 ? 1 : -1) + pointerSmooth.x * 0.08;
        const obsidianRingAlpha = 0.05 + proximity * 0.24 + (isCurrentGate ? 0.14 : 0);
        const lightRingAlpha = 0.08 + proximity * 0.28 + (isCurrentGate ? 0.16 : 0);
        pg.ringMat.opacity = THREE.MathUtils.lerp(obsidianRingAlpha, lightRingAlpha, themeLightBlend);
        pg.ringMat.blending = themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      }

      const curW = container.clientWidth || window.innerWidth;
      const curH = container.clientHeight || window.innerHeight;
      const aspect = curW / Math.max(1, curH);
      const aspectPullback =
        aspect < 1.15
          ? THREE.MathUtils.lerp(1.0, 1.54, THREE.MathUtils.clamp((1.15 - aspect) / 0.65, 0, 1))
          : 1.0;

      // Dynamic FOV widening during room-to-room warp travel
      const targetFov = 44 + (scrollVelocitySmoothed * 5.8 + morphBurst * 2.4) * parallaxAmp;
      currentFov = THREE.MathUtils.damp(currentFov, targetFov, 5.0, delta);
      if (Math.abs(camera.fov - currentFov) > 0.03) {
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }

      // Shift OrbitControls target & camera smoothly along -Z corridor
      controls.target.set(0, 0, roomZ);
      camera.position.z += deltaRoomZ;

      if (st.resetSignal !== st.lastResetSignal) {
        st.lastResetSignal = st.resetSignal;
        camera.position.set(0, 0.25, roomZ + 7.6 * aspectPullback);
        controls.update();
      }

      let targetOffsetX = 0;
      if (curW >= 1280) {
        if (st.stageSide === 'right') targetOffsetX = -curW * 0.21;
        else if (st.stageSide === 'left') targetOffsetX = curW * 0.21;
        else targetOffsetX = 0;
      } else if (curW >= 1024) {
        if (st.stageSide === 'right') targetOffsetX = -curW * 0.16;
        else if (st.stageSide === 'left') targetOffsetX = curW * 0.16;
        else targetOffsetX = 0;
      }
      currentViewOffsetX = THREE.MathUtils.damp(currentViewOffsetX, targetOffsetX, 4.2, delta);
      if (Math.abs(currentViewOffsetX) > 0.5) {
        camera.setViewOffset(curW, curH, currentViewOffsetX, 0, curW, curH);
      } else if (camera.view && camera.view.enabled) {
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
      }

      if (!st.userInteracting) {
        const chCam = CHAPTER_CAMERA_OFFSET[st.activeChapter] || [0, 0.25, 9.2];
        // Slight inward plunge while entering cube between Home -> About
        const plungeFactor = Math.sin(Math.min(1, st.homeExitProgress) * Math.PI) * 1.8;
        _camDesiredPos.set(
          chCam[0] * easedExp + pointerSmooth.x * 0.42 * parallaxAmp,
          THREE.MathUtils.lerp(0.25, chCam[1], easedExp) + pointerSmooth.y * 0.28 * parallaxAmp,
          roomZ +
            (THREE.MathUtils.lerp(7.6, chCam[2], easedExp) - plungeFactor) * aspectPullback
        );
        camera.position.lerp(_camDesiredPos, 1 - Math.exp(-3.4 * delta));
      }

      controls.autoRotate = st.autoOrbit && !st.userInteracting && easedExp > 0.2;
      controls.autoRotateSpeed = 0.2;
      controls.update();

      // Anchor assemblyGroup in current 3D room with smooth mid-layer parallax & intro scale
      assemblyGroup.position.set(
        pointerSmooth.x * 0.16 * parallaxAmp,
        pointerSmooth.y * 0.12 * parallaxAmp,
        roomZ
      );

      // Update world-space cursor for magnetic shader ripple + diffused cursor light
      _smokePlane.constant = -(roomZ + 1.45);
      _smokeRay.origin.copy(camera.position);
      _vec3D.set(pointerSmooth.x, pointerSmooth.y, 0.5).unproject(camera);
      _smokeRay.direction.copy(_vec3D).sub(camera.position).normalize();
      if (_smokeRay.intersectPlane(_smokePlane, _mouseWorldTarget)) {
        _mouseWorldSmooth.lerp(_mouseWorldTarget, 1 - Math.exp(-9.0 * delta));
      }
      cursorPointLight.position.set(
        _mouseWorldSmooth.x,
        _mouseWorldSmooth.y,
        roomZ + 2.2
      );
      cursorPointLight.color.copy(_activeChapterColor);
      cursorPointLight.intensity =
        (0.45 + pointerVelocityMag * 1.9) * THREE.MathUtils.lerp(1.0, 0.35, themeLightBlend);

      assemblyGroup.updateMatrixWorld();
      _invAssemblyMatrix.copy(assemblyGroup.matrixWorld).invert();
      _mouseLocal.copy(_mouseWorldSmooth).applyMatrix4(_invAssemblyMatrix);

      // 4. Intelligent Mouse Tracking (Central Cube softly leans/looks toward pointer presence)
      if (easedExp < 0.08 && !st.cubeManuallyExploded) {
        homeSpinAngle += delta * 0.34;
        _swayEuler.set(
          Math.sin(elapsed * 0.45) * 0.14 + 0.32 - pointerSmooth.y * 0.24 * parallaxAmp,
          homeSpinAngle + pointerSmooth.x * 0.32 * parallaxAmp,
          0.05 - pointerSmooth.x * 0.06 * parallaxAmp
        );
        _targetQuat.setFromEuler(_swayEuler);
        assemblyGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-5.0 * delta));
      } else {
        const activePiece =
          piecesRuntime.find((p) => p.node.id === st.activeNodeId) || piecesRuntime[0];
        _vec3A.copy(activePiece.radialDir);

        if (_vec3A.dot(_frontDir) < -0.995) {
          _vec3A.y += 0.02;
          _vec3A.normalize();
        }
        _targetQuat.setFromUnitVectors(_vec3A, _frontDir);

        // Ambient breathing + intelligent mouse gaze inclination
        _swayEuler.set(
          Math.sin(elapsed * 0.55) * 0.045 - pointerSmooth.y * 0.22 * parallaxAmp,
          Math.cos(elapsed * 0.42) * 0.055 + pointerSmooth.x * 0.28 * parallaxAmp,
          Math.sin(elapsed * 0.33) * 0.02
        );
        _swayQuat.setFromEuler(_swayEuler);
        _targetQuat.multiply(_swayQuat);

        assemblyGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-3.8 * delta));
      }

      const targetLight = st.theme === 'light' ? 1.0 : 0.0;
      themeLightBlend = THREE.MathUtils.damp(themeLightBlend, targetLight, 6.0, delta);

      // Smooth dual-theme environment transition
      (scene.background as THREE.Color).lerpColors(_obsidianBg, _lightBg, themeLightBlend);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
        scene.fog.density = THREE.MathUtils.lerp(0.024, 0.012, themeLightBlend);
      }
      renderer.toneMappingExposure = THREE.MathUtils.lerp(1.28, 1.06, themeLightBlend);
      hemiLight.color.lerpColors(_hemiObsidianSky, _hemiLightSky, themeLightBlend);
      hemiLight.groundColor.lerpColors(_hemiObsidianGround, _hemiLightGround, themeLightBlend);
      hemiLight.intensity = THREE.MathUtils.lerp(0.72, 1.48, themeLightBlend);
      keyLight.intensity = THREE.MathUtils.lerp(2.0, 2.3, themeLightBlend);
      rimLight.intensity = THREE.MathUtils.lerp(1.55, 1.15, themeLightBlend);
      if (bloomPass) {
        bloomPass.strength = THREE.MathUtils.lerp(0.14, 0.018, themeLightBlend);
      }

      // Active chapter color interpolation
      const chPalette = CHAPTER_PALETTES[st.activeChapter];
      _activeChapterTargetColor.set(chPalette.obsidian);
      _activeChapterColor.lerp(_activeChapterTargetColor, 1 - Math.exp(-4.0 * delta));
      _activeChapterLightColor.set(chPalette.lightInk);

      // Update GPU Morphing Particle Shader Uniforms
      _morphColorA.copy(_activeChapterColor);
      _morphColorB.copy(_activeChapterColor).lerp(BREATH_ACCENT_TEAL, 0.35);
      morphShaderMat.blending =
        themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      morphShaderMat.uniforms.uMorph.value = morphEase;
      morphShaderMat.uniforms.uBurst.value = morphBurst;
      morphShaderMat.uniforms.uIntro.value = introProgress;
      morphShaderMat.uniforms.uTime.value = elapsed;
      morphShaderMat.uniforms.uExplosion.value = easedExp;
      morphShaderMat.uniforms.uThemeLight.value = themeLightBlend;
      morphShaderMat.uniforms.uColorA.value.copy(_morphColorA);
      morphShaderMat.uniforms.uColorB.value.copy(_morphColorB);
      morphShaderMat.uniforms.uMouseLocal.value.copy(_mouseLocal);

      // Central Sphere & Secondary Orbital Rings
      const targetContactProx = THREE.MathUtils.clamp(
        Math.max(st.scrollProgress, st.activeChapter === 'contact' ? 1.0 : 0),
        0,
        1
      );
      contactProximitySmoothed = THREE.MathUtils.damp(
        contactProximitySmoothed,
        targetContactProx,
        3.2,
        delta
      );

      const breathFreq = THREE.MathUtils.lerp(
        1.05,
        4.45,
        Math.pow(contactProximitySmoothed, 1.25)
      );
      breathPhase += delta * breathFreq;
      breathHarmonicPhase += delta * (breathFreq * 1.65);
      breathColorPhase += delta * (0.28 + contactProximitySmoothed * 0.45);

      const rawBreath = 0.5 + 0.5 * Math.sin(breathPhase);
      const breathEase = rawBreath * rawBreath * (3 - 2 * rawBreath);
      const harmonicWave = 0.5 + 0.5 * Math.sin(breathHarmonicPhase);
      const pulseMix = breathEase * 0.76 + harmonicWave * 0.24;

      _breathCoreColor
        .copy(BREATH_ACCENT_TEAL)
        .lerp(_activeChapterColor, 0.58)
        .lerp(BREATH_ACCENT_SKY, 0.18 * (0.5 + 0.5 * Math.sin(breathColorPhase)))
        .lerp(BREATH_ACCENT_EMERALD, 0.14 * (0.5 + 0.5 * Math.cos(breathColorPhase * 0.85)));

      _breathMidColor
        .copy(_activeChapterColor)
        .lerp(
          BREATH_ACCENT_VIOLET,
          0.18 + 0.32 * (0.5 + 0.5 * Math.sin(breathColorPhase + 1.1))
        )
        .lerp(_breathCoreColor, 0.35 * breathEase);

      _breathAuraColor
        .copy(BREATH_ACCENT_VIOLET)
        .lerp(_activeChapterColor, 0.42)
        .lerp(BREATH_ACCENT_ROSE, (0.16 + 0.28 * contactProximitySmoothed) * breathEase);

      _breathOrbitColor
        .copy(_breathCoreColor)
        .lerp(_activeChapterColor, 0.45);

      if (themeLightBlend > 0.02) {
        _breathCoreColor.lerp(_activeChapterLightColor, themeLightBlend * 0.85);
        _breathMidColor.lerp(_activeChapterLightColor, themeLightBlend * 0.82);
        _breathOrbitColor.lerp(_activeChapterLightColor, themeLightBlend * 0.9);
      }

      coreInnerMat.color.copy(_darkCoreCenter).lerp(_lightCoreCenter, themeLightBlend);
      coreInnerMat.emissive.copy(_breathCoreColor);
      coreMidMat.color.copy(_breathMidColor);
      coreAuraMat.color.copy(_breathAuraColor);
      coreOrbitMat.color.copy(_breathOrbitColor);
      coreOrbitOuterMat.color.copy(_breathMidColor);
      corePointLight.color.copy(_breathCoreColor);
      mysticVioletLight.color.copy(_breathAuraColor);
      fgMat.color.copy(_activeChapterColor).lerp(_activeChapterLightColor, themeLightBlend);

      const scaleAmp = prefersReducedMotion ? 0.15 : 1.0;
      const sphereVisibility = THREE.MathUtils.lerp(0.24, 1.0, easedExp) * introProgress;

      coreInnerMesh.scale.setScalar(
        sphereVisibility *
          (0.91 + (breathEase * 0.16 + harmonicWave * 0.05) * scaleAmp + activeFlash * 0.12)
      );
      coreInnerMat.emissiveIntensity =
        (1.25 +
          breathEase * 1.65 +
          harmonicWave * 0.35 +
          contactProximitySmoothed * 0.45 +
          activeFlash * 1.4) *
        sphereVisibility *
        THREE.MathUtils.lerp(1.0, 0.42, themeLightBlend);

      coreMidMesh.scale.setScalar(
        sphereVisibility * (0.9 + (breathEase * 0.24 + harmonicWave * 0.06) * scaleAmp)
      );
      coreMidMat.blending =
        themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      coreMidMat.opacity =
        sphereVisibility * (0.15 + breathEase * 0.2) * THREE.MathUtils.lerp(1.0, 0.35, themeLightBlend);

      coreAuraMesh.scale.setScalar(
        sphereVisibility * (0.88 + breathEase * 0.32 * scaleAmp)
      );
      coreAuraMat.blending =
        themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      coreAuraMat.opacity =
        sphereVisibility * (0.055 + breathEase * 0.085) * THREE.MathUtils.lerp(1.0, 0.22, themeLightBlend);

      // Secondary orbital rings follow cursor presence gently
      const ringSpinScale = 1.0 + contactProximitySmoothed * 0.75;
      coreOrbitRing.rotation.x += delta * 0.85 * ringSpinScale;
      coreOrbitRing.rotation.y += delta * 0.62 * ringSpinScale;
      coreOrbitRing.position.set(pointerSmooth.x * 0.06, pointerSmooth.y * 0.06, 0);
      coreOrbitMat.blending =
        themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      coreOrbitMat.opacity =
        easedExp * (0.24 + pulseMix * 0.28) * THREE.MathUtils.lerp(1.0, 1.2, themeLightBlend);

      coreOrbitRingOuter.rotation.x -= delta * 0.42 * ringSpinScale;
      coreOrbitRingOuter.rotation.z += delta * 0.56 * ringSpinScale;
      coreOrbitRingOuter.position.set(-pointerSmooth.x * 0.08, -pointerSmooth.y * 0.08, 0);
      coreOrbitOuterMat.blending =
        themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      coreOrbitOuterMat.opacity =
        easedExp * (0.14 + pulseMix * 0.18) * THREE.MathUtils.lerp(1.0, 1.15, themeLightBlend);

      corePointLight.position.set(0, 0, roomZ);
      mysticVioletLight.position.set(0.15, -0.1, roomZ + 0.15);
      corePointLight.intensity =
        (THREE.MathUtils.lerp(0.95, 2.0, easedExp) +
          breathEase * 1.9 +
          contactProximitySmoothed * 0.45 +
          activeFlash * 1.3) *
        THREE.MathUtils.lerp(1.0, 0.4, themeLightBlend);
      mysticVioletLight.intensity =
        (THREE.MathUtils.lerp(0.55, 1.4, easedExp) + (1 - breathEase) * 1.4) *
        THREE.MathUtils.lerp(1.0, 0.35, themeLightBlend);

      // Volumetric Light Beams attenuated in Light theme
      lightBeamsGroup.visible = themeLightBlend < 0.88;
      if (lightBeamsGroup.visible) {
        const beamThemeAtten = (1 - themeLightBlend) * introProgress;
        for (let b = 0; b < beamsRuntime.length; b++) {
          const bm = beamsRuntime[b];
          const beamWave = 0.5 + 0.5 * Math.sin(elapsed * 1.9 + bm.phase);
          const beamLength = THREE.MathUtils.lerp(0.28, 0.72, easedExp) * (0.85 + beamWave * 0.25);
          const beamWidth = THREE.MathUtils.lerp(0.24, 0.68, easedExp) * (0.82 + beamWave * 0.2);
          bm.group.scale.set(beamWidth, beamLength, beamWidth);
          bm.mat.opacity =
            THREE.MathUtils.lerp(0.06, 0.16, easedExp) *
            (0.55 + beamWave * 0.35 + activeFlash * 0.2) *
            beamThemeAtten;
        }
      }

      // Inward-Flowing Particle Field surrounding central core
      const activeMotes = Math.round(
        THREE.MathUtils.lerp(0, 40 + st.scrollProgress * (MAX_MOTE_COUNT - 40), easedExp)
      );
      moteGeo.setDrawRange(0, activeMotes);
      motePoints.visible = activeMotes > 0;
      if (motePoints.visible) {
        const mPos = moteGeo.attributes.position as THREE.BufferAttribute;
        const mCol = moteGeo.attributes.color as THREE.BufferAttribute;
        const speedScale = 1.0 + st.scrollProgress * 0.9 + morphBurst * 1.2;
        moteMat.blending =
          themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;

        for (let i = 0; i < activeMotes; i++) {
          const md = motesData[i];
          const proximityBoost = 1.0 + Math.max(0, 1.5 - md.radius * 0.35);
          md.radius -= md.speed * delta * speedScale * proximityBoost;
          md.angle += md.swirlSpeed * delta;

          if (md.radius <= 0.35) {
            md.radius = md.maxRadius;
          }

          const cosA = Math.cos(md.angle * 0.08);
          const sinA = Math.sin(md.angle * 0.08);
          const px = (md.dir.x * cosA - md.dir.z * sinA) * md.radius;
          const py = md.dir.y * md.radius;
          const pz = (md.dir.x * sinA + md.dir.z * cosA) * md.radius;

          mPos.setXYZ(i, px, py, pz);

          const edgeFade =
            THREE.MathUtils.smoothstep(md.radius, 0.35, 1.1) *
            (1 - THREE.MathUtils.smoothstep(md.radius, md.maxRadius - 0.8, md.maxRadius));
          const darkMoteShade = THREE.MathUtils.lerp(1.0, 0.58, themeLightBlend);
          mCol.setXYZ(
            i,
            md.color.r * (0.4 + edgeFade * 0.8) * darkMoteShade,
            md.color.g * (0.4 + edgeFade * 0.8) * darkMoteShade,
            md.color.b * (0.4 + edgeFade * 0.8) * darkMoteShade
          );
        }
        mPos.needsUpdate = true;
        mCol.needsUpdate = true;
        moteMat.opacity = (0.55 + st.scrollProgress * 0.35) * THREE.MathUtils.lerp(1.0, 0.78, themeLightBlend);
      }

      // Tunnel dust & foreground depth motes theme blending
      tunnelDustMat.blending = themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      tunnelDustMat.opacity = THREE.MathUtils.lerp(0.52, 0.42, themeLightBlend);
      farStarMat.color.lerpColors(_farStarDarkCol, _farStarLightCol, themeLightBlend);
      farStarMat.blending = themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      farStarMat.opacity = THREE.MathUtils.lerp(0.38, 0.28, themeLightBlend);
      fgMat.blending = themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      fgMat.opacity = THREE.MathUtils.lerp(0.35, 0.32, themeLightBlend);

      // 5. Update 26 Mystical Cubetti (with intro crystallization, morph dissolve shimmer & local mouse lean)
      const posAttr = tetherGeo.attributes.position as THREE.BufferAttribute;
      const colAttr = tetherGeo.attributes.color as THREE.BufferAttribute;
      tetherMat.opacity =
        THREE.MathUtils.smoothstep(easedExp, 0.06, 0.42) *
        THREE.MathUtils.lerp(0.85, 0.72, themeLightBlend) *
        (1 - morphBurst * 0.45);
      tetherLines.visible = easedExp > 0.05;

      const scrollFocusBoost = THREE.MathUtils.clamp(
        easedExp * 0.65 + st.scrollProgress * 0.35,
        0,
        1
      );

      let activeLightTargetIntensity = 0;

      for (let i = 0; i < piecesRuntime.length; i++) {
        const pr = piecesRuntime[i];
        const isActive = pr.node.id === st.activeNodeId && easedExp > 0.12;
        const isHovered = pr.node.id === currentHoveredId;

        pr.surgeAmount = THREE.MathUtils.damp(
          pr.surgeAmount,
          isActive ? 1.0 : 0.0,
          5.0,
          delta
        );
        pr.hoverAmount = THREE.MathUtils.damp(
          pr.hoverAmount,
          isHovered ? 1.0 : 0.0,
          isHovered ? 11.0 : 6.0,
          delta
        );

        _vec3B.lerpVectors(pr.assembledPos, pr.explodedPos, easedExp);

        if (introProgress < 0.999) {
          _vec3B.lerpVectors(pr.introStartPos, _vec3B, introProgress);
        }

        if (easedExp > 0.05) {
          const surgeOffset =
            pr.surgeAmount * 1.48 + pr.hoverAmount * (isActive ? 0.14 : 0.28);
          const floatOffset = Math.sin(elapsed * 1.2 + pr.phase) * 0.08 * easedExp;
          _vec3B.addScaledVector(pr.radialDir, surgeOffset + floatOffset);
        } else if (pr.hoverAmount > 0.005) {
          _vec3B.addScaledVector(pr.radialDir, pr.hoverAmount * 0.12);
        }

        // Brief particle-dissolve outward flutter at morph transition peak
        if (morphBurst > 0.01) {
          _vec3B.addScaledVector(pr.radialDir, morphBurst * 0.35);
        }

        pr.group.position.copy(_vec3B);
        pr.worldPos.copy(_vec3B).applyMatrix4(assemblyGroup.matrixWorld);

        // Local mouse proximity awareness on each secondary cubetto
        const distToMouse = _vec3C.copy(_vec3B).distanceTo(_mouseLocal);
        const mouseProximity = Math.exp(-distToMouse * 0.62);

        if (isActive) {
          activePieceLight.position.copy(_vec3B).addScaledVector(pr.radialDir, 0.72);
          activePieceLight.color.copy(pr.baseColor);
          activeLightTargetIntensity =
            (2.4 + breathEase * 0.8 + activeFlash * 1.4) *
            easedExp *
            THREE.MathUtils.lerp(1.0, 0.45, themeLightBlend);
        }

        const baseScale = (isActive ? 1.38 + activeFlash * 0.14 : 1.0) * (0.28 + 0.72 * introProgress);
        const morphScaleDip = 1.0 - morphBurst * 0.16;
        const targetScale =
          (baseScale + pr.hoverAmount * (isActive ? 0.08 : 0.16) + mouseProximity * 0.06) *
          morphScaleDip;
        const nextScale = THREE.MathUtils.damp(pr.group.scale.x, targetScale, 8.5, delta);
        pr.group.scale.setScalar(nextScale);

        if (easedExp > 0.05) {
          _gazeEuler.set(
            Math.sin(elapsed * 0.5 + pr.phase) * 0.1 * easedExp -
              pointerSmooth.y * mouseProximity * 0.28 * parallaxAmp,
            Math.cos(elapsed * 0.45 + pr.phase) * 0.1 * easedExp +
              pointerSmooth.x * mouseProximity * 0.28 * parallaxAmp,
            0
          );
          _gazeQuat.setFromEuler(_gazeEuler);
          pr.group.quaternion.slerp(_gazeQuat, 1 - Math.exp(-7.0 * delta));
        } else {
          _gazeEuler.set(
            -pointerSmooth.y * mouseProximity * 0.16 * parallaxAmp,
            pointerSmooth.x * mouseProximity * 0.16 * parallaxAmp,
            0
          );
          _gazeQuat.setFromEuler(_gazeEuler);
          pr.group.quaternion.slerp(_gazeQuat, 1 - Math.exp(-7.0 * delta));
        }

        const activeBlend = THREE.MathUtils.clamp(pr.surgeAmount, 0, 1);
        const focusWeight = Math.max(activeBlend, pr.hoverAmount * 0.82, mouseProximity * 0.24);

        pr.bodyMat.color
          .copy(_cubettoDarkBody)
          .lerp(
            activeBlend > 0.15 ? _cubettoLightActiveBody : _cubettoLightBody,
            themeLightBlend
          );
        pr.bodyMat.emissive.copy(pr.baseColor);

        const baseOpacityObsidian = THREE.MathUtils.lerp(1.0, 0.4, easedExp);
        const baseOpacityLight = THREE.MathUtils.lerp(0.96, 0.72, easedExp);
        const baseOpacity =
          THREE.MathUtils.lerp(baseOpacityObsidian, baseOpacityLight, themeLightBlend) *
          (1.0 - morphBurst * 0.36) *
          introProgress;

        const baseRoughness = THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(0.2, 0.78, easedExp),
          0.26,
          themeLightBlend * 0.65
        );
        const baseClearcoat = THREE.MathUtils.lerp(0.85, 0.08, easedExp);
        const baseEnv = THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(1.0, 0.22, easedExp),
          1.15,
          themeLightBlend
        );
        const baseIridescence = isSoftwareGl
          ? 0
          : THREE.MathUtils.lerp(0.88, 0.12, easedExp) *
            THREE.MathUtils.lerp(1.0, 0.72, themeLightBlend);
        const baseEmissive =
          THREE.MathUtils.lerp(0.11, 0.004, easedExp) *
          THREE.MathUtils.lerp(1.0, 0.34, themeLightBlend);
        const baseEdgeOpacity = THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(0.42, 0.09, easedExp),
          THREE.MathUtils.lerp(0.76, 0.46, easedExp),
          themeLightBlend
        );

        const activeEmissive =
          (1.25 +
            scrollFocusBoost * 0.75 +
            breathEase * 0.22 +
            activeFlash * 0.48 +
            pr.hoverAmount * 0.2) *
          THREE.MathUtils.lerp(1.0, 0.68, themeLightBlend);

        pr.bodyMat.opacity = THREE.MathUtils.lerp(baseOpacity, 1.0 - morphBurst * 0.24, focusWeight);
        pr.bodyMat.roughness = THREE.MathUtils.lerp(baseRoughness, 0.09, focusWeight);
        pr.bodyMat.clearcoat = THREE.MathUtils.lerp(baseClearcoat, 1.0, focusWeight);
        pr.bodyMat.envMapIntensity = THREE.MathUtils.lerp(baseEnv, 1.45, focusWeight);
        if (!isSoftwareGl) {
          pr.bodyMat.iridescence = THREE.MathUtils.lerp(baseIridescence, 1.0, focusWeight);
        }
        pr.bodyMat.emissiveIntensity = THREE.MathUtils.lerp(
          baseEmissive,
          activeBlend > 0.15
            ? activeEmissive
            : 0.72 * THREE.MathUtils.lerp(1.0, 0.58, themeLightBlend),
          focusWeight
        );

        _lightEdgeTint.copy(pr.baseColor).multiplyScalar(0.68);
        _pieceEdgeTarget
          .copy(pr.baseColor)
          .lerp(_lightEdgeTint, themeLightBlend * (1 - focusWeight * 0.65));
        pr.edgeMat.color
          .copy(_pieceEdgeTarget)
          .lerp(_highlightEdgeWhite, activeBlend * 0.35 * (1 - themeLightBlend));
        pr.edgeMat.opacity =
          THREE.MathUtils.lerp(baseEdgeOpacity, 1.0, focusWeight) * introProgress;

        // Tether from pulsing center sphere -> cubetto
        posAttr.setXYZ(i * 2, 0, 0, 0);
        posAttr.setXYZ(i * 2 + 1, _vec3B.x, _vec3B.y, _vec3B.z);

        const tetherGain = THREE.MathUtils.lerp(
          Math.max(0.08, pr.hoverAmount * 0.75 + mouseProximity * 0.25),
          1.15,
          activeBlend
        );
        const tetherShade = THREE.MathUtils.lerp(1.0, 0.66, themeLightBlend);
        colAttr.setXYZ(
          i * 2,
          THREE.MathUtils.lerp(0.37, 0.95, activeBlend) * tetherGain * tetherShade,
          THREE.MathUtils.lerp(0.92, 1.0, activeBlend) * tetherGain * tetherShade,
          THREE.MathUtils.lerp(0.83, 0.98, activeBlend) * tetherGain * tetherShade
        );
        colAttr.setXYZ(
          i * 2 + 1,
          pr.baseColor.r * tetherGain * tetherShade,
          pr.baseColor.g * tetherGain * tetherShade,
          pr.baseColor.b * tetherGain * tetherShade
        );
      }

      activePieceLight.intensity = THREE.MathUtils.damp(
        activePieceLight.intensity,
        activeLightTargetIntensity,
        6.5,
        delta
      );

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      // 6. Simulate Liquid Smoke Trail & Energetic Sparks interacting with surrounding 3D cubetti
      const smPosAttr = smokeGeo.attributes.position as THREE.BufferAttribute;
      const smColAttr = smokeGeo.attributes.color as THREE.BufferAttribute;
      smokeMat.blending = themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;
      smokeMat.opacity = THREE.MathUtils.lerp(0.24, 0.26, themeLightBlend);

      let anySmokeActive = false;
      for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
        const sp = smokePool[i];
        if (!sp.active) {
          smPosAttr.setXYZ(i, 9999, 9999, 9999);
          smColAttr.setXYZ(i, 0, 0, 0);
          continue;
        }
        sp.age += delta;
        if (sp.age >= sp.maxAge) {
          sp.active = false;
          smPosAttr.setXYZ(i, 9999, 9999, 9999);
          smColAttr.setXYZ(i, 0, 0, 0);
          continue;
        }
        anySmokeActive = true;

        // Fluid curl turbulence
        sp.vel.x += Math.sin(elapsed * 2.4 + sp.seed + sp.pos.y * 1.3) * 0.42 * delta;
        sp.vel.y += Math.cos(elapsed * 2.1 + sp.seed + sp.pos.x * 1.2) * 0.35 * delta;

        // Deflect smoke particles softly around central core & nearest cubetti
        const coreDist = _vec3C.copy(sp.pos).sub(assemblyGroup.position).length();
        if (coreDist < 1.25 && coreDist > 0.05) {
          _vec3C.normalize();
          sp.vel.addScaledVector(_vec3C, (1.25 - coreDist) * 2.6 * delta);
        }
        for (let c = 0; c < piecesRuntime.length; c += 2) {
          const pw = piecesRuntime[c].worldPos;
          const d = _vec3C.copy(sp.pos).sub(pw).length();
          if (d < 0.72 && d > 0.04) {
            _vec3C.normalize();
            sp.vel.addScaledVector(_vec3C, (0.72 - d) * 3.8 * delta);
          }
        }

        sp.vel.multiplyScalar(Math.exp(-1.5 * delta));
        sp.pos.addScaledVector(sp.vel, delta);
        smPosAttr.setXYZ(i, sp.pos.x, sp.pos.y, sp.pos.z);

        const life = sp.age / sp.maxAge;
        const fade = Math.sin(Math.min(1, life * 4.5) * (Math.PI * 0.5)) * Math.pow(1 - life, 1.35);
        const tintScale = fade * THREE.MathUtils.lerp(1.0, 0.68, themeLightBlend);
        smColAttr.setXYZ(
          i,
          sp.color.r * tintScale,
          sp.color.g * tintScale,
          sp.color.b * tintScale
        );
      }
      smokePoints.visible = anySmokeActive;
      if (anySmokeActive) {
        smPosAttr.needsUpdate = true;
        smColAttr.needsUpdate = true;
      }

      const spPosAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
      const spColAttr = sparkGeo.attributes.color as THREE.BufferAttribute;
      sparkMat.blending = themeLightBlend > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending;

      let anySparkActive = false;
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        const sp = sparkPool[i];
        if (!sp.active) {
          spPosAttr.setXYZ(i, 9999, 9999, 9999);
          spColAttr.setXYZ(i, 0, 0, 0);
          continue;
        }
        sp.age += delta;
        if (sp.age >= sp.maxAge) {
          sp.active = false;
          spPosAttr.setXYZ(i, 9999, 9999, 9999);
          spColAttr.setXYZ(i, 0, 0, 0);
          continue;
        }
        anySparkActive = true;

        // Swirl around cube gravitational field when passing nearby
        _vec3C.copy(assemblyGroup.position).sub(sp.pos);
        const dCore = _vec3C.length();
        if (dCore < 3.4 && dCore > 0.25) {
          sp.vel.addScaledVector(_vec3C.normalize(), 1.8 * delta);
        }
        sp.vel.multiplyScalar(Math.exp(-2.0 * delta));
        sp.pos.addScaledVector(sp.vel, delta);
        spPosAttr.setXYZ(i, sp.pos.x, sp.pos.y, sp.pos.z);

        const life = sp.age / sp.maxAge;
        const fade = (1 - life) * (1 - life);
        const shade = fade * THREE.MathUtils.lerp(1.0, 0.65, themeLightBlend);
        spColAttr.setXYZ(i, sp.color.r * shade, sp.color.g * shade, sp.color.b * shade);
      }
      sparkPoints.visible = anySparkActive;
      if (anySparkActive) {
        spPosAttr.needsUpdate = true;
        spColAttr.needsUpdate = true;
      }

      // Decay screen trail wake for shader fluid distortion
      for (let t = 0; t < TRAIL_POINT_COUNT; t++) {
        screenTrailHistory[t].strength = THREE.MathUtils.damp(
          screenTrailHistory[t].strength,
          0,
          3.1,
          delta
        );
      }

      if (composer && ssaoPass && lightBleedPass) {
        ssaoPass.ssaoMaterial.uniforms['cameraProjectionMatrix'].value.copy(
          camera.projectionMatrix
        );
        ssaoPass.ssaoMaterial.uniforms['cameraInverseProjectionMatrix'].value.copy(
          camera.projectionMatrixInverse
        );
        ssaoPass.kernelRadius = THREE.MathUtils.lerp(10, 22, easedExp);
        ssaoPass.minDistance = THREE.MathUtils.lerp(0.0035, 0.006, easedExp);
        ssaoPass.maxDistance = THREE.MathUtils.lerp(0.09, 0.22, easedExp);

        _coreProjected.set(0, 0, roomZ).project(camera);
        lightBleedPass.uniforms.uCoreUv.value.set(
          _coreProjected.x * 0.5 + 0.5,
          _coreProjected.y * 0.5 + 0.5
        );
        lightBleedPass.uniforms.uExplosion.value = easedExp;
        lightBleedPass.uniforms.uPulse.value = pulseMix;
        lightBleedPass.uniforms.uThemeLight.value = themeLightBlend;
        lightBleedPass.uniforms.uTime.value = elapsed;
        lightBleedPass.uniforms.uChapterColor.value.copy(_activeChapterColor);

        const uTrailArr = lightBleedPass.uniforms.uTrail.value as THREE.Vector3[];
        for (let t = 0; t < TRAIL_POINT_COUNT; t++) {
          const item = screenTrailHistory[t];
          uTrailArr[t].set(item.u, item.v, item.strength);
        }

        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(pr);
      morphShaderMat.uniforms.uPixelRatio.value = pr;
      if (composer) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(w, h);
      }
      if (lightBleedPass) {
        lightBleedPass.uniforms.uTexelSize.value.set(1 / w, 1 / h);
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.body.style.cursor = '';
      document.documentElement.style.removeProperty('--parallax-x');
      document.documentElement.style.removeProperty('--parallax-y');
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();

      ssaoPass?.dispose();
      bloomPass?.dispose();
      lightBleedPass?.dispose();
      outputPass?.dispose();
      composer?.dispose();

      portalBaseGeo.dispose();
      portalCornerGeo.dispose();
      portalGates.forEach((pg) => pg.ringMat.dispose());
      tunnelDustGeo.dispose();
      tunnelDustMat.dispose();
      farStarGeo.dispose();
      farStarMat.dispose();
      fgGeo.dispose();
      fgMat.dispose();
      morphGeo.dispose();
      morphShaderMat.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      smokeWispSprite.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();

      coreInnerGeo.dispose();
      coreInnerMat.dispose();
      coreMidGeo.dispose();
      coreMidMat.dispose();
      coreAuraGeo.dispose();
      coreAuraMat.dispose();
      coreOrbitGeo.dispose();
      coreOrbitMat.dispose();
      coreOrbitOuterGeo.dispose();
      coreOrbitOuterMat.dispose();
      beamPlaneGeo.dispose();
      beamTexture.dispose();
      beamsRuntime.forEach((b) => b.mat.dispose());
      moteGeo.dispose();
      moteMat.dispose();
      moteSprite.dispose();
      cubettoGeo.dispose();
      cubettoEdgesGeo.dispose();
      microTex.dispose();
      piecesRuntime.forEach((pr) => {
        pr.bodyMat.dispose();
        pr.edgeMat.dispose();
      });
      tetherGeo.dispose();
      tetherMat.dispose();
      envTex.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#f4f7fb] transition-colors duration-300 dark:bg-[#04070a]">
      {webglUnavailable ? (
        <div
          className="flex h-full w-full items-center justify-center bg-radial from-teal-100/60 via-[#f4f7fb] to-[#e9eff6] dark:from-teal-950/30 dark:via-[#04070a] dark:to-[#04070a]"
          aria-hidden="true"
        >
          <div className="h-24 w-24 rounded-full bg-teal-700/12 ring-1 ring-teal-700/25 dark:bg-teal-300/20 dark:ring-teal-300/40" />
        </div>
      ) : (
        <div ref={mountRef} className="h-full w-full" />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-radial from-transparent via-[#f4f7fb]/8 to-sky-900/10 dark:from-transparent dark:via-[#04070a]/12 dark:to-[#04070a]/72"
      />

      {hoveredPiece && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-20 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg border border-slate-900/12 bg-white/95 px-3.5 py-2 text-center shadow-2xl dark:border-teal-400/35 dark:bg-[#060c10]/95 sm:bottom-7 sm:px-4">
          <div className="flex items-center justify-center gap-2 truncate text-xs font-semibold text-slate-950 dark:text-teal-200">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: hoveredPiece.tonalColor }}
            />
            <span className="truncate">{hoveredPiece.title}</span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">
            {hoveredPiece.meta || hoveredPiece.category} · Click to inspect
          </div>
        </div>
      )}
    </div>
  );
}
