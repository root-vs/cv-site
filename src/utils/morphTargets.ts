import type { ChapterId } from '../data/cvVault';

export type MorphShapeId =
  | 'cube'
  | 'vs_logo'
  | 'skills_matrix'
  | 'experience_helix'
  | 'cert_prism'
  | 'research_holo'
  | 'edu_pillars'
  | 'ai_torus'
  | 'contact_beacon';

export const MORPH_PARTICLE_COUNT = 2200;

export const CHAPTER_MORPH_SHAPE: Record<ChapterId, MorphShapeId> = {
  home: 'cube',
  about: 'vs_logo',
  skills: 'skills_matrix',
  experience: 'experience_helix',
  certifications: 'cert_prism',
  publications: 'research_holo',
  education: 'edu_pillars',
  projects: 'ai_torus',
  cinema: 'ai_torus',
  contact: 'contact_beacon',
};

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// Sample points along 3D line segments uniformly by index
function sampleSegments(
  segments: [number, number, number, number, number, number][],
  count: number,
  thickness: number,
  seedOffset: number
): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const seg = segments[i % segments.length];
    const t = seededRandom(i * 3 + seedOffset);
    const jx = (seededRandom(i * 5 + 1 + seedOffset) - 0.5) * thickness;
    const jy = (seededRandom(i * 7 + 2 + seedOffset) - 0.5) * thickness;
    const jz = (seededRandom(i * 11 + 3 + seedOffset) - 0.5) * thickness;

    out[i * 3 + 0] = seg[0] + (seg[3] - seg[0]) * t + jx;
    out[i * 3 + 1] = seg[1] + (seg[4] - seg[1]) * t + jy;
    out[i * 3 + 2] = seg[2] + (seg[5] - seg[2]) * t + jz;
  }
  return out;
}

function buildCubeCloud(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const s = 1.24;
  const edges: [number, number, number, number, number, number][] = [
    [-s, -s, -s, s, -s, -s],
    [s, -s, -s, s, s, -s],
    [s, s, -s, -s, s, -s],
    [-s, s, -s, -s, -s, -s],
    [-s, -s, s, s, -s, s],
    [s, -s, s, s, s, s],
    [s, s, s, -s, s, s],
    [-s, s, s, -s, -s, s],
    [-s, -s, -s, -s, -s, s],
    [s, -s, -s, s, -s, s],
    [s, s, -s, s, s, s],
    [-s, s, -s, -s, s, s],
  ];

  const edgeCount = Math.floor(count * 0.52);
  const edgePts = sampleSegments(edges, edgeCount, 0.08, 13);
  out.set(edgePts, 0);

  // Inner 3x3x3 node cloud lattice
  for (let i = edgeCount; i < count; i++) {
    const k = i - edgeCount;
    const gx = ((k % 3) - 1) * 0.85;
    const gy = ((Math.floor(k / 3) % 3) - 1) * 0.85;
    const gz = ((Math.floor(k / 9) % 3) - 1) * 0.85;
    const r = 0.26 * Math.cbrt(seededRandom(i * 19 + 5));
    const th = seededRandom(i * 23 + 7) * Math.PI * 2;
    const ph = Math.acos(2 * seededRandom(i * 29 + 11) - 1);
    out[i * 3 + 0] = gx + r * Math.sin(ph) * Math.cos(th);
    out[i * 3 + 1] = gy + r * Math.cos(ph);
    out[i * 3 + 2] = gz + r * Math.sin(ph) * Math.sin(th);
  }
  return out;
}

function buildVsLogoCloud(count: number): Float32Array {
  // Bold 3D "V S" monogram centered around origin + subtle orbital ring
  const vSegs: [number, number, number, number, number, number][] = [
    [-1.42, 0.82, 0.14, -0.82, -0.82, 0.04],
    [-0.82, -0.82, 0.04, -0.22, 0.82, -0.08],
    [-1.42, 0.82, -0.14, -0.82, -0.82, -0.14],
    [-0.82, -0.82, -0.14, -0.22, 0.82, 0.12],
  ];

  // Clean geometric "S" strokes
  const sSegs: [number, number, number, number, number, number][] = [
    [1.36, 0.82, 0.1, 0.44, 0.82, 0.1],
    [0.44, 0.82, 0.1, 0.28, 0.44, 0.06],
    [0.28, 0.44, 0.06, 0.44, 0.04, 0.0],
    [0.44, 0.04, 0.0, 1.24, -0.04, 0.0],
    [1.24, -0.04, 0.0, 1.4, -0.44, -0.06],
    [1.4, -0.44, -0.06, 1.24, -0.82, -0.1],
    [1.24, -0.82, -0.1, 0.28, -0.82, -0.1],
  ];

  const letterCount = Math.floor(count * 0.78);
  const vCount = Math.floor(letterCount * 0.44);
  const sCount = letterCount - vCount;

  const out = new Float32Array(count * 3);
  out.set(sampleSegments(vSegs, vCount, 0.16, 41), 0);
  out.set(sampleSegments(sSegs, sCount, 0.16, 107), vCount * 3);

  // Orbiting circular ring framing the VS crest
  for (let i = letterCount; i < count; i++) {
    const t = ((i - letterCount) / Math.max(1, count - letterCount)) * Math.PI * 2;
    const rad = 1.92 + (seededRandom(i * 17) - 0.5) * 0.1;
    out[i * 3 + 0] = Math.cos(t) * rad;
    out[i * 3 + 1] = Math.sin(t) * rad * 0.62;
    out[i * 3 + 2] = Math.sin(t * 2) * 0.35;
  }
  return out;
}

