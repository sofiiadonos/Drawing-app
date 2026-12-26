/**
 * @file shapeAndText.ts
 * Procedural 3D preset shapes, volumetric Cloud 3D displacement, and crisp 3D CanvasTexture text
 * for 3D RAWING. All textures and geometries are generated purely in-browser with zero external assets.
 */

import * as THREE from 'three';
import {
  BrushProfile,
  ColorSettings,
  MaterialParams,
  MaterialPreset,
  RawStrokePoint,
  ShapeType,
  TextSettings,
} from '../types';
import { evaluateColorSettingsAt, sortStops } from '../utils/color';
import { createTextMaterial } from './materials';

const _tmpColor = new THREE.Color();

export interface ShapeMeta {
  id: ShapeType;
  label: string;
  category: 'contour' | 'solid';
  description: string;
}

export const SHAPE_META: ShapeMeta[] = [
  { id: 'line', label: 'Ligne', category: 'contour', description: 'Ligne droite 3D' },
  { id: 'rectangle', label: 'Rectangle', category: 'contour', description: 'Cadre rectangulaire 3D' },
  { id: 'circle', label: 'Cercle', category: 'contour', description: 'Cercle ou ellipse 3D' },
  { id: 'polygon', label: 'Hexagone', category: 'contour', description: 'Polygone régulier 6 côtés' },
  { id: 'star', label: 'Étoile', category: 'contour', description: 'Étoile 5 branches 3D' },
  { id: 'cube', label: 'Cube', category: 'solid', description: 'Cube plein subdivisé (idéal Verre / Nuage)' },
  { id: 'sphere', label: 'Sphère', category: 'solid', description: 'Sphère 3D lisse haute résolution' },
  { id: 'torus', label: 'Tore', category: 'solid', description: 'Anneau / Tore 3D volumétrique' },
  { id: 'cone', label: 'Cône', category: 'solid', description: 'Cône 3D géométrique' },
  { id: 'cylinder', label: 'Cylindre', category: 'solid', description: 'Cylindre 3D équilibré' },
];

export function isSolidShapeType(shapeType?: ShapeType): boolean {
  return (
    shapeType === 'cube' ||
    shapeType === 'sphere' ||
    shapeType === 'torus' ||
    shapeType === 'cone' ||
    shapeType === 'cylinder'
  );
}

/**
 * Smooth deterministic 3D billow noise for Cloud 3D volumetric displacement.
 * Using layered trigonometric octaves avoids sudden jumps when dragging sliders.
 */
function cloudBillowNoise(x: number, y: number, z: number): number {
  const n1 =
    Math.sin(x * 1.15 + Math.cos(y * 0.92 + z * 0.7)) *
    Math.cos(y * 1.08 + Math.sin(z * 1.12 - x * 0.55));
  const n2 =
    Math.sin(x * 2.35 - z * 1.9 + 1.4) *
    Math.cos(y * 2.15 + x * 1.55 - 0.8);
  const n3 = Math.sin((x + y + z) * 3.6 + Math.cos(x * 2.8 - y * 2.9));
  // Bias slightly positive for puffy rounded cloud lobes (classic metaball look)
  const raw = n1 * 0.55 + Math.abs(n2) * 0.35 + n3 * 0.16;
  return raw * 0.65 + 0.35;
}

/**
 * Applies real 3D volumetric Cloud puffiness displacement directly to BufferGeometry vertices
 * along smooth normals, then recomputes normals and bounding volumes.
 * Ensures PNG, GLB, and OBJ exports preserve the exact sculpted cloud silhouette!
 */
