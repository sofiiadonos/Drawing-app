/**
 * @file materials.ts
 * Material factory, editable parameter defaults, and localStorage custom presets for 3D RAWING.
 * Supports vertexColors across all presets (including Glass and Volumetric Cloud 3D) so solid
 * & gradient stroke colours render seamlessly with every physical material.
 */

import * as THREE from 'three';
import {
  CustomMaterialPreset,
  MaterialParams,
  MaterialPreset,
} from '../types';

const CUSTOM_PRESETS_STORAGE_KEY = '3d_rawing_custom_materials_v1';

/**
 * Detects software WebGL renderers (SwiftShader, llvmpipe, WARP) purely to avoid
 * expensive multi-pass transmission passes without changing scene content or logic.
 */
export const isSoftwareWebGL = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

export const MATERIAL_PRESET_META: {
  id: MaterialPreset;
  label: string;
  description: string;
}[] = [
  { id: 'matte', label: 'Mat', description: 'Finition mate douce sans reflet spéculaire' },
  { id: 'glossy', label: 'Brillant', description: 'Laqué avec vernis miroir (clearcoat)' },
  { id: 'metallic', label: 'Métal', description: 'Surface métallique réfléchissante' },
  { id: 'glass', label: 'Verre', description: 'Transparent et réfractif avec épaisseur' },
  {
    id: 'cloud',
    label: 'Nuage 3D',
    description:
      'Effet volumétrique cotonneux : gonfle et sculpte le maillage en volutes de nuage douces (réglages Gonflant, Densité et Échelle)',
  },
  { id: 'standard', label: 'Standard', description: 'Surface lisse équilibrée' },
];

const DEFAULT_PARAMS_MAP: Record<MaterialPreset, MaterialParams> = {
  matte: {
    roughness: 0.94,
    metalness: 0.0,
    opacity: 1.0,
    transmission: 0.0,
    ior: 1.45,
    thickness: 0.5,
    emissive: '#000000',
    emissiveIntensity: 0.0,
    clearcoat: 0.0,
    sheen: 0.0,
    cloudDensity: 1.2,
    cloudPuffiness: 0.0,
    cloudScale: 1.0,
  },
  glossy: {
    roughness: 0.14,
    metalness: 0.06,
    opacity: 1.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.5,
    emissive: '#000000',
    emissiveIntensity: 0.0,
    clearcoat: 0.95,
    sheen: 0.0,
    cloudDensity: 1.2,
    cloudPuffiness: 0.0,
    cloudScale: 1.0,
  },
  metallic: {
    roughness: 0.18,
    metalness: 0.94,
    opacity: 1.0,
    transmission: 0.0,
    ior: 1.5,
    thickness: 0.5,
    emissive: '#000000',
    emissiveIntensity: 0.0,
    clearcoat: 0.25,
    sheen: 0.0,
    cloudDensity: 1.2,
    cloudPuffiness: 0.0,
    cloudScale: 1.0,
  },
  glass: {
    roughness: 0.06,
    metalness: 0.02,
    opacity: 0.92,
    transmission: 0.9,
    ior: 1.52,
    thickness: 1.2,
    emissive: '#000000',
    emissiveIntensity: 0.0,
    clearcoat: 1.0,
    sheen: 0.0,
    cloudDensity: 1.2,
    cloudPuffiness: 0.0,
    cloudScale: 1.0,
  },
  cloud: {
    roughness: 0.96,
    metalness: 0.0,
    opacity: 0.92,
    transmission: 0.08,
    ior: 1.33,
    thickness: 0.8,
    emissive: '#ffffff',
    emissiveIntensity: 0.08,
    clearcoat: 0.0,
    sheen: 1.0,
    cloudDensity: 1.35,
    cloudPuffiness: 0.58,
    cloudScale: 1.0,
  },
  standard: {
    roughness: 0.42,
    metalness: 0.18,
    opacity: 1.0,
    transmission: 0.0,
    ior: 1.45,
    thickness: 0.5,
    emissive: '#000000',
    emissiveIntensity: 0.0,
    clearcoat: 0.1,
    sheen: 0.0,
    cloudDensity: 1.2,
    cloudPuffiness: 0.0,
    cloudScale: 1.0,
  },
};

export function getPresetDefaultParams(preset: MaterialPreset): MaterialParams {
  const base = DEFAULT_PARAMS_MAP[preset] || DEFAULT_PARAMS_MAP.standard;
  return { ...base };
}

export function normalizeMaterialParams(
  partial: Partial<MaterialParams>,
  preset: MaterialPreset
): MaterialParams {
  const def = getPresetDefaultParams(preset);
  return {
    roughness: partial.roughness ?? def.roughness,
    metalness: partial.metalness ?? def.metalness,
    opacity: partial.opacity ?? def.opacity,
    transmission: partial.transmission ?? def.transmission,
    ior: partial.ior ?? def.ior,
    thickness: partial.thickness ?? def.thickness,
    emissive: partial.emissive ?? def.emissive,
    emissiveIntensity: partial.emissiveIntensity ?? def.emissiveIntensity,
    clearcoat: partial.clearcoat ?? def.clearcoat,
    sheen: partial.sheen ?? def.sheen,
    cloudDensity: partial.cloudDensity ?? def.cloudDensity,
    cloudPuffiness: partial.cloudPuffiness ?? def.cloudPuffiness,
    cloudScale: partial.cloudScale ?? def.cloudScale,
  };
}