function buildSkillsMatrixCloud(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const phi = (1 + Math.sqrt(5)) / 2;
  const verts = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [(x / l) * 1.65, (y / l) * 1.65, (z / l) * 1.65] as [number, number, number];
  });

  const segs: [number, number, number, number, number, number][] = [];
  for (let a = 0; a < verts.length; a++) {
    for (let b = a + 1; b < verts.length; b++) {
      const d = Math.hypot(
        verts[a][0] - verts[b][0],
        verts[a][1] - verts[b][1],
        verts[a][2] - verts[b][2]
      );
      if (d < 1.85) {
        segs.push([verts[a][0], verts[a][1], verts[a][2], verts[b][0], verts[b][1], verts[b][2]]);
      }
    }
  }

  const edgeCount = Math.floor(count * 0.68);
  out.set(sampleSegments(segs, edgeCount, 0.08, 211), 0);

  for (let i = edgeCount; i < count; i++) {
    const v = verts[i % verts.length];
    const r = 0.24 * Math.cbrt(seededRandom(i * 31));
    const a = seededRandom(i * 37) * Math.PI * 2;
    const b = Math.acos(2 * seededRandom(i * 41) - 1);
    out[i * 3 + 0] = v[0] + r * Math.sin(b) * Math.cos(a);
    out[i * 3 + 1] = v[1] + r * Math.cos(b);
    out[i * 3 + 2] = v[2] + r * Math.sin(b) * Math.sin(a);
  }
  return out;
}

function buildExperienceHelixCloud(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const strand = i % 3;
    const u = (i / count) * 2 - 1;
    const angle = u * Math.PI * 3.2 + (strand === 1 ? Math.PI : 0);
    if (strand < 2) {
      const radius = 1.05 + (seededRandom(i * 13) - 0.5) * 0.14;
      out[i * 3 + 0] = Math.cos(angle) * radius;
      out[i * 3 + 1] = u * 1.78 + (seededRandom(i * 17) - 0.5) * 0.08;
      out[i * 3 + 2] = Math.sin(angle) * radius;
    } else {
      // Horizontal milestone rungs
      const rungIdx = Math.floor(((u + 1) * 0.5) * 7);
      const rungU = (rungIdx / 6) * 2 - 1;
      const rungA = rungU * Math.PI * 3.2;
      const lerp = (seededRandom(i * 23) - 0.5) * 2;
      out[i * 3 + 0] = Math.cos(rungA) * lerp * 1.05;
      out[i * 3 + 1] = rungU * 1.72;
      out[i * 3 + 2] = Math.sin(rungA) * lerp * 1.05;
    }
  }
  return out;
}

function buildCertPrismCloud(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const top: [number, number, number] = [0, 1.82, 0];
  const bot: [number, number, number] = [0, -1.82, 0];
  const ring: [number, number, number][] = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return [Math.cos(a) * 1.28, 0, Math.sin(a) * 1.28];
  });

  const segs: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const nxt = (i + 1) % 6;
    segs.push([...top, ...ring[i]]);
    segs.push([...bot, ...ring[i]]);
    segs.push([...ring[i], ...ring[nxt]]);
  }

  const prismCount = Math.floor(count * 0.72);
  out.set(sampleSegments(segs, prismCount, 0.09, 317), 0);

  for (let i = prismCount; i < count; i++) {
    const t = ((i - prismCount) / Math.max(1, count - prismCount)) * Math.PI * 2;
    const rad = 1.72 + (seededRandom(i * 19) - 0.5) * 0.1;
    out[i * 3 + 0] = Math.cos(t) * rad;
    out[i * 3 + 1] = Math.sin(t) * 0.42;
    out[i * 3 + 2] = Math.sin(t) * rad * 0.92;
  }
  return out;
}