export function applyCloudDisplacement(
  geometry: THREE.BufferGeometry,
  materialPreset: MaterialPreset,
  params: Pick<MaterialParams, 'cloudDensity' | 'cloudPuffiness' | 'cloudScale'>,
  baseScale: number
): void {
  const puff = params.cloudPuffiness ?? 0;
  if (materialPreset !== 'cloud' && puff <= 0.01) return;

  const strength = Math.max(0, puff);
  if (strength <= 0.005) return;

  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!posAttr || !normAttr) return;

  const density = Math.max(0.2, Math.min(3.0, params.cloudDensity ?? 1.35));
  const scale = Math.max(0.4, Math.min(3.0, params.cloudScale ?? 1.0));
  const freq = (1.35 * density) / scale;
  const amp = baseScale * strength * 0.92;

  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);

    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);

    const billow = cloudBillowNoise(px * freq, py * freq, pz * freq);
    // Slight soft swell upward + rounded puff along vertex normal
    const disp = billow * amp;

    posAttr.setXYZ(i, px + nx * disp, py + ny * disp, pz + nz * disp);
  }

  posAttr.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

/**
 * Generates clean geometric RawStrokePoint[] contours for 2D/3D outline shapes.
 * Adding duplicate corner anchors keeps sharp polygon/rectangle/star edges crisp under smoothing.
 */
export function generateShapeRawPoints(
  shapeType: ShapeType,
  start: THREE.Vector3,
  end: THREE.Vector3,
  rightVec: THREE.Vector3,
  upVec: THREE.Vector3,
  time: number = performance.now()
): RawStrokePoint[] {
  const delta = new THREE.Vector3().subVectors(end, start);
  const dx = delta.dot(rightVec);
  const dy = delta.dot(upVec);
  const center = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

  const rx = Math.max(0.2, Math.abs(dx) * 0.5);
  const ry = Math.max(0.2, Math.abs(dy) * 0.5);

  const toWorld = (lx: number, ly: number): THREE.Vector3 => {
    return center
      .clone()
      .addScaledVector(rightVec, lx)
      .addScaledVector(upVec, ly);
  };

  const makePoint = (pos: THREE.Vector3, idx: number): RawStrokePoint => ({
    position: pos,
    pressure: 0.85,
    time: time + idx * 8,
  });

  if (shapeType === 'line') {
    const pts: RawStrokePoint[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push(makePoint(new THREE.Vector3().lerpVectors(start, end, t), i));
    }
    return pts;
  }

  if (shapeType === 'rectangle') {
    const corners = [
      toWorld(-rx, -ry),
      toWorld(rx, -ry),
      toWorld(rx, ry),
      toWorld(-rx, ry),
      toWorld(-rx, -ry),
    ];
    return subdividePolyline(corners, 6, time);
  }

  if (shapeType === 'circle') {
    const pts: RawStrokePoint[] = [];
    const segs = 48;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(makePoint(toWorld(Math.cos(a) * rx, Math.sin(a) * ry), i));
    }
    return pts;
  }

  if (shapeType === 'polygon') {
    const sides = 6;
    const r = Math.max(rx, ry);
    const corners: THREE.Vector3[] = [];
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      corners.push(toWorld(Math.cos(a) * r, Math.sin(a) * r));
    }
    return subdividePolyline(corners, 5, time);
  }

  // Star (5-pointed)
  const spikes = 5;
  const outerR = Math.max(rx, ry);
  const innerR = outerR * 0.44;
  const vertices: THREE.Vector3[] = [];
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    vertices.push(toWorld(Math.cos(a) * r, Math.sin(a) * r));
  }
  return subdividePolyline(vertices, 3, time);
}

function subdividePolyline(
  corners: THREE.Vector3[],
  perSegment: number,
  time: number
): RawStrokePoint[] {
  const pts: RawStrokePoint[] = [];
  let idx = 0;
  for (let i = 0; i < corners.length - 1; i++) {
    const a = corners[i];
    const b = corners[i + 1];
    for (let s = 0; s < perSegment; s++) {
      const t = s / perSegment;
      pts.push({
        position: new THREE.Vector3().lerpVectors(a, b, t),
        pressure: 0.85,
        time: time + idx++ * 5,
      });
    }
  }
  pts.push({
    position: corners[corners.length - 1].clone(),
    pressure: 0.85,
    time: time + idx * 5,
  });
  return pts;
}

/**
 * Mirrors RawStrokePoint[] across X or Y around a given pivot point.
 */