export function cloneMaterialParams(params: MaterialParams): MaterialParams {
  return {
    roughness: params.roughness,
    metalness: params.metalness,
    opacity: params.opacity,
    transmission: params.transmission,
    ior: params.ior,
    thickness: params.thickness,
    emissive: params.emissive,
    emissiveIntensity: params.emissiveIntensity,
    clearcoat: params.clearcoat,
    sheen: params.sheen,
    cloudDensity: params.cloudDensity ?? 1.2,
    cloudPuffiness: params.cloudPuffiness ?? 0,
    cloudScale: params.cloudScale ?? 1.0,
  };
}

export function areMaterialParamsEqual(a: MaterialParams, b: MaterialParams): boolean {
  return (
    Math.abs(a.roughness - b.roughness) < 0.005 &&
    Math.abs(a.metalness - b.metalness) < 0.005 &&
    Math.abs(a.opacity - b.opacity) < 0.005 &&
    Math.abs(a.transmission - b.transmission) < 0.005 &&
    Math.abs(a.ior - b.ior) < 0.005 &&
    Math.abs(a.thickness - b.thickness) < 0.005 &&
    a.emissive.toLowerCase() === b.emissive.toLowerCase() &&
    Math.abs(a.emissiveIntensity - b.emissiveIntensity) < 0.005 &&
    Math.abs(a.clearcoat - b.clearcoat) < 0.005 &&
    Math.abs(a.sheen - b.sheen) < 0.005 &&
    Math.abs((a.cloudDensity ?? 1.2) - (b.cloudDensity ?? 1.2)) < 0.01 &&
    Math.abs((a.cloudPuffiness ?? 0) - (b.cloudPuffiness ?? 0)) < 0.01 &&
    Math.abs((a.cloudScale ?? 1.0) - (b.cloudScale ?? 1.0)) < 0.01
  );
}

/**
 * Procedural fluffy cloud bump texture for soft volumetric cloud material.
 */
let cloudTextureCanvas: HTMLCanvasElement | null = null;
const cloudTextureCache: Map<string, THREE.CanvasTexture> = new Map();

function getCloudCanvas(): HTMLCanvasElement {
  if (cloudTextureCanvas) return cloudTextureCanvas;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    // Deterministic seeded puffs so previews & exports are consistent
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 28;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const val = 140 + Math.floor((rand() - 0.35) * 95);
      grad.addColorStop(0, `rgba(${val}, ${val}, ${val}, 0.32)`);
      grad.addColorStop(1, 'rgba(128, 128, 128, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  cloudTextureCanvas = canvas;
  return canvas;
}

function getCloudNoiseTexture(density: number, scale: number): THREE.CanvasTexture {
  const rep = Math.max(1, Math.min(10, Math.round((density * 3) / Math.max(0.4, scale))));
  const key = `cloud_${rep}`;
  const cached = cloudTextureCache.get(key);
  if (cached) return cached;

  const tex = new THREE.CanvasTexture(getCloudCanvas());
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rep, rep);
  // Bump map is linear data space (NoColorSpace)
  tex.colorSpace = THREE.NoColorSpace;
  cloudTextureCache.set(key, tex);
  return tex;
}

/**
 * Creates a Three.js MeshPhysicalMaterial configured from a preset + editable MaterialParams.
 */
export function createStrokeMaterial(
  preset: MaterialPreset,
  params: MaterialParams,
  _tool: 'pen' | 'shape' | 'text' = 'pen',
  useVertexColors: boolean = true,
  fallbackSolidColor: string = '#ffffff'
): THREE.MeshPhysicalMaterial {
  const rawOpacity = Math.max(0.05, Math.min(1.0, params.opacity));
  const rawTransmission =
    preset === 'glass' || params.transmission > 0.01 ? params.transmission : 0;
  // On software WebGL, fall back cleanly to glossy translucent glass to avoid extra render passes
  const transmission = isSoftwareWebGL ? 0 : rawTransmission;
  const opacity =
    isSoftwareWebGL && rawTransmission > 0.2
      ? Math.min(rawOpacity, 0.42)
      : rawOpacity;
  const isTransparent =
    opacity < 0.99 ||
    rawTransmission > 0.01 ||
    preset === 'glass' ||
    preset === 'cloud';

  const matConfig: THREE.MeshPhysicalMaterialParameters = {
    color: useVertexColors ? new THREE.Color(0xffffff) : new THREE.Color(fallbackSolidColor),
    vertexColors: useVertexColors,
    roughness: Math.max(0.02, Math.min(1.0, params.roughness)),
    metalness: Math.max(0.0, Math.min(1.0, params.metalness)),
    transparent: isTransparent,
    opacity,
    transmission,
    ior: Math.max(1.0, Math.min(2.5, params.ior)),
    thickness: Math.max(0.0, Math.min(5.0, params.thickness)),
    emissive: new THREE.Color(params.emissive || '#000000'),
    emissiveIntensity: Math.max(0.0, Math.min(3.0, params.emissiveIntensity)),
    clearcoat: Math.max(0.0, Math.min(1.0, params.clearcoat)),
    clearcoatRoughness: 0.1,
    sheen: Math.max(0.0, Math.min(1.0, params.sheen)),
    sheenRoughness: preset === 'cloud' ? 0.85 : 0.65,
    sheenColor: new THREE.Color(0xffffff),
    depthWrite: !(rawTransmission > 0.35),
    flatShading: false,
    side: THREE.DoubleSide,
  };

  if (preset === 'cloud') {
    const density = params.cloudDensity ?? 1.35;
    const puff = params.cloudPuffiness ?? 0.58;
    const scale = params.cloudScale ?? 1.0;
    matConfig.bumpMap = getCloudNoiseTexture(density, scale);
    matConfig.bumpScale = 0.06 + puff * 0.22;
  }

  return new THREE.MeshPhysicalMaterial(matConfig);
}

