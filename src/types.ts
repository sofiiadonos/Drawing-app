/**
 * @file types.ts
 * Type definitions for 3D RAWING application.
 */

import * as THREE from 'three';

export type ToolType =
  | 'select'
  | 'move'
  | 'rotate'
  | 'pen'
  | 'shape'
  | 'text'
  | 'eraser'
  | 'pan'
  | 'navigate';

export type BrushProfile =
  | 'tapered'
  | 'rounded'
  | 'flat'
  | 'ribbon'
  | 'square'
  | 'star'
  | 'twisted'
  | 'beaded';

export type ShapeType =
  | 'line'
  | 'rectangle'
  | 'circle'
  | 'polygon'
  | 'star'
  | 'cube'
  | 'sphere'
  | 'torus'
  | 'cone'
  | 'cylinder';

export type SymmetryMode = 'none' | 'x' | 'y' | 'xy';

export type ObjectKind = 'stroke' | 'shape' | 'text';

export type TextFontFamily =
  | 'Syne'
  | 'Outfit'
  | 'Plus Jakarta Sans'
  | 'JetBrains Mono'
  | 'Georgia'
  | 'Impact';

export interface TextSettings {
  content: string;
  fontFamily: TextFontFamily;
  fontSize: number; // world scale height multiplier (0.4..3.5)
  bold: boolean;
  italic: boolean;
  depth: number; // 0..0.6 pseudo-extrusion 3D depth
  align: 'left' | 'center' | 'right';
}

export type MaterialPreset =
  | 'matte'
  | 'glossy'
  | 'metallic'
  | 'glass'
  | 'cloud'
  | 'standard';

export type ColorMode = 'solid' | 'gradient';
export type GradientDirection = 'length' | 'width';

export interface GradientStop {
  id: string;
  position: number; // 0..1
  color: string; // hex
}

export interface ColorSettings {
  mode: ColorMode;
  solidColor: string;
  stops: GradientStop[];
  direction: GradientDirection;
}

export interface MaterialParams {
  roughness: number; // 0..1
  metalness: number; // 0..1
  opacity: number; // 0.05..1
  transmission: number; // 0..1 (glass)
  ior: number; // 1.0..2.5 (glass)
  thickness: number; // 0..4 (glass)
  emissive: string; // hex
  emissiveIntensity: number; // 0..3
  clearcoat: number; // 0..1
  sheen: number; // 0..1
  // Cloud volumetric sculpting controls
  cloudDensity: number; // 0.2..3.0 (noise frequency / puff detail)
  cloudPuffiness: number; // 0..1.0 (3D vertex displacement strength)
  cloudScale: number; // 0.4..3.0 (billow / texture scale)
}

export interface CustomMaterialPreset {
  id: string;
  name: string;
  basePreset: MaterialPreset;
  params: MaterialParams;
  previewUrl?: string;
}

export interface RawStrokePoint {
  position: THREE.Vector3;
  pressure: number; // 0.1..1.0
  time: number;
}

export interface StrokeData {
  id: string;
  kind: ObjectKind;
  shapeType?: ShapeType;
  shapeSize?: THREE.Vector3; // local half/full dimensions for solid 3D shapes
  textSettings?: TextSettings;
  rawPoints: RawStrokePoint[];
  points: THREE.Vector3[];
  colorSettings: ColorSettings;
  volume: number; // base radius (or shape scale factor)
  transparency: number; // 0.05..1.0
  smoothing: number; // 0..1
  profile: BrushProfile;
  materialPreset: MaterialPreset;
  materialParams: MaterialParams;
  customPresetId?: string;
  tool: 'pen' | 'shape' | 'text';
  offset: THREE.Vector3; // world translation offset for smooth moving
  mesh: THREE.Mesh;
  hitMesh: THREE.Mesh; // Invisible collision mesh for forgiving raycast picking
  highlightMesh?: THREE.Mesh; // Outer wireframe mesh when selected
  eraserHighlightMesh?: THREE.Mesh; // Highlight overlay when hovered in object-deletion mode
  boundingBox: THREE.Box3;
  textTexture?: THREE.CanvasTexture;
}

export interface StrokeProperties {
  colorSettings: ColorSettings;
  volume: number;
  transparency: number;
  smoothing: number;
  profile: BrushProfile;
  materialPreset: MaterialPreset;
  materialParams: MaterialParams;
  customPresetId?: string;
  shapeType?: ShapeType;
  shapeSize?: THREE.Vector3;
  textSettings?: TextSettings;
  rawPoints?: RawStrokePoint[];
  offset?: THREE.Vector3;
}

export type SelectedTarget = { type: 'stroke'; ids: string[] } | null;

export type ThemeMode = 'day' | 'night';

export type HistoryAction =
  | {
      type: 'add_stroke';
      stroke: StrokeData;
    }
  | {
      type: 'add_strokes';
      strokes: StrokeData[];
    }
  | {
      type: 'delete_strokes';
      strokes: StrokeData[];
    }
  | {
      type: 'move_strokes';
      strokeIds: string[];
      beforeOffsets: THREE.Vector3[];
      afterOffsets: THREE.Vector3[];
    }
  | {
      type: 'modify_strokes';
      strokeIds: string[];
      before: StrokeProperties[];
      after: StrokeProperties[];
    };