function buildResearchHoloCloud(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const rings = 4;
  for (let i = 0; i < count; i++) {
    if (i % 5 === 0) {
      // Dense glowing holographic core
      const r = 0.52 * Math.cbrt(seededRandom(i * 7));
      const a = seededRandom(i * 11) * Math.PI * 2;
      const b = Math.acos(2 * seededRandom(i * 13) - 1);
      out[i * 3 + 0] = r * Math.sin(b) * Math.cos(a);
      out[i * 3 + 1] = r * Math.cos(b);
      out[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
    } else {
      const rIdx = i % rings;
      const t = (i / count) * Math.PI * 2 * rings;
      const rad = 1.55 + (seededRandom(i * 29) - 0.5) * 0.09;
      const x0 = Math.cos(t) * rad;
      const y0 = Math.sin(t) * rad;
      const tilt = (rIdx / rings) * Math.PI;
      out[i * 3 + 0] = x0 * Math.cos(tilt * 0.5);
      out[i * 3 + 1] = y0 * Math.cos(tilt) - x0 * Math.sin(tilt * 0.5) * 0.4;
      out[i * 3 + 2] = y0 * Math.sin(tilt);
    }
  }
  return out;
}

function buildEduPillarsCloud(count: number): Float32Array {
  const segs: [number, number, number, number, number, number][] = [
    // Left & Right academic columns + stepped apex temple arch
    [-0.95, -1.35, -0.35, -0.95, 0.72, -0.35],
    [-0.95, -1.35, 0.35, -0.95, 0.72, 0.35],
    [0.95, -1.35, -0.35, 0.95, 0.72, -0.35],
    [0.95, -1.35, 0.35, 0.95, 0.72, 0.35],
    [0.0, -1.35, 0.0, 0.0, 0.72, 0.0],
    [-1.42, -1.38, 0.0, 1.42, -1.38, 0.0],
    [-1.36, 0.78, 0.0, 1.36, 0.78, 0.0],
    [-1.36, 0.78, 0.0, 0.0, 1.62, 0.0],
    [1.36, 0.78, 0.0, 0.0, 1.62, 0.0],
  ];
  return sampleSegments(segs, count, 0.14, 409);
}

function buildAiTorusCloud(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2 * 3;
    const p = 2;
    const q = 3;
    const r = 1.0 + 0.42 * Math.cos(q * t);
    const tube = 0.12 * (seededRandom(i * 19) - 0.5);
    const a = seededRandom(i * 23) * Math.PI * 2;
    out[i * 3 + 0] = r * Math.cos(p * t) + Math.cos(a) * tube;
    out[i * 3 + 1] = 0.65 * Math.sin(q * t) + Math.sin(a) * tube;
    out[i * 3 + 2] = r * Math.sin(p * t) + Math.cos(a * 0.7) * tube;
  }
  return out;
}

function buildContactBeaconCloud(count: number): Float32Array {
  // Converging radial sphere + VS resonance
  const out = new Float32Array(count * 3);
  const vsPts = buildVsLogoCloud(Math.floor(count * 0.6));
  out.set(vsPts, 0);
  const start = Math.floor(count * 0.6);
  for (let i = start; i < count; i++) {
    const phi = Math.acos(1 - (2 * (i - start + 0.5)) / Math.max(1, count - start));
    const theta = i * 2.3999632;
    const r = 1.75 + (seededRandom(i * 29) - 0.5) * 0.16;
    out[i * 3 + 0] = r * Math.sin(phi) * Math.cos(theta);
    out[i * 3 + 1] = r * Math.cos(phi);
    out[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  return out;
}

export function createMorphTargetLibrary(): Record<MorphShapeId, Float32Array> {
  return {
    cube: buildCubeCloud(MORPH_PARTICLE_COUNT),
    vs_logo: buildVsLogoCloud(MORPH_PARTICLE_COUNT),
    skills_matrix: buildSkillsMatrixCloud(MORPH_PARTICLE_COUNT),
    experience_helix: buildExperienceHelixCloud(MORPH_PARTICLE_COUNT),
    cert_prism: buildCertPrismCloud(MORPH_PARTICLE_COUNT),
    research_holo: buildResearchHoloCloud(MORPH_PARTICLE_COUNT),
    edu_pillars: buildEduPillarsCloud(MORPH_PARTICLE_COUNT),
    ai_torus: buildAiTorusCloud(MORPH_PARTICLE_COUNT),
    contact_beacon: buildContactBeaconCloud(MORPH_PARTICLE_COUNT),
  };
}