export function mirrorRawPoints(
  points: RawStrokePoint[],
  axis: 'x' | 'y',
  pivot: THREE.Vector3
): RawStrokePoint[] {
  return points.map((pt) => {
    const p = pt.position.clone();
    if (axis === 'x') {
      p.x = 2 * pivot.x - p.x;
    } else {
      p.y = 2 * pivot.y - p.y;
    }
    return {
      position: p,
      pressure: pt.pressure,
      time: pt.time,
    };
  });
}

/**
 * Builds vertex-colored solid 3D shape BufferGeometry with optional Cloud 3D puff displacement.
 */
export function buildSolidShapeGeometry(
  shapeType: ShapeType,
  size: THREE.Vector3,
  center: THREE.Vector3,
  colorSettings: ColorSettings,
  materialPreset: MaterialPreset,
  materialParams: MaterialParams,
  isHitGeometry: boolean = false
): THREE.BufferGeometry {
  const rx = Math.max(0.25, size.x);
  const ry = Math.max(0.25, size.y);
  const rz = Math.max(0.25, size.z);
  const isCloud = materialPreset === 'cloud' || (materialParams.cloudPuffiness ?? 0) > 0.01;
  const avgR = (rx + ry + rz) / 3;

  let geo: THREE.BufferGeometry;
  switch (shapeType) {
    case 'cube': {
      const segs = isHitGeometry ? 1 : isCloud ? 16 : 6;
      geo = new THREE.BoxGeometry(rx * 2, ry * 2, rz * 2, segs, segs, segs);
      break;
    }
    case 'sphere': {
      const wSegs = isHitGeometry ? 10 : isCloud ? 40 : 32;
      const hSegs = isHitGeometry ? 8 : isCloud ? 28 : 24;
      geo = new THREE.SphereGeometry(avgR, wSegs, hSegs);
      if (Math.abs(rx - ry) > 0.01 || Math.abs(rx - rz) > 0.01) {
        geo.scale(rx / avgR, ry / avgR, rz / avgR);
      }
      break;
    }
    case 'torus': {
      const rSegs = isHitGeometry ? 8 : isCloud ? 28 : 20;
      const tSegs = isHitGeometry ? 14 : isCloud ? 56 : 42;
      geo = new THREE.TorusGeometry(avgR * 0.78, avgR * 0.3, rSegs, tSegs);
      break;
    }
    case 'cone': {
      const rSegs = isHitGeometry ? 10 : isCloud ? 36 : 28;
      const hSegs = isHitGeometry ? 1 : isCloud ? 16 : 6;
      geo = new THREE.ConeGeometry(avgR * 0.85, ry * 2, rSegs, hSegs);
      break;
    }
    case 'cylinder':
    default: {
      const rSegs = isHitGeometry ? 10 : isCloud ? 36 : 28;
      const hSegs = isHitGeometry ? 1 : isCloud ? 14 : 6;
      geo = new THREE.CylinderGeometry(avgR * 0.65, avgR * 0.65, ry * 2, rSegs, hSegs);
      break;
    }
  }

  // Apply Cloud volumetric displacement around local origin before translating to center
  if (!isHitGeometry) {
    applyCloudDisplacement(geo, materialPreset, materialParams, avgR * 0.48);
  }

  // Translate vertices directly to center so world coordinates match stroke convention
  geo.translate(center.x, center.y, center.z);

  // Assign per-vertex colors from ColorSettings using UVs so gradient scrubbing works instantly
  const posAttr = geo.getAttribute('position');
  const uvAttr = geo.getAttribute('uv');
  const colors = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i++) {
    if (isHitGeometry) {
      colors[i * 3] = 1;
      colors[i * 3 + 1] = 1;
      colors[i * 3 + 2] = 1;
    } else {
      const u = uvAttr ? uvAttr.getX(i) : 0.5;
      const v = uvAttr ? uvAttr.getY(i) : 0.5;
      const tColor = colorSettings.direction === 'width' ? u : v;
      evaluateColorSettingsAt(colorSettings, tColor, _tmpColor);
      colors[i * 3] = _tmpColor.r;
      colors[i * 3 + 1] = _tmpColor.g;
      colors[i * 3 + 2] = _tmpColor.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a crisp high-resolution SRGB CanvasTexture for an editable 3D Text object,
 * applying stroke profile styling (8 brush presets), volume weight, smoothing softness,
 * and solid/multi-stop gradient colors.
 */
export function createTextCanvasTexture(
  textSettings: TextSettings,
  colorSettings: ColorSettings,
  maxAnisotropy: number = 4,
  profile: BrushProfile = 'rounded',
  volume: number = 0.22,
  smoothing: number = 0.45,
  materialPreset: MaterialPreset = 'standard',
  cloudPuffiness: number = 0
): { texture: THREE.CanvasTexture; aspect: number } {
  const content = textSettings.content || 'TEXTE 3D';
  const lines = content.split('\n');
  const fontPx = 128;
  const volNorm = Math.max(0.04, Math.min(0.8, volume));
  const smoothNorm = Math.max(0, Math.min(1, smoothing));

  const weight = textSettings.bold ? '800' : '500';
  const style = textSettings.italic || profile === 'tapered' ? 'italic' : 'normal';
  const fontSpec = `${style} ${weight} ${fontPx}px "${textSettings.fontFamily}", "Plus Jakarta Sans", sans-serif`;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = fontSpec;

  let maxLineWidth = 160;
  for (const line of lines) {
    const w = mCtx.measureText(line || ' ').width;
    if (w > maxLineWidth) maxLineWidth = w;
  }

  const lineHeight = fontPx * 1.24;
  // Extra padding so volume strokes, flat nib offsets, beaded dots & cloud puffiness never clip
  const extraPad = 48 + volNorm * 65 + (materialPreset === 'cloud' ? cloudPuffiness * 28 : 0);
  const padX = Math.round(52 + extraPad);
  const padY = Math.round(42 + extraPad * 0.75);
  const rawW = Math.ceil(maxLineWidth + padX * 2);
  const rawH = Math.ceil(lines.length * lineHeight + padY * 2);

  // Clamp canvas resolution within safe GPU limits while keeping text razor sharp
  const maxDim = 2048;
  const scaleDown = Math.min(1, maxDim / Math.max(rawW, rawH));
  const width = Math.max(64, Math.round(rawW * scaleDown));
  const height = Math.max(64, Math.round(rawH * scaleDown));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);
  ctx.scale(scaleDown, scaleDown);
  ctx.font = fontSpec;
  ctx.textBaseline = 'middle';

  let textAlign: CanvasTextAlign = 'center';
  let anchorX = rawW * 0.5;
  if (textSettings.align === 'left') {
    textAlign = 'left';
    anchorX = padX;
  } else if (textSettings.align === 'right') {
    textAlign = 'right';
    anchorX = rawW - padX;
  }
  ctx.textAlign = textAlign;

  // Build solid or multi-stop gradient fill matching ColorSettings
  let fillStyle: string | CanvasGradient;
  let primaryHex = colorSettings.solidColor;
  if (colorSettings.mode === 'gradient' && colorSettings.stops.length >= 2) {
    const sorted = sortStops(colorSettings.stops);
    primaryHex = sorted[0].color;
    const grad =
      colorSettings.direction === 'width'
        ? ctx.createLinearGradient(0, padY, 0, rawH - padY)
        : ctx.createLinearGradient(padX, 0, rawW - padX, 0);
    for (const stop of sorted) {
      grad.addColorStop(Math.max(0, Math.min(1, stop.position)), stop.color);
    }
    fillStyle = grad;
  } else {
    fillStyle = colorSettings.solidColor;
  }

  // Softness/rounding factor driven by smoothing slider
  if (smoothNorm > 0.05) {
    ctx.shadowColor = primaryHex;
    ctx.shadowBlur = smoothNorm * 10;
  }

  // Base stroke width driven by volume (gives real thick/thin control matching strokes)
  const volumeStroke = Math.max(0, (volNorm - 0.12) * 34);
  const cloudPuffStroke =
    materialPreset === 'cloud' ? Math.max(0, cloudPuffiness) * 26 : 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const y = padY + lineHeight * (i + 0.5);

    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.strokeStyle = fillStyle;

    switch (profile) {
      case 'rounded':
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(4, 6 + volumeStroke + cloudPuffStroke);
        ctx.strokeText(line, anchorX, y);
        ctx.fillText(line, anchorX, y);
        break;

      case 'square':
        ctx.lineJoin = 'miter';
        ctx.miterLimit = 2;
        ctx.lineWidth = Math.max(3, 5 + volumeStroke * 1.15 + cloudPuffStroke);
        ctx.strokeText(line, anchorX, y);
        ctx.fillText(line, anchorX, y);
        break;

      case 'flat': {
        // Calligraphic 45° angled nib offset duplicate
        const nibOffset = 5 + volNorm * 16;
        ctx.globalAlpha = 0.72;
        ctx.fillText(line, anchorX + nibOffset * 0.75, y - nibOffset * 0.5);
        ctx.globalAlpha = 1.0;
        ctx.lineJoin = 'bevel';
        ctx.lineWidth = Math.max(1.5, volumeStroke * 0.6 + cloudPuffStroke);
        if (ctx.lineWidth > 1.5) ctx.strokeText(line, anchorX, y);
        ctx.fillText(line, anchorX, y);
        break;
      }

      case 'ribbon': {
        // Crisp hollow-edged double ribbon contour around glyphs
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(8, 12 + volumeStroke * 1.25 + cloudPuffStroke);
        ctx.strokeText(line, anchorX, y);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = Math.max(3.5, 5 + volumeStroke * 0.45);
        ctx.strokeText(line, anchorX, y);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillText(line, anchorX, y);
        break;
      }

      case 'star': {
        // Faceted sharp halo contour
        ctx.lineJoin = 'miter';
        ctx.miterLimit = 4;
        ctx.setLineDash([14, 7]);
        ctx.lineWidth = Math.max(5, 7 + volumeStroke * 1.1 + cloudPuffStroke);
        ctx.strokeText(line, anchorX, y);
        ctx.setLineDash([]);
        ctx.fillText(line, anchorX, y);
        break;
      }

      case 'beaded': {
        // Dotted pearl outline around letters
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const dotSize = Math.max(5, 7 + volumeStroke * 0.7 + cloudPuffStroke);
        ctx.setLineDash([0.5, dotSize * 1.85]);
        ctx.lineWidth = dotSize;
        ctx.strokeText(line, anchorX, y);
        ctx.setLineDash([]);
        ctx.fillText(line, anchorX, y);
        break;
      }

      case 'twisted': {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, volumeStroke * 0.8 + cloudPuffStroke);
        if (ctx.lineWidth > 2) ctx.strokeText(line, anchorX, y);
        ctx.fillText(line, anchorX, y);
        break;
      }

      case 'tapered':
      default:
        ctx.lineJoin = 'miter';
        ctx.lineWidth = Math.max(0.5, volumeStroke * 0.55 + cloudPuffStroke);
        if (ctx.lineWidth > 1) ctx.strokeText(line, anchorX, y);
        ctx.fillText(line, anchorX, y);
        break;
    }

    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return { texture, aspect: rawW / rawH };
}

