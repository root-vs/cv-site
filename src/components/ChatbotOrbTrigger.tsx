import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface OrbScrollPulse {
  key: number;
  direction: 1 | -1;
}

interface ChatbotOrbTriggerProps {
  isOpen: boolean;
  isThinking: boolean;
  scrollPulse?: OrbScrollPulse;
  rollKey?: number;
  onClick: () => void;
}

// Pre-allocated colors to guarantee zero GC allocations inside the render loop
const _colorIdleCore = new THREE.Color('#0f766e');
const _colorHoverCore = new THREE.Color('#0284c7');
const _colorThinkCore = new THREE.Color('#06b6d4');
const _colorTargetCore = new THREE.Color();

const _colorIdleEmissive = new THREE.Color('#14b8a6');
const _colorHoverEmissive = new THREE.Color('#38bdf8');
const _colorThinkEmissive = new THREE.Color('#5eead4');
const _colorTargetEmissive = new THREE.Color();

const _colorIdleWire = new THREE.Color('#2dd4bf');
const _colorHoverWire = new THREE.Color('#7dd3fc');
const _colorThinkWire = new THREE.Color('#a7f3d0');
const _colorTargetWire = new THREE.Color();

function createOrbGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(153, 246, 228, 0.92)');
    grad.addColorStop(0.62, 'rgba(45, 212, 191, 0.36)');
    grad.addColorStop(1, 'rgba(20, 184, 166, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function ChatbotOrbTrigger({
  isOpen,
  isThinking,
  scrollPulse,
  rollKey = 0,
  onClick,
}: ChatbotOrbTriggerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const stateRef = useRef({
    isOpen,
    isThinking,
    isHovered: false,
    pointerX: 0,
    pointerY: 0,
    reducedMotion: false,
    scrollPulseKey: scrollPulse?.key ?? 0,
    scrollDirection: (scrollPulse?.direction ?? 1) as 1 | -1,
    rollKey,
  });

  stateRef.current.isOpen = isOpen;
  stateRef.current.isThinking = isThinking;
  stateRef.current.rollKey = rollKey;
  if (scrollPulse) {
    stateRef.current.scrollPulseKey = scrollPulse.key;
    stateRef.current.scrollDirection = scrollPulse.direction;
  }

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    stateRef.current.reducedMotion = mql.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      stateRef.current.reducedMotion = e.matches;
    };
    mql.addEventListener('change', onMotionChange);

    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      mql.removeEventListener('change', onMotionChange);
      return;
    }

    const size = 96;
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 20);
    camera.position.set(0, 0, 4.35);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // 3-Point Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.9);
    keyLight.position.set(2.4, 3.0, 3.2);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x2dd4bf, 2.4, 12);
    rimLight.position.set(-2.2, -1.6, 2.0);
    scene.add(rimLight);

    // Composite 3D Tech Core Assembly
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Inner Faceted Neural Core
    const coreGeom = new THREE.IcosahedronGeometry(0.56, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: _colorIdleCore.clone(),
      emissive: _colorIdleEmissive.clone(),
      emissiveIntensity: 0.42,
      metalness: 0.65,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      iridescence: 0.72,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeom, coreMat);
    rootGroup.add(coreMesh);

    // 2. Outer Geodesic Wireframe Lattice
    const latticeSource = new THREE.IcosahedronGeometry(0.84, 1);
    const latticeEdges = new THREE.EdgesGeometry(latticeSource);
    latticeSource.dispose();
    const latticeMat = new THREE.LineBasicMaterial({
      color: _colorIdleWire.clone(),
      transparent: true,
      opacity: 0.72,
    });
    const latticeMesh = new THREE.LineSegments(latticeEdges, latticeMat);
    rootGroup.add(latticeMesh);

    // 3. Primary Gyroscopic Ring
    const ring1Geom = new THREE.TorusGeometry(1.03, 0.022, 14, 72);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5eead4'),
      emissive: new THREE.Color('#14b8a6'),
      emissiveIntensity: 0.55,
      metalness: 0.88,
      roughness: 0.16,
    });
    const ring1Mesh = new THREE.Mesh(ring1Geom, ring1Mat);
    ring1Mesh.rotation.set(Math.PI * 0.34, Math.PI * 0.12, 0);
    rootGroup.add(ring1Mesh);

    // 4. Secondary Counter-Tilted Gyroscopic Ring
    const ring2Geom = new THREE.TorusGeometry(1.18, 0.015, 12, 72);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7dd3fc'),
      emissive: new THREE.Color('#0284c7'),
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.2,
    });
    const ring2Mesh = new THREE.Mesh(ring2Geom, ring2Mat);
    ring2Mesh.rotation.set(-Math.PI * 0.28, -Math.PI * 0.22, Math.PI * 0.16);
    rootGroup.add(ring2Mesh);

    // 5. Orbiting Energy Particles
    const particleCount = 42;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / particleCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const radius = 0.96 + (i % 4) * 0.1;
      particlePositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      particlePositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      particlePositions[i * 3 + 2] = radius * Math.cos(phi);
    }
    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    const glowTex = createOrbGlowTexture();
    const particleMat = new THREE.PointsMaterial({
      size: 0.16,
      map: glowTex,
      color: new THREE.Color('#99f6e4'),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particlePoints = new THREE.Points(particleGeom, particleMat);
    rootGroup.add(particlePoints);

    // Pointer tracking relative to the orb's screen center
    const onPointerMove = (e: PointerEvent) => {
      const rect = mount.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, 240);
      const dy = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, 240);
      stateRef.current.pointerX = THREE.MathUtils.clamp(dx, -1, 1);
      stateRef.current.pointerY = THREE.MathUtils.clamp(dy, -1, 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let pulseIntensity = 0;
    let hoverMix = 0;
    let thinkMix = 0;
    let scaleSmooth = 1;
    let tiltX = 0;
    let tiltY = 0;
    let scrollSpinVel = 0;
    let rollSpinVel = 0;
    let scrollGlow = 0;
    let lastHandledScrollKey = stateRef.current.scrollPulseKey;
    let lastHandledRollKey = stateRef.current.rollKey;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      const st = stateRef.current;
      const motionFactor = st.reducedMotion ? 0.2 : 1;

      if (st.scrollPulseKey !== lastHandledScrollKey) {
        lastHandledScrollKey = st.scrollPulseKey;
        scrollSpinVel = 7.8 * st.scrollDirection;
        scrollGlow = 1.0;
      }

      if (st.rollKey !== lastHandledRollKey) {
        lastHandledRollKey = st.rollKey;
        rollSpinVel = 13.5;
        scrollGlow = 1.0;
      }

      const targetHover = st.isHovered ? 1 : 0;
      const targetThink = st.isThinking ? 1 : 0;
      hoverMix = THREE.MathUtils.damp(hoverMix, targetHover, 6.5, dt);
      thinkMix = THREE.MathUtils.damp(thinkMix, targetThink, 7.5, dt);

      // Smoothly ease scroll & rightward-roll bursts back down to constant slow rotation
      scrollSpinVel = THREE.MathUtils.damp(scrollSpinVel, 0, 2.5, dt);
      if (Math.abs(scrollSpinVel) < 0.003) {
        scrollSpinVel = 0;
      }
      rollSpinVel = THREE.MathUtils.damp(rollSpinVel, 0, 2.1, dt);
      if (Math.abs(rollSpinVel) < 0.003) {
        rollSpinVel = 0;
      }
      scrollGlow = THREE.MathUtils.damp(scrollGlow, 0, 3.4, dt);

      elapsed += dt * motionFactor;

      // Gentle breathing pulse at rest; faster when thinking or scrolling
      const pulseSpeed = 2.0 + thinkMix * 5.8 + hoverMix * 1.4;
      const rawPulse = 0.5 + 0.5 * Math.sin(elapsed * pulseSpeed);
      pulseIntensity = THREE.MathUtils.damp(pulseIntensity, rawPulse, 8, dt);

      // Gentle levitation ("respiro")
      rootGroup.position.y =
        (Math.sin(elapsed * 1.8) * 0.042 + scrollGlow * 0.04) * motionFactor;

      // Smooth pointer look-at tilt
      const targetTiltY = st.pointerX * 0.42;
      const targetTiltX = st.pointerY * 0.36;
      tiltX = THREE.MathUtils.damp(tiltX, targetTiltX, 6, dt);
      tiltY = THREE.MathUtils.damp(tiltY, targetTiltY, 6, dt);
      rootGroup.rotation.x = tiltX;
      rootGroup.rotation.y = tiltY;

      // Subtle breathing scale + hover/thinking/scroll feedback
      const targetScale =
        1 +
        0.024 * Math.sin(elapsed * pulseSpeed) * motionFactor +
        hoverMix * 0.08 +
        thinkMix * 0.05 * rawPulse +
        scrollGlow * 0.06;
      scaleSmooth = THREE.MathUtils.damp(scaleSmooth, targetScale, 8, dt);
      rootGroup.scale.setScalar(scaleSmooth);

      // Constant slow multi-directional rotation at rest; accelerates on scroll & rolls clockwise rightward during dock glide
      const baseSlowSpin = 0.44 + hoverMix * 0.95 + thinkMix * 2.6;
      const netSpin = (baseSlowSpin + scrollSpinVel) * motionFactor;
      const rollSpin = rollSpinVel * motionFactor;

      coreMesh.rotation.x += dt * netSpin * 0.52;
      coreMesh.rotation.y += dt * (netSpin * 0.78 + rollSpin * 0.6);
      coreMesh.rotation.z += dt * (netSpin * 0.34 - rollSpin * 1.15);

      latticeMesh.rotation.x -= dt * netSpin * 0.38;
      latticeMesh.rotation.y -= dt * (netSpin * 0.62 - rollSpin * 0.5);
      latticeMesh.rotation.z += dt * (netSpin * 0.44 - rollSpin * 0.95);

      ring1Mesh.rotation.x += dt * netSpin * 0.36;
      ring1Mesh.rotation.y += dt * (netSpin * 0.24 + rollSpin * 0.7);
      ring1Mesh.rotation.z += dt * (netSpin * 0.92 - rollSpin * 1.3);

      ring2Mesh.rotation.x -= dt * netSpin * 0.28;
      ring2Mesh.rotation.y += dt * (netSpin * 0.46 + rollSpin * 0.6);
      ring2Mesh.rotation.z -= dt * (netSpin * 1.08 + rollSpin * 1.25);

      particlePoints.rotation.x -= dt * netSpin * 0.32;
      particlePoints.rotation.y += dt * (netSpin * 0.64 + rollSpin * 0.45);
      particlePoints.rotation.z += dt * (netSpin * 0.22 - rollSpin * 0.9);

      particleMat.opacity = 0.65 + 0.22 * pulseIntensity + thinkMix * 0.14 + scrollGlow * 0.2;

      // Smooth color transitions (idle teal -> hover cyan -> thinking electric aqua)
      _colorTargetCore
        .copy(_colorIdleCore)
        .lerp(_colorHoverCore, Math.min(1, hoverMix + scrollGlow * 0.45))
        .lerp(_colorThinkCore, thinkMix);
      coreMat.color.copy(_colorTargetCore);

      _colorTargetEmissive
        .copy(_colorIdleEmissive)
        .lerp(_colorHoverEmissive, Math.min(1, hoverMix + scrollGlow * 0.65))
        .lerp(_colorThinkEmissive, thinkMix);
      coreMat.emissive.copy(_colorTargetEmissive);
      coreMat.emissiveIntensity =
        0.35 + pulseIntensity * 0.28 + hoverMix * 0.32 + thinkMix * 0.7 + scrollGlow * 0.55;

      _colorTargetWire
        .copy(_colorIdleWire)
        .lerp(_colorHoverWire, Math.min(1, hoverMix + scrollGlow * 0.65))
        .lerp(_colorThinkWire, thinkMix);
      latticeMat.color.copy(_colorTargetWire);
      latticeMat.opacity = 0.58 + 0.18 * pulseIntensity + hoverMix * 0.18 + scrollGlow * 0.22;

      ring1Mat.emissiveIntensity =
        0.42 + hoverMix * 0.4 + thinkMix * 0.65 * pulseIntensity + scrollGlow * 0.5;
      ring2Mat.emissiveIntensity =
        0.38 + hoverMix * 0.4 + thinkMix * 0.65 * (1 - pulseIntensity) + scrollGlow * 0.5;
      rimLight.intensity = 2.0 + hoverMix * 1.0 + thinkMix * 1.5 * pulseIntensity + scrollGlow * 1.2;

      if (!contextLost) {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      mql.removeEventListener('change', onMotionChange);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      coreGeom.dispose();
      coreMat.dispose();
      latticeEdges.dispose();
      latticeMat.dispose();
      ring1Geom.dispose();
      ring1Mat.dispose();
      ring2Geom.dispose();
      ring2Mat.dispose();
      particleGeom.dispose();
      particleMat.dispose();
      glowTex.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (canvas.parentNode === mount) {
        mount.removeChild(canvas);
      }
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => {
        stateRef.current.isHovered = true;
      }}
      onMouseLeave={() => {
        stateRef.current.isHovered = false;
      }}
      onFocus={() => {
        stateRef.current.isHovered = true;
      }}
      onBlur={() => {
        stateRef.current.isHovered = false;
      }}
      aria-label={isOpen ? 'Close CV AI assistant' : 'Open CV AI assistant'}
      aria-expanded={isOpen}
      style={{
        cursor: 'pointer',
      }}
      className="group relative flex h-[66px] w-[66px] items-center justify-center rounded-full bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400 sm:h-[76px] sm:w-[76px]"
    >
      {/* Subtle ambient glow ring behind the transparent 3D canvas */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-1.5 rounded-full transition-opacity duration-300 ${
          isThinking
            ? 'bg-cyan-400/20 opacity-100 blur-md'
            : isOpen
            ? 'bg-teal-400/18 opacity-90 blur-md'
            : 'bg-teal-500/12 opacity-70 blur-sm group-hover:bg-cyan-400/22 group-hover:opacity-100'
        }`}
      />

      {webglFailed ? (
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full border border-teal-400/45 bg-[#071019]/90 text-teal-300 shadow-[0_8px_28px_rgba(13,148,136,0.38)] backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
          <svg
            viewBox="0 0 24 24"
            className="h-7 w-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            <polygon points="12 2 20 7 20 17 12 22 4 17 4 7 12 2" />
            <line x1="12" y1="12" x2="12" y2="22" />
            <line x1="12" y1="12" x2="20" y2="7" />
            <line x1="12" y1="12" x2="4" y2="7" />
          </svg>
        </span>
      ) : (
        <div ref={mountRef} className="relative h-full w-full" />
      )}
    </button>
  );
}