/**
 * Creates a full PBR MeshPhysicalMaterial for 3D Text so text shares every material property
 * with strokes (Mat, Brillant, Métal, Verre, Nuage 3D, Standard, roughness, metalness, opacity,
 * clearcoat, sheen, emissive, glass optics, and cloud bump texture).
 */
export function createTextMaterial(
  preset: MaterialPreset,
  params: MaterialParams,
  texture: THREE.CanvasTexture,
  tintHex?: string
): THREE.MeshPhysicalMaterial {
  const rawOpacity = Math.max(0.05, Math.min(1.0, params.opacity));
  const rawTransmission =
    preset === 'glass' || params.transmission > 0.01 ? params.transmission : 0;
  const transmission = isSoftwareWebGL ? 0 : rawTransmission;
  const opacity =
    isSoftwareWebGL && rawTransmission > 0.2
      ? Math.min(rawOpacity, 0.48)
      : rawOpacity;

  const isAlphaCutout = opacity >= 0.98 && rawTransmission <= 0.02 && preset !== 'glass';

  const matConfig: THREE.MeshPhysicalMaterialParameters = {
    map: texture,
    color: tintHex ? new THREE.Color(tintHex) : new THREE.Color(0xffffff),
    roughness: Math.max(0.02, Math.min(1.0, params.roughness)),
    metalness: Math.max(0.0, Math.min(1.0, params.metalness)),
    transparent: true,
    opacity,
    alphaTest: isAlphaCutout ? 0.16 : 0.04,
    transmission,
    ior: Math.max(1.0, Math.min(2.5, params.ior)),
    thickness: Math.max(0.0, Math.min(5.0, params.thickness)),
    emissive: new THREE.Color(params.emissive || '#000000'),
    emissiveIntensity: Math.max(0.0, Math.min(3.0, params.emissiveIntensity)),
    clearcoat: Math.max(0.0, Math.min(1.0, params.clearcoat)),
    clearcoatRoughness: 0.1,
    sheen: Math.max(0.0, Math.min(1.0, params.sheen)),
    sheenRoughness: preset === 'cloud' ? 0.85 : 0.65,
    sheenColor: new THREE.Color(0xffffff),
    depthWrite: !(rawTransmission > 0.35),
    side: THREE.DoubleSide,
  };

  if (preset === 'cloud') {
    const density = params.cloudDensity ?? 1.35;
    const puff = params.cloudPuffiness ?? 0.58;
    const scale = params.cloudScale ?? 1.0;
    matConfig.bumpMap = getCloudNoiseTexture(density, scale);
    matConfig.bumpScale = 0.06 + puff * 0.22;
  }

  return new THREE.MeshPhysicalMaterial(matConfig);
}

/**
 * Material for the invisible hit test mesh (used for generous raycasting clicks).
 */
export function createHitMaterial(): THREE.Material {
  return new THREE.MeshBasicMaterial({
    visible: false,
    wireframe: false,
  });
}

/**
 * Outline overlay material for selected strokes.
 */
export function createHighlightMaterial(theme: 'day' | 'night' = 'day'): THREE.Material {
  return new THREE.MeshBasicMaterial({
    color: theme === 'night' ? 0xffffff : 0x2563eb,
    wireframe: true,
    transparent: true,
    opacity: theme === 'night' ? 0.42 : 0.28,
    side: THREE.DoubleSide,
    depthTest: true,
  });
}

/**
 * Glowing highlight overlay material when hovering a stroke with the Eraser tool.
 */
export function createEraserHighlightMaterial(): THREE.Material {
  return new THREE.MeshBasicMaterial({
    color: 0xef4444,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
}

// -------------------------------------------------------------
// Custom Material Presets Persistence (localStorage)
// -------------------------------------------------------------

export function loadCustomPresets(): CustomMaterialPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      params: normalizeMaterialParams(item.params || {}, item.basePreset || 'standard'),
    }));
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: CustomMaterialPreset[]): void {
  try {
    const serializable = presets.map(({ previewUrl: _omit, ...rest }) => rest);
    localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage quota errors
  }
}