/**
 * Builds the 3D text mesh using full PBR MeshPhysicalMaterial, brush profile styling,
 * volume/smoothing thickness, optional Cloud 3D vertex billow displacement, optional
 * twisted helical warp, and layered 3D extrusion depth.
 */
export function buildTextMeshResources(
  textSettings: TextSettings,
  colorSettings: ColorSettings,
  center: THREE.Vector3,
  opacity: number,
  maxAnisotropy: number,
  options?: {
    profile?: BrushProfile;
    volume?: number;
    smoothing?: number;
    materialPreset?: MaterialPreset;
    materialParams?: MaterialParams;
  }
): {
  geometry: THREE.PlaneGeometry;
  hitGeometry: THREE.PlaneGeometry;
  material: THREE.MeshPhysicalMaterial;
  texture: THREE.CanvasTexture;
  extrusionLayers: THREE.Mesh[];
} {
  const profile = options?.profile ?? 'rounded';
  const volume = options?.volume ?? 0.22;
  const smoothing = options?.smoothing ?? 0.45;
  const materialPreset = options?.materialPreset ?? 'standard';
  const baseParams: MaterialParams = options?.materialParams
    ? { ...options.materialParams, opacity }
    : {
        roughness: 0.42,
        metalness: 0.06,
        opacity,
        transmission: 0,
        ior: 1.45,
        thickness: 0.5,
        emissive: '#000000',
        emissiveIntensity: 0,
        clearcoat: 0.12,
        sheen: 0.05,
        cloudDensity: 1.2,
        cloudPuffiness: 0,
        cloudScale: 1.0,
      };

  const { texture, aspect } = createTextCanvasTexture(
    textSettings,
    colorSettings,
    maxAnisotropy,
    profile,
    volume,
    smoothing,
    materialPreset,
    baseParams.cloudPuffiness ?? 0
  );

  const lineCount = Math.max(1, (textSettings.content || 'TEXTE 3D').split('\n').length);
  const worldHeight = Math.max(0.48, textSettings.fontSize * (0.82 + lineCount * 0.46));
  const worldWidth = worldHeight * aspect;

  // Subdivide higher when Cloud 3D puffing or Twisted helical warp is active
  const needsSubdiv =
    materialPreset === 'cloud' ||
    (baseParams.cloudPuffiness ?? 0) > 0.01 ||
    profile === 'twisted';
  const segX = needsSubdiv ? 40 : 2;
  const segY = needsSubdiv ? 18 : 2;

  const geometry = new THREE.PlaneGeometry(worldWidth, worldHeight, segX, segY);

  // Twisted profile gently waves the text plane in helical 3D space
  if (profile === 'twisted') {
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    const waveAmp = 0.08 + volume * 0.48;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const normX = px / Math.max(0.5, worldWidth * 0.5);
      pos.setZ(i, Math.sin(normX * Math.PI * 1.4) * waveAmp + py * normX * 0.08);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  // Real 3D Cloud puffiness displacement along vertex normals
  if (materialPreset === 'cloud' || (baseParams.cloudPuffiness ?? 0) > 0.01) {
    applyCloudDisplacement(geometry, materialPreset, baseParams, 0.28 + volume * 0.55);
  }

  geometry.translate(center.x, center.y, center.z);

  const hitGeometry = new THREE.PlaneGeometry(
    Math.max(0.9, worldWidth * 1.12),
    Math.max(0.7, worldHeight * 1.18)
  );
  hitGeometry.translate(center.x, center.y, center.z);

  const material = createTextMaterial(materialPreset, baseParams, texture);

  // 3D layered extrusion depth driven by BOTH textSettings.depth AND volume slider!
  const extrusionLayers: THREE.Mesh[] = [];
  const depth = Math.max(
    0,
    Math.min(0.95, (textSettings.depth || 0) + Math.max(0, volume - 0.16) * 0.55)
  );
  if (depth > 0.025) {
    const layerCount = Math.min(
      10,
      Math.max(2, Math.round(depth * (12 + smoothing * 8)))
    );
    const backTint = new THREE.Color(
      colorSettings.mode === 'gradient'
        ? colorSettings.stops[0]?.color || '#3b82f6'
        : colorSettings.solidColor
    )
      .multiplyScalar(0.58)
      .getHexString();

    const sideMat = createTextMaterial(
      materialPreset,
      { ...baseParams, opacity: Math.max(0.05, Math.min(1.0, opacity)) },
      texture,
      `#${backTint}`
    );

    for (let l = 1; l <= layerCount; l++) {
      const zOff = -(l / layerCount) * depth;
      const layerMesh = new THREE.Mesh(geometry, sideMat);
      layerMesh.position.z = zOff;
      if (profile === 'flat') {
        layerMesh.position.x = (l / layerCount) * depth * 0.22;
        layerMesh.position.y = -(l / layerCount) * depth * 0.15;
      }
      extrusionLayers.push(layerMesh);
    }
  }

  return { geometry, hitGeometry, material, texture, extrusionLayers };
}

/**
 * Generates a subtle radial contact shadow plane geometry? No, helper to compute
 * perceived relative luminance (0..1) of a hex color for adaptive grid contrast.
 */
export function getHexLuminance(hex: string): number {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
