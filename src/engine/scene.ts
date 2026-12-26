/**
 * @file scene.ts
 * Main Three.js Scene Manager for 3D RAWING.
 * Handles:
 *  - Renderer with software-WebGL guard, independent custom background color, Day/Night lighting, and Preview mode
 *  - Live incremental stroke drawing (ActiveStrokeBuilder) with pointer pressure & velocity dynamics
 *  - Preset 2D contour & 3D solid shapes with real-time drag-to-size preview
 *  - Editable 3D Text objects with high-res SRGB CanvasTexture & optional layered 3D depth
 *  - Smooth drag-to-move for strokes, shapes, and text with clear Box3 selection bounds & corner handles
 *  - Live Symmetry / Mirror drawing (X, Y, XY) + Flip H/V & Duplicate actions (batched undo/redo)
 *  - Volumetric Cloud 3D vertex displacement & live PBR material/gradient editing
 *  - Full-color PNG (custom bg or transparent), Wavefront OBJ (per-vertex RGB), and binary GLB export
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  StrokeData,
  StrokeProperties,
  BrushProfile,
  MaterialPreset,
  MaterialParams,
  ColorSettings,
  RawStrokePoint,
  ToolType,
  SelectedTarget,
  ThemeMode,
  ShapeType,
  SymmetryMode,
  TextSettings,
} from '../types';
import {
  ActiveStrokeBuilder,
  buildStrokeGeometryFromData,
  updateStrokeGeometryColors,
} from './strokeGeometry';
import {
  buildSolidShapeGeometry,
  buildTextMeshResources,
  generateShapeRawPoints,
  getHexLuminance,
  isSolidShapeType,
  mirrorRawPoints,
} from './shapeAndText';
import {
  createStrokeMaterial,
  createHitMaterial,
  createHighlightMaterial,
  createEraserHighlightMaterial,
  getPresetDefaultParams,
  cloneMaterialParams,
  isSoftwareWebGL,
} from './materials';
import { cloneColorSettings, createDefaultColorSettings } from '../utils/color';
import { HistoryManager } from './history';

export interface SceneCallbacks {
  onTargetChange: (target: SelectedTarget) => void;
  onStrokeCountChange: (count: number) => void;
  onToolChange?: (tool: ToolType) => void;
  onPreviewChange?: (isPreview: boolean) => void;
}

const DEFAULT_TEXT_SETTINGS: TextSettings = {
  content: '3D RAWING',
  fontFamily: 'Syne',
  fontSize: 1.15,
  bold: true,
  italic: false,
  depth: 0.14,
  align: 'center',
};

export class SceneEngine {
  public container: HTMLElement;
  public canvas: HTMLCanvasElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public controls: OrbitControls;

  // Automated Studio & Theme Lighting
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  public currentTheme: ThemeMode = 'day';
  public backgroundColor: string = '#ffffff';
  public isPreviewMode: boolean = false;

  // Drawing groups & helpers
  private strokesGroup: THREE.Group;
  private helpersGroup: THREE.Group;
  private depthPlaneHelper: THREE.GridHelper;
  private symmetryLinesGroup: THREE.Group;
  private selectionBoundsGroup: THREE.Group;
  private selectionBoxHelper: THREE.Box3Helper | null = null;
  private selectionCornerDots: THREE.Mesh[] = [];
  private currentDrawingDepth: number = 0;

  // Active objects & selection state
  private strokes: Map<string, StrokeData> = new Map();
  private selectedStrokeIds: Set<string> = new Set();
  private hoveredEraserStrokeId: string | null = null;

  // Active tool & Current drawing settings
  public activeTool: ToolType = 'select';
  public activeShapeType: ShapeType = 'cube';
  public symmetryMode: SymmetryMode = 'none';
  private prevToolBeforeNav: ToolType = 'select';
  public currentProfile: BrushProfile = 'tapered';
  public currentMaterialPreset: MaterialPreset = 'standard';
  public currentMaterialParams: MaterialParams = getPresetDefaultParams('standard');
  public currentCustomPresetId?: string;
  public currentColorSettings: ColorSettings = createDefaultColorSettings('#3b82f6');
  public currentVolume: number = 0.22;
  public currentTransparency: number = 1.0;
  public currentSmoothing: number = 0.45;

  // Freehand drawing in progress
  private isDrawing: boolean = false;
  private rawPointsBuffer: RawStrokePoint[] = [];
  private activeBuilder: ActiveStrokeBuilder | null = null;
  private activeTempMesh: THREE.Mesh | null = null;
  private lastSmoothedPressure: number = 0.8;

  // Shape drawing in progress
  private isDrawingShape: boolean = false;
  private shapeStartPoint: THREE.Vector3 | null = null;
  private shapePreviewMesh: THREE.Mesh | null = null;

  // Smooth object drag-to-move state
  private isDraggingObjects: boolean = false;
  private dragPlane: THREE.Plane = new THREE.Plane();
  private dragStartWorld: THREE.Vector3 = new THREE.Vector3();
  private dragHasMoved: boolean = false;
  private dragTargetIds: string[] = [];
  private dragBeforeOffsets: Map<string, THREE.Vector3> = new Map();

  // Smooth object drag-to-rotate state
  private isRotatingObjects: boolean = false;
  private rotateStartMouse: { x: number; y: number } = { x: 0, y: 0 };
  private rotatePivotWorld: THREE.Vector3 = new THREE.Vector3();
  private rotateTargetIds: string[] = [];
  private rotateBeforeProps: StrokeProperties[] = [];
  private rotateBeforeRawPoints: Map<string, RawStrokePoint[]> = new Map();
  private rotateHasMoved: boolean = false;

  // Eraser drag batching
  private isErasing: boolean = false;
  private erasedBatch: StrokeData[] = [];

  // Raycasting & Interaction
  private raycaster: THREE.Raycaster;
  private pointerPos: THREE.Vector2 = new THREE.Vector2();
  private historyManager: HistoryManager;
  private callbacks: SceneCallbacks;
  private maxAnisotropy: number = 1;

  // Bound event listeners for clean disposal
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  private animationFrameId: number = 0;
  private isDisposed: boolean = false;

  // Smooth camera transition for Axe X / Y / Z viewpoints
  private cameraTransition: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startTime: number;
    duration: number;
  } | null = null;
  private lastAxisView: { axis: 'x' | 'y' | 'z'; sign: 1 | -1 } | null = null;

  constructor(
    container: HTMLElement,
    historyManager: HistoryManager,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.historyManager = historyManager;
    this.callbacks = callbacks;

    // Canvas & Renderer setup
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isSoftwareWebGL,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setClearColor(new THREE.Color(this.backgroundColor), 1.0);
    this.renderer.setPixelRatio(
      isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !isSoftwareWebGL;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);

    // Scene
    this.scene = new THREE.Scene();

    // Studio Environment map using RoomEnvironment for realistic metallic/glass reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Camera
    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 800;
    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    this.camera.position.set(0, 0, 15.5);

    // Orbit Controls (Right-click anytime, Left-click in Navigate/Preview mode)
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = !isSoftwareWebGL;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.target.set(0, 0, 0);
    this.controls.mouseButtons = {
      LEFT: -1 as any,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.addEventListener('start', () => {
      this.cameraTransition = null;
    });

    // Ambient, Hemisphere, Key & Rim Fill Studio Lights
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.54);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xdfe7f6, 0.48);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffaf2, 1.35);
    this.keyLight.position.set(6.5, 7.0, 6.0);
    this.keyLight.target.position.set(0, 0, 0);
    this.keyLight.castShadow = !isSoftwareWebGL;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.mapSize.width = 1024;
    this.keyLight.shadow.mapSize.height = 1024;
    this.keyLight.shadow.camera.left = -14;
    this.keyLight.shadow.camera.right = 14;
    this.keyLight.shadow.camera.top = 14;
    this.keyLight.shadow.camera.bottom = -14;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.fillLight = new THREE.DirectionalLight(0xe0efff, 0.5);
    this.fillLight.position.set(-6, -4, -5);
    this.scene.add(this.fillLight);

    // Groups
    this.strokesGroup = new THREE.Group();
    this.scene.add(this.strokesGroup);

    this.helpersGroup = new THREE.Group();
    this.scene.add(this.helpersGroup);

    // Subtle 3D Depth Plane Helper Grid
    this.depthPlaneHelper = new THREE.GridHelper(28, 28, 0xd4d4d4, 0xeeeeee);
    this.depthPlaneHelper.rotation.x = Math.PI / 2;
    this.depthPlaneHelper.position.set(0, 0, this.currentDrawingDepth);
    this.helpersGroup.add(this.depthPlaneHelper);

    // Live Symmetry axis guide lines
    this.symmetryLinesGroup = new THREE.Group();
    this.helpersGroup.add(this.symmetryLinesGroup);

    // Selection Bounding Box + corner handles group
    this.selectionBoundsGroup = new THREE.Group();
    this.helpersGroup.add(this.selectionBoundsGroup);

    // Raycaster
    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Line = { threshold: 0.25 };

    // Bind events
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerUp = this.onPointerUp.bind(this);
    this.boundWheel = this.onWheel.bind(this);
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundContextLost = (e: Event) => e.preventDefault();
    this.boundContextRestored = () => this.renderer.render(this.scene, this.camera);
    this.bindEvents();

    this.updateToolInteraction();
    this.handleResize();
    this.animate();
  }

  // -------------------------------------------------------------
  // Theme (Day / Night Mode), Background Color & Preview Mode
  // -------------------------------------------------------------

  public setTheme(theme: ThemeMode) {
    this.currentTheme = theme;

    if (theme === 'night') {
      this.ambientLight.color.set(0x3a4568);
      this.ambientLight.intensity = 0.42;
      this.hemiLight.color.set(0x28324d);
      this.hemiLight.groundColor.set(0x0a0c10);
      this.hemiLight.intensity = 0.36;
      this.keyLight.color.set(0xe2e8f0);
      this.keyLight.intensity = 1.28;
      this.fillLight.intensity = 0.58;
      this.fillLight.color.set(0x38bdf8);
    } else {
      this.ambientLight.color.set(0xffffff);
      this.ambientLight.intensity = 0.54;
      this.hemiLight.color.set(0xffffff);
      this.hemiLight.groundColor.set(0xdfe7f6);
      this.hemiLight.intensity = 0.48;
      this.keyLight.color.set(0xfffaf2);
      this.keyLight.intensity = 1.35;
      this.fillLight.intensity = 0.5;
      this.fillLight.color.set(0xe0efff);
    }

    this.refreshGridAndHighlightContrast();
  }

  public setBackgroundColor(hex: string) {
    this.backgroundColor = hex;
    this.renderer.setClearColor(new THREE.Color(hex), 1.0);
    this.refreshGridAndHighlightContrast();
  }

  private refreshGridAndHighlightContrast() {
    const lum = getHexLuminance(this.backgroundColor);
    const isDarkBg = lum < 0.38;

    if (isDarkBg) {
      this.rebuildGridHelper(0x3a4052, 0x222634);
    } else if (lum < 0.78) {
      this.rebuildGridHelper(0x94a3b8, 0xcbd5e1);
    } else {
      this.rebuildGridHelper(0xd4d4d4, 0xf0f0f0);
    }

    this.strokes.forEach((s) => {
      if (s.highlightMesh) {
        (s.highlightMesh.material as THREE.MeshBasicMaterial).color.set(
          isDarkBg ? 0xffffff : 0x2563eb
        );
      }
    });

    this.rebuildSymmetryGuides();
    this.updateSelectionBoundsHelper();
  }

  private rebuildGridHelper(c1: number, c2: number) {
    this.helpersGroup.remove(this.depthPlaneHelper);
    this.depthPlaneHelper.geometry.dispose();
    (this.depthPlaneHelper.material as THREE.Material).dispose();
    this.depthPlaneHelper = new THREE.GridHelper(28, 28, c1, c2);
    this.depthPlaneHelper.rotation.x = Math.PI / 2;
    this.depthPlaneHelper.position.set(0, 0, this.currentDrawingDepth);
    this.helpersGroup.add(this.depthPlaneHelper);
  }

  public setSymmetryMode(mode: SymmetryMode) {
    this.symmetryMode = mode;
    this.rebuildSymmetryGuides();
  }

  private rebuildSymmetryGuides() {
    while (this.symmetryLinesGroup.children.length > 0) {
      const child = this.symmetryLinesGroup.children[0] as THREE.Line;
      this.symmetryLinesGroup.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }

    if (this.symmetryMode === 'none') return;

    const lineMatX = new THREE.LineBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.65,
    });
    const lineMatY = new THREE.LineBasicMaterial({
      color: 0xec4899,
      transparent: true,
      opacity: 0.65,
    });

    if (this.symmetryMode === 'x' || this.symmetryMode === 'xy') {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -14, this.currentDrawingDepth + 0.02),
        new THREE.Vector3(0, 14, this.currentDrawingDepth + 0.02),
      ]);
      this.symmetryLinesGroup.add(new THREE.Line(geo, lineMatX));
    }

    if (this.symmetryMode === 'y' || this.symmetryMode === 'xy') {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-14, 0, this.currentDrawingDepth + 0.02),
        new THREE.Vector3(14, 0, this.currentDrawingDepth + 0.02),
      ]);
      this.symmetryLinesGroup.add(new THREE.Line(geo, lineMatY));
    }
  }

  public setPreviewMode(enabled: boolean) {
    this.isPreviewMode = enabled;
    this.helpersGroup.visible = !enabled;
    this.clearEraserHover();

    this.strokes.forEach((s) => {
      if (s.highlightMesh) {
        s.highlightMesh.visible = !enabled;
      }
    });

    this.updateToolInteraction();
  }

  // -------------------------------------------------------------
  // Selection Bounding Box & Corner Handles
  // -------------------------------------------------------------

  private updateSelectionBoundsHelper() {
    if (this.selectionBoxHelper) {
      this.selectionBoundsGroup.remove(this.selectionBoxHelper);
      this.selectionBoxHelper.geometry.dispose();
      (this.selectionBoxHelper.material as THREE.Material).dispose();
      this.selectionBoxHelper = null;
    }

    for (const dot of this.selectionCornerDots) {
      this.selectionBoundsGroup.remove(dot);
      dot.geometry.dispose();
      (dot.material as THREE.Material).dispose();
    }
    this.selectionCornerDots = [];

    if (this.selectedStrokeIds.size === 0) return;

    const combinedBox = new THREE.Box3();
    let hasValid = false;
    this.selectedStrokeIds.forEach((id) => {
      const s = this.strokes.get(id);
      if (s) {
        s.boundingBox.setFromObject(s.mesh);
        if (!s.boundingBox.isEmpty()) {
          combinedBox.union(s.boundingBox);
          hasValid = true;
        }
      }
    });

    if (!hasValid) return;
    combinedBox.expandByScalar(0.12);

    const lum = getHexLuminance(this.backgroundColor);
    const accent = lum < 0.38 ? 0x60a5fa : 0x2563eb;

    this.selectionBoxHelper = new THREE.Box3Helper(combinedBox, new THREE.Color(accent));
    const mat = this.selectionBoxHelper.material as THREE.LineBasicMaterial;
    mat.transparent = true;
    mat.opacity = 0.72;
    this.selectionBoundsGroup.add(this.selectionBoxHelper);

    // Subtle crisp corner handle dots (8 corners of bounding box)
    const min = combinedBox.min;
    const max = combinedBox.max;
    const corners = [
      new THREE.Vector3(min.x, min.y, min.z),
      new THREE.Vector3(max.x, min.y, min.z),
      new THREE.Vector3(min.x, max.y, min.z),
      new THREE.Vector3(max.x, max.y, min.z),
      new THREE.Vector3(min.x, min.y, max.z),
      new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(min.x, max.y, max.z),
      new THREE.Vector3(max.x, max.y, max.z),
    ];

    const dotGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: accent });
    for (const c of corners) {
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(c);
      this.selectionBoundsGroup.add(dot);
      this.selectionCornerDots.push(dot);
    }
  }

  // -------------------------------------------------------------
  // Tool & Pointer Event Handling
  // -------------------------------------------------------------

  public setTool(tool: ToolType) {
    this.activeTool = tool;
    if (tool !== 'eraser') {
      this.clearEraserHover();
    }
    this.updateToolInteraction();
  }

  public setShapeType(shapeType: ShapeType) {
    this.activeShapeType = shapeType;
  }

  private updateToolInteraction() {
    if (this.isPreviewMode) {
      this.controls.enabled = true;
      this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      this.canvas.style.cursor = 'grab';
      return;
    }

    if (this.activeTool === 'navigate') {
      this.controls.enabled = true;
      this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      this.canvas.style.cursor = 'grab';
    } else if (this.activeTool === 'pan') {
      this.controls.enabled = true;
      this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
      this.controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
      this.canvas.style.cursor = 'grab';
    } else {
      this.controls.enabled = true;
      this.controls.mouseButtons.LEFT = -1 as any;
      this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
      this.controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;

      if (this.activeTool === 'select') {
        this.canvas.style.cursor = 'default';
      } else if (this.activeTool === 'move' || this.activeTool === 'rotate') {
        this.canvas.style.cursor = 'grab';
      } else if (this.activeTool === 'text') {
        this.canvas.style.cursor = 'text';
      } else {
        this.canvas.style.cursor = 'crosshair';
      }
    }
  }

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    this.canvas.addEventListener('wheel', this.boundWheel, { passive: false });
    window.addEventListener('keydown', this.boundKeyDown);
    this.canvas.addEventListener('webglcontextlost', this.boundContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.boundContextRestored);
  }

  private getNormalizedPointer(e: PointerEvent): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return new THREE.Vector2(x, y);
  }

  private get3DPointOnDrawPlane(ndc: THREE.Vector2): THREE.Vector3 | null {
    this.raycaster.setFromCamera(ndc, this.camera);
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);

    const planeNormal = camDir.clone().negate();
    const planePoint = new THREE.Vector3(0, 0, this.currentDrawingDepth);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, planePoint);

    const hitPoint = new THREE.Vector3();
    const intersect = this.raycaster.ray.intersectPlane(plane, hitPoint);
    return intersect ? hitPoint : null;
  }

  private getCameraAxes(): { right: THREE.Vector3; up: THREE.Vector3; normal: THREE.Vector3 } {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion).normalize();
    return { right, up, normal };
  }

  public hitTestStrokes(ndc: THREE.Vector2): { stroke: StrokeData; point: THREE.Vector3 } | null {
    this.raycaster.setFromCamera(ndc, this.camera);
    const hitMeshes: THREE.Object3D[] = [];
    const hitMap: Map<THREE.Object3D, StrokeData> = new Map();

    this.strokes.forEach((stroke) => {
      hitMeshes.push(stroke.hitMesh);
      hitMap.set(stroke.hitMesh, stroke);
    });

    const intersects = this.raycaster.intersectObjects(hitMeshes, false);
    if (intersects.length > 0) {
      const s = hitMap.get(intersects[0].object);
      if (s) {
        return { stroke: s, point: intersects[0].point.clone() };
      }
    }
    return null;
  }

  // -------------------------------------------------------------
  // Eraser Hover Highlight & Single/Drag Erase
  // -------------------------------------------------------------

  private setEraserHover(stroke: StrokeData | null) {
    const nextId = stroke ? stroke.id : null;
    if (this.hoveredEraserStrokeId === nextId) return;

    this.clearEraserHover();

    if (stroke) {
      this.hoveredEraserStrokeId = stroke.id;
      const hoverMat = createEraserHighlightMaterial();
      stroke.eraserHighlightMesh = new THREE.Mesh(stroke.mesh.geometry, hoverMat);
      stroke.eraserHighlightMesh.position.copy(stroke.offset);
      stroke.eraserHighlightMesh.scale.multiplyScalar(1.045);
      this.strokesGroup.add(stroke.eraserHighlightMesh);
    }
  }

  private clearEraserHover() {
    if (!this.hoveredEraserStrokeId) return;
    const prev = this.strokes.get(this.hoveredEraserStrokeId);
    if (prev && prev.eraserHighlightMesh) {
      this.strokesGroup.remove(prev.eraserHighlightMesh);
      (prev.eraserHighlightMesh.material as THREE.Material).dispose();
      prev.eraserHighlightMesh = undefined;
    }
    this.hoveredEraserStrokeId = null;
  }

  private eraseStrokeInBatch(stroke: StrokeData) {
    this.clearEraserHover();
    this.deselectStroke(stroke.id, false);
    this.strokesGroup.remove(stroke.mesh);
    this.strokesGroup.remove(stroke.hitMesh);
    if (stroke.highlightMesh) {
      this.strokesGroup.remove(stroke.highlightMesh);
    }
    this.strokes.delete(stroke.id);
    this.erasedBatch.push(stroke);
    this.callbacks.onStrokeCountChange(this.strokes.size);
    this.updateSelectionBoundsHelper();

    if (this.selectedStrokeIds.size > 0) {
      this.callbacks.onTargetChange({
        type: 'stroke',
        ids: Array.from(this.selectedStrokeIds),
      });
    } else {
      this.callbacks.onTargetChange(null);
    }
  }

  private computePointerPressure(
    e: PointerEvent,
    prevPt?: RawStrokePoint,
    newPos?: THREE.Vector3
  ): number {
    if (e.pointerType === 'pen' && e.pressure > 0) {
      const target = Math.max(0.15, Math.min(1.0, e.pressure));
      this.lastSmoothedPressure = this.lastSmoothedPressure * 0.55 + target * 0.45;
      return this.lastSmoothedPressure;
    }

    if (prevPt && newPos) {
      const dt = Math.max(4, performance.now() - prevPt.time) / 1000;
      const dist = prevPt.position.distanceTo(newPos);
      const speed = dist / dt;
      const target = Math.max(0.28, Math.min(1.0, 1.0 - speed * 0.028));
      this.lastSmoothedPressure = this.lastSmoothedPressure * 0.78 + target * 0.22;
      return this.lastSmoothedPressure;
    }

    this.lastSmoothedPressure = 0.82;
    return 0.82;
  }

  // -------------------------------------------------------------
  // Pointer Down / Move / Up
  // -------------------------------------------------------------

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;

    const ndc = this.getNormalizedPointer(e);
    this.pointerPos.copy(ndc);

    if (
      this.isPreviewMode ||
      this.activeTool === 'navigate' ||
      this.activeTool === 'pan'
    ) {
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    // 1. Eraser tool
    if (this.activeTool === 'eraser') {
      this.isErasing = true;
      this.erasedBatch = [];
      const hit = this.hitTestStrokes(ndc);
      if (hit) {
        this.eraseStrokeInBatch(hit.stroke);
      }
      return;
    }

    // 2. Text tool: click anywhere to place editable 3D text
    if (this.activeTool === 'text') {
      const hit = this.hitTestStrokes(ndc);
      if (hit && hit.stroke.kind === 'text') {
        this.selectStroke(hit.stroke.id, e.shiftKey);
        this.startDraggingSelection(ndc, hit.point);
        return;
      }
      const pt3d = this.get3DPointOnDrawPlane(ndc);
      if (!pt3d) return;
      const created = this.createTextObjectWithSymmetry(
        pt3d,
        { ...DEFAULT_TEXT_SETTINGS },
        {
          colorSettings: cloneColorSettings(this.currentColorSettings),
          volume: this.currentVolume,
          transparency: this.currentTransparency,
          smoothing: this.currentSmoothing,
          profile: this.currentProfile,
          materialPreset: this.currentMaterialPreset,
          materialParams: cloneMaterialParams(this.currentMaterialParams),
          customPresetId: this.currentCustomPresetId,
        }
      );
      if (created.length > 0) {
        this.clearSelection(false);
        this.selectStroke(created[0].id, false);
      }
      return;
    }

    // 3. Shape tool: click & drag to size any preset shape
    if (this.activeTool === 'shape') {
      const pt3d = this.get3DPointOnDrawPlane(ndc);
      if (!pt3d) return;
      this.isDrawingShape = true;
      this.shapeStartPoint = pt3d.clone();
      this.controls.enabled = false;
      return;
    }

    // 4. Select or Move mode: hit existing object -> select AND initiate smooth drag-to-move
    const hit = this.hitTestStrokes(ndc);
    if (this.activeTool === 'select' || this.activeTool === 'move') {
      if (hit) {
        if (e.shiftKey) {
          if (this.selectedStrokeIds.has(hit.stroke.id)) {
            this.deselectStroke(hit.stroke.id);
            return;
          } else {
            this.selectStroke(hit.stroke.id, true);
          }
        } else if (!this.selectedStrokeIds.has(hit.stroke.id)) {
          this.selectStroke(hit.stroke.id, false);
        }
        this.startDraggingSelection(ndc, hit.point);
      } else if (!e.shiftKey && this.selectedStrokeIds.size > 0) {
        this.clearSelection(true);
      }
      return;
    }

    // 4b. Rotate mode: hit existing object -> select AND initiate smooth 3D drag-to-rotate
    if (this.activeTool === 'rotate') {
      if (hit) {
        if (e.shiftKey) {
          if (this.selectedStrokeIds.has(hit.stroke.id)) {
            this.deselectStroke(hit.stroke.id);
            return;
          } else {
            this.selectStroke(hit.stroke.id, true);
          }
        } else if (!this.selectedStrokeIds.has(hit.stroke.id)) {
          this.selectStroke(hit.stroke.id, false);
        }
        this.startRotatingSelection(e);
      } else if (!e.shiftKey && this.selectedStrokeIds.size > 0) {
        this.clearSelection(true);
      }
      return;
    }

    // 5. Pen tool: clicking an existing stroke selects + allows move; empty starts drawing
    if (hit && this.activeTool === 'pen') {
      if (e.shiftKey) {
        if (this.selectedStrokeIds.has(hit.stroke.id)) {
          this.deselectStroke(hit.stroke.id);
        } else {
          this.selectStroke(hit.stroke.id, true);
        }
      } else {
        this.selectStroke(hit.stroke.id, false);
      }
      return;
    }

    if (this.selectedStrokeIds.size > 0 && !e.shiftKey) {
      this.clearSelection(true);
    }

    const pt3d = this.get3DPointOnDrawPlane(ndc);
    if (!pt3d) return;

    this.isDrawing = true;
    const initPressure = this.computePointerPressure(e);
    const firstRaw: RawStrokePoint = {
      position: pt3d.clone(),
      pressure: initPressure,
      time: performance.now(),
    };
    this.rawPointsBuffer = [firstRaw];

    this.activeBuilder = new ActiveStrokeBuilder(
      firstRaw,
      this.currentVolume,
      this.currentProfile,
      this.currentColorSettings
    );

    const previewMat = createStrokeMaterial(
      this.currentMaterialPreset,
      this.currentMaterialParams,
      'pen',
      true
    );

    this.activeTempMesh = new THREE.Mesh(this.activeBuilder.geometry, previewMat);
    this.activeTempMesh.frustumCulled = false;
    this.strokesGroup.add(this.activeTempMesh);
  }

  private startDraggingSelection(ndc: THREE.Vector2, hitWorldPoint: THREE.Vector3) {
    if (this.selectedStrokeIds.size === 0) return;

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    this.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hitWorldPoint);

    this.raycaster.setFromCamera(ndc, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragStartWorld)) {
      this.dragStartWorld.copy(hitWorldPoint);
    }

    this.isDraggingObjects = true;
    this.dragHasMoved = false;
    this.dragTargetIds = Array.from(this.selectedStrokeIds);
    this.dragBeforeOffsets.clear();

    for (const id of this.dragTargetIds) {
      const s = this.strokes.get(id);
      if (s) {
        this.dragBeforeOffsets.set(id, s.offset.clone());
      }
    }

    this.controls.enabled = false;
    this.canvas.style.cursor = 'grabbing';
  }

  private startRotatingSelection(e: PointerEvent) {
    if (this.selectedStrokeIds.size === 0) return;

    const selected = this.getSelectedStrokes();
    if (selected.length === 0) return;

    const combined = new THREE.Box3();
    selected.forEach((s) => combined.union(s.boundingBox));
    combined.getCenter(this.rotatePivotWorld);

    this.rotateStartMouse = { x: e.clientX, y: e.clientY };
    this.rotateTargetIds = selected.map((s) => s.id);
    this.rotateBeforeProps = this.snapshotStrokeProperties(this.rotateTargetIds);
    this.rotateBeforeRawPoints.clear();
    this.rotateHasMoved = false;

    for (const s of selected) {
      this.rotateBeforeRawPoints.set(
        s.id,
        s.rawPoints.map((p) => ({
          ...p,
          position: p.position.clone(),
        }))
      );
    }

    this.isRotatingObjects = true;
    this.controls.enabled = false;
    this.canvas.style.cursor = 'grabbing';
  }

  private onPointerMove(e: PointerEvent) {
    const ndc = this.getNormalizedPointer(e);
    this.pointerPos.copy(ndc);

    // 1. Smooth drag-to-move selected strokes / shapes / text
    if (this.isDraggingObjects) {
      this.raycaster.setFromCamera(ndc, this.camera);
      const currWorld = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.dragPlane, currWorld)) {
        const delta = new THREE.Vector3().subVectors(currWorld, this.dragStartWorld);
        if (delta.lengthSq() > 0.0004) {
          this.dragHasMoved = true;
        }
        for (const id of this.dragTargetIds) {
          const s = this.strokes.get(id);
          const before = this.dragBeforeOffsets.get(id);
          if (s && before) {
            const nextOffset = before.clone().add(delta);
            this.applyObjectOffset(s, nextOffset);
          }
        }
        this.updateSelectionBoundsHelper();
      }
      return;
    }

    // 1b. Smooth drag-to-rotate selected strokes around shared 3D pivot
    if (this.isRotatingObjects) {
      const deltaX = e.clientX - this.rotateStartMouse.x;
      const deltaY = e.clientY - this.rotateStartMouse.y;
      if (Math.hypot(deltaX, deltaY) > 1.5) {
        this.rotateHasMoved = true;
      }

      const sensitivity = 0.01;
      const dx = deltaX * sensitivity;
      const dy = deltaY * sensitivity;

      const { right, normal } = this.getCameraAxes();
      const quat = new THREE.Quaternion();
      if (e.shiftKey) {
        // Screen-plane roll around camera view axis
        quat.setFromAxisAngle(normal, -dx);
      } else {
        const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx);
        const qX = new THREE.Quaternion().setFromAxisAngle(right, dy);
        quat.multiplyQuaternions(qY, qX);
      }

      for (const id of this.rotateTargetIds) {
        const stroke = this.strokes.get(id);
        const beforeRaw = this.rotateBeforeRawPoints.get(id);
        if (!stroke || !beforeRaw || beforeRaw.length === 0) continue;

        const localPivot = this.rotatePivotWorld.clone().sub(stroke.offset);
        const rotated: RawStrokePoint[] = beforeRaw.map((p) => ({
          ...p,
          position: p.position
            .clone()
            .sub(localPivot)
            .applyQuaternion(quat)
            .add(localPivot),
        }));
        this.updateStrokeProperties([id], { rawPoints: rotated }, false);
      }
      return;
    }

    // 2. Shape live drag preview
    if (this.isDrawingShape && this.shapeStartPoint) {
      const pt3d = this.get3DPointOnDrawPlane(ndc);
      if (!pt3d) return;
      this.updateShapePreview(this.shapeStartPoint, pt3d);
      return;
    }

    // 3. Eraser hover or drag-erasing
    if (this.activeTool === 'eraser' && !this.isPreviewMode) {
      const hit = this.hitTestStrokes(ndc);
      if (this.isErasing) {
        if (hit) {
          this.eraseStrokeInBatch(hit.stroke);
        }
        this.canvas.style.cursor = 'crosshair';
      } else {
        this.setEraserHover(hit ? hit.stroke : null);
        this.canvas.style.cursor = hit ? 'pointer' : 'crosshair';
      }
      return;
    }

    // 4. Live incremental freehand drawing
    if (this.isDrawing && this.activeBuilder) {
      const pt3d = this.get3DPointOnDrawPlane(ndc);
      if (!pt3d) return;

      const lastRaw = this.rawPointsBuffer[this.rawPointsBuffer.length - 1];
      if (lastRaw.position.distanceTo(pt3d) > 0.04) {
        const press = this.computePointerPressure(e, lastRaw, pt3d);
        const rawPt: RawStrokePoint = {
          position: pt3d.clone(),
          pressure: press,
          time: performance.now(),
        };
        this.rawPointsBuffer.push(rawPt);
        this.activeBuilder.appendPoint(rawPt);
      }
      return;
    }

    // 5. Hover cursor feedback
    if (
      !this.isPreviewMode &&
      (this.activeTool === 'select' ||
        this.activeTool === 'move' ||
        this.activeTool === 'rotate' ||
        this.activeTool === 'pen')
    ) {
      const hit = this.hitTestStrokes(ndc);
      if (hit) {
        this.canvas.style.cursor =
          this.activeTool === 'select' ||
          this.activeTool === 'move' ||
          this.activeTool === 'rotate'
            ? 'grab'
            : 'pointer';
      } else {
        this.canvas.style.cursor =
          this.activeTool === 'select' || this.activeTool === 'rotate'
            ? 'default'
            : this.activeTool === 'move'
            ? 'move'
            : 'crosshair';
      }
    }
  }

  private updateShapePreview(start: THREE.Vector3, end: THREE.Vector3) {
    if (this.shapePreviewMesh) {
      this.strokesGroup.remove(this.shapePreviewMesh);
      this.shapePreviewMesh.geometry.dispose();
      (this.shapePreviewMesh.material as THREE.Material).dispose();
      this.shapePreviewMesh = null;
    }

    const mat = createStrokeMaterial(
      this.currentMaterialPreset,
      this.currentMaterialParams,
      'shape',
      true
    );

    if (isSolidShapeType(this.activeShapeType)) {
      const center = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      const dist = Math.max(0.45, start.distanceTo(end) * 0.5);
      const size = new THREE.Vector3(dist, dist, dist);
      const geo = buildSolidShapeGeometry(
        this.activeShapeType,
        size,
        center,
        this.currentColorSettings,
        this.currentMaterialPreset,
        this.currentMaterialParams,
        false
      );
      this.shapePreviewMesh = new THREE.Mesh(geo, mat);
    } else {
      const { right, up } = this.getCameraAxes();
      const rawPts = generateShapeRawPoints(this.activeShapeType, start, end, right, up);
      const { geometry } = buildStrokeGeometryFromData(
        rawPts,
        this.currentVolume,
        this.currentProfile,
        0.08,
        this.currentColorSettings,
        false,
        { preset: this.currentMaterialPreset, params: this.currentMaterialParams }
      );
      this.shapePreviewMesh = new THREE.Mesh(geometry, mat);
    }

    this.strokesGroup.add(this.shapePreviewMesh);
  }

  private onPointerUp(e: PointerEvent) {
    if (
      this.isPreviewMode ||
      this.activeTool === 'navigate' ||
      this.activeTool === 'pan'
    ) {
      this.canvas.style.cursor = 'grab';
    }

    // Finish smooth object drag-to-move -> 1 single undo step
    if (this.isDraggingObjects) {
      this.isDraggingObjects = false;
      this.controls.enabled = true;
      this.canvas.style.cursor =
        this.activeTool === 'select' || this.activeTool === 'move'
          ? 'grab'
          : 'default';

      if (this.dragHasMoved && this.dragTargetIds.length > 0) {
        const beforeOffsets: THREE.Vector3[] = [];
        const afterOffsets: THREE.Vector3[] = [];
        const validIds: string[] = [];

        for (const id of this.dragTargetIds) {
          const s = this.strokes.get(id);
          const before = this.dragBeforeOffsets.get(id);
          if (s && before) {
            validIds.push(id);
            beforeOffsets.push(before.clone());
            afterOffsets.push(s.offset.clone());
          }
        }

        if (validIds.length > 0) {
          this.historyManager.push({
            type: 'move_strokes',
            strokeIds: validIds,
            beforeOffsets,
            afterOffsets,
          });
        }
      }
      this.dragTargetIds = [];
      this.dragBeforeOffsets.clear();
      return;
    }

    // Finish smooth object drag-to-rotate -> 1 single undo step
    if (this.isRotatingObjects) {
      this.isRotatingObjects = false;
      this.controls.enabled = true;
      this.canvas.style.cursor =
        this.activeTool === 'rotate' ? 'grab' : 'default';

      if (this.rotateHasMoved && this.rotateTargetIds.length > 0) {
        this.commitStrokeModification(this.rotateTargetIds, this.rotateBeforeProps);
      }

      this.rotateTargetIds = [];
      this.rotateBeforeProps = [];
      this.rotateBeforeRawPoints.clear();
      this.rotateHasMoved = false;
      return;
    }

    // Finish shape creation
    if (this.isDrawingShape && this.shapeStartPoint) {
      this.isDrawingShape = false;
      this.controls.enabled = true;

      if (this.shapePreviewMesh) {
        this.strokesGroup.remove(this.shapePreviewMesh);
        this.shapePreviewMesh.geometry.dispose();
        (this.shapePreviewMesh.material as THREE.Material).dispose();
        this.shapePreviewMesh = null;
      }

      const ndc = this.getNormalizedPointer(e);
      const endPt = this.get3DPointOnDrawPlane(ndc) || this.shapeStartPoint.clone();
      const startPt = this.shapeStartPoint;
      this.shapeStartPoint = null;

      // Default pleasant size if user simply clicked without dragging
      const { right, up } = this.getCameraAxes();
      const finalEnd =
        startPt.distanceTo(endPt) < 0.25
          ? startPt.clone().addScaledVector(right, 2.2).addScaledVector(up, 2.2)
          : endPt;

      const props: StrokeProperties = {
        colorSettings: cloneColorSettings(this.currentColorSettings),
        volume: this.currentVolume,
        transparency: this.currentTransparency,
        smoothing: 0.08,
        profile: this.currentProfile,
        materialPreset: this.currentMaterialPreset,
        materialParams: cloneMaterialParams(this.currentMaterialParams),
        customPresetId: this.currentCustomPresetId,
        shapeType: this.activeShapeType,
      };

      const created = this.createShapeWithSymmetry(startPt, finalEnd, right, up, props);
      if (created.length > 0) {
        this.clearSelection(false);
        this.selectStroke(created[0].id, false);
      }
      return;
    }

    // Finish eraser click or drag -> 1 single undo step
    if (this.isErasing) {
      this.isErasing = false;
      if (this.erasedBatch.length > 0) {
        this.historyManager.push({
          type: 'delete_strokes',
          strokes: [...this.erasedBatch],
        });
        this.erasedBatch = [];
      }
      return;
    }

    // Finish freehand stroke drawing
    if (!this.isDrawing) return;
    this.isDrawing = false;

    if (this.activeTempMesh) {
      this.strokesGroup.remove(this.activeTempMesh);
      this.activeTempMesh.geometry.dispose();
      (this.activeTempMesh.material as THREE.Material).dispose();
      this.activeTempMesh = null;
    }
    this.activeBuilder = null;

    if (this.rawPointsBuffer.length < 2) {
      this.rawPointsBuffer = [];
      return;
    }

    const baseProps: StrokeProperties = {
      colorSettings: cloneColorSettings(this.currentColorSettings),
      volume: this.currentVolume,
      transparency: this.currentTransparency,
      smoothing: this.currentSmoothing,
      profile: this.currentProfile,
      materialPreset: this.currentMaterialPreset,
      materialParams: cloneMaterialParams(this.currentMaterialParams),
      customPresetId: this.currentCustomPresetId,
    };

    const createdBatch = this.createStrokeWithSymmetry(this.rawPointsBuffer, baseProps);
    this.rawPointsBuffer = [];

    if (createdBatch.length > 0) {
      this.selectStroke(createdBatch[0].id, false);
    }
  }

  private onWheel(e: WheelEvent) {
    if (e.shiftKey) {
      e.preventDefault();
      const delta = Math.sign(e.deltaY) * -0.5;
      this.setDrawingDepth(this.currentDrawingDepth + delta);
    }
  }

  public setDrawingDepth(depth: number) {
    this.currentDrawingDepth = Math.max(-20, Math.min(10, depth));
    this.depthPlaneHelper.position.set(0, 0, this.currentDrawingDepth);
    this.rebuildSymmetryGuides();
  }

  public getDrawingDepth(): number {
    return this.currentDrawingDepth;
  }

  private onKeyDown(e: KeyboardEvent) {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      let nextTool: ToolType;
      if (this.activeTool === 'navigate') {
        nextTool = this.prevToolBeforeNav;
      } else {
        this.prevToolBeforeNav = this.activeTool;
        nextTool = 'navigate';
      }
      this.setTool(nextTool);
      if (this.callbacks.onToolChange) {
        this.callbacks.onToolChange(nextTool);
      }
    }

    if (e.code === 'Delete' || e.code === 'Backspace') {
      if (this.selectedStrokeIds.size > 0) {
        e.preventDefault();
        this.deleteStrokes(Array.from(this.selectedStrokeIds), true);
      }
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
      if (this.selectedStrokeIds.size > 0) {
        e.preventDefault();
        this.duplicateSelectedStrokes();
      }
    }

    if (e.code === 'Escape') {
      if (this.isPreviewMode) {
        this.setPreviewMode(false);
        if (this.callbacks.onPreviewChange) {
          this.callbacks.onPreviewChange(false);
        }
      } else {
        this.clearSelection(true);
      }
    }
  }

  // -------------------------------------------------------------
  // Object Creation (Strokes, Shapes, Text + Live Symmetry)
  // -------------------------------------------------------------

  private createStrokeWithSymmetry(
    rawPoints: RawStrokePoint[],
    props: StrokeProperties
  ): StrokeData[] {
    const batch: StrokeData[] = [];
    const origin = new THREE.Vector3(0, 0, 0);

    batch.push(this.createStrokeFromData(rawPoints, props, 'pen', false));

    if (this.symmetryMode === 'x' || this.symmetryMode === 'xy') {
      batch.push(
        this.createStrokeFromData(mirrorRawPoints(rawPoints, 'x', origin), props, 'pen', false)
      );
    }
    if (this.symmetryMode === 'y' || this.symmetryMode === 'xy') {
      batch.push(
        this.createStrokeFromData(mirrorRawPoints(rawPoints, 'y', origin), props, 'pen', false)
      );
    }
    if (this.symmetryMode === 'xy') {
      const mx = mirrorRawPoints(rawPoints, 'x', origin);
      batch.push(
        this.createStrokeFromData(mirrorRawPoints(mx, 'y', origin), props, 'pen', false)
      );
    }

    if (batch.length === 1) {
      this.historyManager.push({ type: 'add_stroke', stroke: batch[0] });
    } else if (batch.length > 1) {
      this.historyManager.push({ type: 'add_strokes', strokes: batch });
    }
    return batch;
  }

  private createShapeWithSymmetry(
    start: THREE.Vector3,
    end: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3,
    props: StrokeProperties
  ): StrokeData[] {
    const shapeType = props.shapeType || this.activeShapeType;
    const batch: StrokeData[] = [];

    const addVariant = (s: THREE.Vector3, e: THREE.Vector3) => {
      if (isSolidShapeType(shapeType)) {
        const center = new THREE.Vector3().addVectors(s, e).multiplyScalar(0.5);
        const radius = Math.max(0.45, s.distanceTo(e) * 0.5);
        batch.push(
          this.createSolidShapeData(
            shapeType,
            center,
            new THREE.Vector3(radius, radius, radius),
            props,
            false
          )
        );
      } else {
        const rawPts = generateShapeRawPoints(shapeType, s, e, right, up);
        batch.push(
          this.createStrokeFromData(
            rawPts,
            { ...props, shapeType },
            'shape',
            false
          )
        );
      }
    };

    addVariant(start, end);

    const mirrorVec = (v: THREE.Vector3, mx: boolean, my: boolean) =>
      new THREE.Vector3(mx ? -v.x : v.x, my ? -v.y : v.y, v.z);

    if (this.symmetryMode === 'x' || this.symmetryMode === 'xy') {
      addVariant(mirrorVec(start, true, false), mirrorVec(end, true, false));
    }
    if (this.symmetryMode === 'y' || this.symmetryMode === 'xy') {
      addVariant(mirrorVec(start, false, true), mirrorVec(end, false, true));
    }
    if (this.symmetryMode === 'xy') {
      addVariant(mirrorVec(start, true, true), mirrorVec(end, true, true));
    }

    if (batch.length === 1) {
      this.historyManager.push({ type: 'add_stroke', stroke: batch[0] });
    } else if (batch.length > 1) {
      this.historyManager.push({ type: 'add_strokes', strokes: batch });
    }

    return batch;
  }

  private createTextObjectWithSymmetry(
    center: THREE.Vector3,
    textSettings: TextSettings,
    props: StrokeProperties
  ): StrokeData[] {
    const batch: StrokeData[] = [];
    batch.push(this.createTextData(center, textSettings, props, false));

    if (this.symmetryMode === 'x' || this.symmetryMode === 'xy') {
      batch.push(
        this.createTextData(
          new THREE.Vector3(-center.x, center.y, center.z),
          textSettings,
          props,
          false
        )
      );
    }
    if (this.symmetryMode === 'y' || this.symmetryMode === 'xy') {
      batch.push(
        this.createTextData(
          new THREE.Vector3(center.x, -center.y, center.z),
          textSettings,
          props,
          false
        )
      );
    }
    if (this.symmetryMode === 'xy') {
      batch.push(
        this.createTextData(
          new THREE.Vector3(-center.x, -center.y, center.z),
          textSettings,
          props,
          false
        )
      );
    }

    if (batch.length === 1) {
      this.historyManager.push({ type: 'add_stroke', stroke: batch[0] });
    } else if (batch.length > 1) {
      this.historyManager.push({ type: 'add_strokes', strokes: batch });
    }

    return batch;
  }

  public createStrokeFromData(
    rawPoints: RawStrokePoint[],
    props: StrokeProperties,
    tool: 'pen' | 'shape' = 'pen',
    pushHistory: boolean = true
  ): StrokeData {
    const id = 'stroke_' + Math.random().toString(36).substring(2, 9);
    const copiedRaw = rawPoints.map((p) => ({ ...p, position: p.position.clone() }));
    const colorSettings = cloneColorSettings(props.colorSettings);
    const materialParams = cloneMaterialParams(props.materialParams);
    materialParams.opacity = props.transparency;

    const { geometry: geo, sampledPoints } = buildStrokeGeometryFromData(
      copiedRaw,
      props.volume,
      props.profile,
      props.smoothing,
      colorSettings,
      false,
      { preset: props.materialPreset, params: materialParams }
    );
    const { geometry: hitGeo } = buildStrokeGeometryFromData(
      copiedRaw,
      props.volume,
      props.profile,
      props.smoothing,
      colorSettings,
      true
    );

    const mat = createStrokeMaterial(props.materialPreset, materialParams, tool, true);
    const hitMat = createHitMaterial();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = id;
    mesh.castShadow = !isSoftwareWebGL;
    mesh.receiveShadow = !isSoftwareWebGL;

    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    const offset = props.offset ? props.offset.clone() : new THREE.Vector3();
    mesh.position.copy(offset);
    hitMesh.position.copy(offset);

    this.strokesGroup.add(mesh);
    this.strokesGroup.add(hitMesh);

    const boundingBox = new THREE.Box3().setFromObject(mesh);

    const strokeData: StrokeData = {
      id,
      kind: tool === 'shape' ? 'shape' : 'stroke',
      shapeType: props.shapeType,
      rawPoints: copiedRaw,
      points: sampledPoints,
      colorSettings,
      volume: props.volume,
      transparency: props.transparency,
      smoothing: props.smoothing,
      profile: props.profile,
      materialPreset: props.materialPreset,
      materialParams,
      customPresetId: props.customPresetId,
      tool,
      offset,
      mesh,
      hitMesh,
      boundingBox,
    };

    this.strokes.set(id, strokeData);

    if (pushHistory) {
      this.historyManager.push({
        type: 'add_stroke',
        stroke: strokeData,
      });
    }

    this.callbacks.onStrokeCountChange(this.strokes.size);
    return strokeData;
  }

  public createSolidShapeData(
    shapeType: ShapeType,
    center: THREE.Vector3,
    size: THREE.Vector3,
    props: StrokeProperties,
    pushHistory: boolean = true
  ): StrokeData {
    const id = 'shape_' + Math.random().toString(36).substring(2, 9);
    const colorSettings = cloneColorSettings(props.colorSettings);
    const materialParams = cloneMaterialParams(props.materialParams);
    materialParams.opacity = props.transparency;
    const copiedSize = size.clone();
    const copiedCenter = center.clone();

    const geo = buildSolidShapeGeometry(
      shapeType,
      copiedSize,
      copiedCenter,
      colorSettings,
      props.materialPreset,
      materialParams,
      false
    );
    const hitGeo = buildSolidShapeGeometry(
      shapeType,
      copiedSize.clone().multiplyScalar(1.12),
      copiedCenter,
      colorSettings,
      'standard',
      getPresetDefaultParams('standard'),
      true
    );

    const mat = createStrokeMaterial(props.materialPreset, materialParams, 'shape', true);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = id;
    mesh.castShadow = !isSoftwareWebGL;
    mesh.receiveShadow = !isSoftwareWebGL;

    const hitMesh = new THREE.Mesh(hitGeo, createHitMaterial());
    const offset = props.offset ? props.offset.clone() : new THREE.Vector3();
    mesh.position.copy(offset);
    hitMesh.position.copy(offset);

    this.strokesGroup.add(mesh);
    this.strokesGroup.add(hitMesh);

    const boundingBox = new THREE.Box3().setFromObject(mesh);

    const shapeData: StrokeData = {
      id,
      kind: 'shape',
      shapeType,
      shapeSize: copiedSize,
      rawPoints: [{ position: copiedCenter, pressure: 1, time: performance.now() }],
      points: [copiedCenter],
      colorSettings,
      volume: copiedSize.x,
      transparency: props.transparency,
      smoothing: props.smoothing,
      profile: props.profile,
      materialPreset: props.materialPreset,
      materialParams,
      customPresetId: props.customPresetId,
      tool: 'shape',
      offset,
      mesh,
      hitMesh,
      boundingBox,
    };

    this.strokes.set(id, shapeData);
    if (pushHistory) {
      this.historyManager.push({ type: 'add_stroke', stroke: shapeData });
    }
    this.callbacks.onStrokeCountChange(this.strokes.size);
    return shapeData;
  }

  public createTextData(
    center: THREE.Vector3,
    textSettings: TextSettings,
    props: StrokeProperties,
    pushHistory: boolean = true
  ): StrokeData {
    const id = 'text_' + Math.random().toString(36).substring(2, 9);
    const colorSettings = cloneColorSettings(props.colorSettings);
    const materialParams = cloneMaterialParams(props.materialParams);
    const copiedCenter = center.clone();
    const copiedText: TextSettings = { ...textSettings };

    const { geometry, hitGeometry, material, texture, extrusionLayers } =
      buildTextMeshResources(
        copiedText,
        colorSettings,
        copiedCenter,
        props.transparency,
        this.maxAnisotropy,
        {
          profile: props.profile,
          volume: props.volume,
          smoothing: props.smoothing,
          materialPreset: props.materialPreset,
          materialParams,
        }
      );

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = id;
    for (const layer of extrusionLayers) {
      mesh.add(layer);
    }

    const hitMesh = new THREE.Mesh(hitGeometry, createHitMaterial());
    const offset = props.offset ? props.offset.clone() : new THREE.Vector3();
    mesh.position.copy(offset);
    hitMesh.position.copy(offset);

    this.strokesGroup.add(mesh);
    this.strokesGroup.add(hitMesh);

    const boundingBox = new THREE.Box3().setFromObject(mesh);

    const data: StrokeData = {
      id,
      kind: 'text',
      textSettings: copiedText,
      textTexture: texture,
      rawPoints: [{ position: copiedCenter, pressure: 1, time: performance.now() }],
      points: [copiedCenter],
      colorSettings,
      volume: props.volume,
      transparency: props.transparency,
      smoothing: props.smoothing,
      profile: props.profile,
      materialPreset: props.materialPreset,
      materialParams,
      customPresetId: props.customPresetId,
      tool: 'text',
      offset,
      mesh,
      hitMesh,
      boundingBox,
    };

    this.strokes.set(id, data);
    if (pushHistory) {
      this.historyManager.push({ type: 'add_stroke', stroke: data });
    }
    this.callbacks.onStrokeCountChange(this.strokes.size);
    return data;
  }

  private applyObjectOffset(stroke: StrokeData, nextOffset: THREE.Vector3) {
    stroke.offset.copy(nextOffset);
    stroke.mesh.position.copy(nextOffset);
    stroke.hitMesh.position.copy(nextOffset);
    if (stroke.highlightMesh) {
      stroke.highlightMesh.position.copy(nextOffset);
    }
    if (stroke.eraserHighlightMesh) {
      stroke.eraserHighlightMesh.position.copy(nextOffset);
    }
    stroke.boundingBox.setFromObject(stroke.mesh);
  }

  public setObjectOffsets(strokeIds: string[], offsets: THREE.Vector3[]) {
    strokeIds.forEach((id, idx) => {
      const s = this.strokes.get(id);
      const off = offsets[idx];
      if (s && off) {
        this.applyObjectOffset(s, off);
      }
    });
    this.updateSelectionBoundsHelper();
  }

  // -------------------------------------------------------------
  // Selection, Mirror/Flip, Duplicate, Delete & Property Editing
  // -------------------------------------------------------------

  public selectStroke(id: string, append: boolean = false) {
    if (!append) {
      this.clearSelection(false);
    }

    const stroke = this.strokes.get(id);
    if (!stroke) return;

    this.selectedStrokeIds.add(id);

    if (!stroke.highlightMesh && stroke.kind !== 'text') {
      const lum = getHexLuminance(this.backgroundColor);
      const highlightMat = createHighlightMaterial(lum < 0.38 ? 'night' : 'day');
      stroke.highlightMesh = new THREE.Mesh(stroke.mesh.geometry, highlightMat);
      stroke.highlightMesh.position.copy(stroke.offset);
      stroke.highlightMesh.scale.multiplyScalar(1.022);
      stroke.highlightMesh.visible = !this.isPreviewMode;
      this.strokesGroup.add(stroke.highlightMesh);
    }

    this.updateSelectionBoundsHelper();

    this.callbacks.onTargetChange({
      type: 'stroke',
      ids: Array.from(this.selectedStrokeIds),
    });
  }

  public deselectStroke(id: string, notify: boolean = true) {
    this.selectedStrokeIds.delete(id);
    const stroke = this.strokes.get(id);
    if (stroke && stroke.highlightMesh) {
      this.strokesGroup.remove(stroke.highlightMesh);
      (stroke.highlightMesh.material as THREE.Material).dispose();
      stroke.highlightMesh = undefined;
    }

    this.updateSelectionBoundsHelper();
    if (!notify) return;

    if (this.selectedStrokeIds.size > 0) {
      this.callbacks.onTargetChange({
        type: 'stroke',
        ids: Array.from(this.selectedStrokeIds),
      });
    } else {
      this.callbacks.onTargetChange(null);
    }
  }

  public clearSelection(notify: boolean = true) {
    this.selectedStrokeIds.forEach((id) => {
      const stroke = this.strokes.get(id);
      if (stroke && stroke.highlightMesh) {
        this.strokesGroup.remove(stroke.highlightMesh);
        (stroke.highlightMesh.material as THREE.Material).dispose();
        stroke.highlightMesh = undefined;
      }
    });
    this.selectedStrokeIds.clear();
    this.updateSelectionBoundsHelper();

    if (notify) {
      this.callbacks.onTargetChange(null);
    }
  }

  /**
   * Selects the most recently created stroke (opening the Inspecteur immediately).
   */
  public selectLastStroke(): boolean {
    const ids = Array.from(this.strokes.keys());
    if (ids.length === 0) return false;
    this.selectStroke(ids[ids.length - 1], false);
    return true;
  }

  /**
   * Selects all strokes in the scene for bulk editing.
   */
  public selectAllStrokes(): boolean {
    const ids = Array.from(this.strokes.keys());
    if (ids.length === 0) return false;
    this.clearSelection(false);
    ids.forEach((id) => this.selectStroke(id, true));
    return true;
  }

  public getSelectedStrokes(): StrokeData[] {
    const list: StrokeData[] = [];
    this.selectedStrokeIds.forEach((id) => {
      const s = this.strokes.get(id);
      if (s) list.push(s);
    });
    return list;
  }

  public getAllStrokeIds(): string[] {
    return Array.from(this.strokes.keys());
  }

  public snapshotStrokeProperties(strokeIds: string[]): StrokeProperties[] {
    return strokeIds
      .map((id) => this.strokes.get(id))
      .filter((s): s is StrokeData => Boolean(s))
      .map((s) => ({
        colorSettings: cloneColorSettings(s.colorSettings),
        volume: s.volume,
        transparency: s.transparency,
        smoothing: s.smoothing,
        profile: s.profile,
        materialPreset: s.materialPreset,
        materialParams: cloneMaterialParams(s.materialParams),
        customPresetId: s.customPresetId,
        shapeType: s.shapeType,
        shapeSize: s.shapeSize ? s.shapeSize.clone() : undefined,
        textSettings: s.textSettings ? { ...s.textSettings } : undefined,
        rawPoints: s.rawPoints.map((p) => ({ ...p, position: p.position.clone() })),
        offset: s.offset.clone(),
      }));
  }

  public commitStrokeModification(
    strokeIds: string[],
    beforeSnapshots: StrokeProperties[]
  ) {
    const afterSnapshots = this.snapshotStrokeProperties(strokeIds);
    if (strokeIds.length === 0 || beforeSnapshots.length !== afterSnapshots.length) return;

    this.historyManager.push({
      type: 'modify_strokes',
      strokeIds: [...strokeIds],
      before: beforeSnapshots,
      after: afterSnapshots,
    });
  }

  public deleteStrokes(ids: string[], pushHistory: boolean = true) {
    const deletedStrokes: StrokeData[] = [];

    ids.forEach((id) => {
      const stroke = this.strokes.get(id);
      if (stroke) {
        deletedStrokes.push(stroke);
        this.deselectStroke(id, false);
        if (stroke.eraserHighlightMesh) {
          this.strokesGroup.remove(stroke.eraserHighlightMesh);
          (stroke.eraserHighlightMesh.material as THREE.Material).dispose();
          stroke.eraserHighlightMesh = undefined;
        }

        this.strokesGroup.remove(stroke.mesh);
        this.strokesGroup.remove(stroke.hitMesh);
        this.strokes.delete(id);
      }
    });

    if (pushHistory && deletedStrokes.length > 0) {
      this.historyManager.push({
        type: 'delete_strokes',
        strokes: deletedStrokes,
      });
    }

    this.updateSelectionBoundsHelper();
    this.callbacks.onStrokeCountChange(this.strokes.size);
    if (this.selectedStrokeIds.size > 0) {
      this.callbacks.onTargetChange({
        type: 'stroke',
        ids: Array.from(this.selectedStrokeIds),
      });
    } else {
      this.callbacks.onTargetChange(null);
    }
  }

  public restoreStrokes(strokes: StrokeData[]) {
    strokes.forEach((stroke) => {
      this.strokesGroup.add(stroke.mesh);
      this.strokesGroup.add(stroke.hitMesh);
      this.strokes.set(stroke.id, stroke);
    });
    this.updateSelectionBoundsHelper();
    this.callbacks.onStrokeCountChange(this.strokes.size);
  }

  public updateStrokeProperties(
    strokeIds: string[],
    newProps: Partial<StrokeProperties>,
    pushHistory: boolean = false,
    explicitBefore?: StrokeProperties[]
  ) {
    const beforeList = explicitBefore || this.snapshotStrokeProperties(strokeIds);

    strokeIds.forEach((id) => {
      const stroke = this.strokes.get(id);
      if (!stroke) return;

      const prevParams = stroke.materialParams;
      const nextParams = newProps.materialParams ?? prevParams;
      const cloudDirty =
        (newProps.materialPreset !== undefined &&
          (newProps.materialPreset === 'cloud' || stroke.materialPreset === 'cloud')) ||
        (newProps.materialParams !== undefined &&
          (Math.abs((nextParams.cloudDensity ?? 1.2) - (prevParams.cloudDensity ?? 1.2)) > 0.005 ||
            Math.abs((nextParams.cloudPuffiness ?? 0) - (prevParams.cloudPuffiness ?? 0)) > 0.005 ||
            Math.abs((nextParams.cloudScale ?? 1.0) - (prevParams.cloudScale ?? 1.0)) > 0.005));

      const geoDirty =
        cloudDirty ||
        (newProps.volume !== undefined && newProps.volume !== stroke.volume) ||
        (newProps.profile !== undefined && newProps.profile !== stroke.profile) ||
        (newProps.smoothing !== undefined && newProps.smoothing !== stroke.smoothing) ||
        (newProps.shapeType !== undefined && newProps.shapeType !== stroke.shapeType) ||
        newProps.shapeSize !== undefined ||
        newProps.rawPoints !== undefined ||
        newProps.textSettings !== undefined;

      const colorDirty = newProps.colorSettings !== undefined;
      const matDirty =
        newProps.materialPreset !== undefined ||
        newProps.materialParams !== undefined ||
        newProps.transparency !== undefined;

      if (newProps.colorSettings !== undefined) {
        stroke.colorSettings = cloneColorSettings(newProps.colorSettings);
      }
      if (newProps.volume !== undefined) stroke.volume = newProps.volume;
      if (newProps.smoothing !== undefined) stroke.smoothing = newProps.smoothing;
      if (newProps.profile !== undefined) stroke.profile = newProps.profile;
      if (newProps.shapeType !== undefined) stroke.shapeType = newProps.shapeType;
      if (newProps.shapeSize !== undefined) stroke.shapeSize = newProps.shapeSize.clone();
      if (newProps.rawPoints !== undefined) {
        stroke.rawPoints = newProps.rawPoints.map((p) => ({
          ...p,
          position: p.position.clone(),
        }));
      }
      if (newProps.textSettings !== undefined) {
        stroke.textSettings = { ...newProps.textSettings };
      }
      if (newProps.offset !== undefined) {
        this.applyObjectOffset(stroke, newProps.offset);
      }
      if (newProps.materialPreset !== undefined) {
        stroke.materialPreset = newProps.materialPreset;
      }
      if ('customPresetId' in newProps) {
        stroke.customPresetId = newProps.customPresetId;
      }

      if (newProps.materialParams !== undefined) {
        stroke.materialParams = cloneMaterialParams(newProps.materialParams);
        stroke.transparency = stroke.materialParams.opacity;
      } else if (newProps.transparency !== undefined) {
        stroke.transparency = newProps.transparency;
        stroke.materialParams.opacity = newProps.transparency;
      }

      // Rebuild based on object kind
      if (stroke.kind === 'text' && stroke.textSettings) {
        if (geoDirty || colorDirty || matDirty) {
          this.rebuildTextMesh(stroke);
        }
        return;
      }

      const isSolid = stroke.kind === 'shape' && isSolidShapeType(stroke.shapeType);

      if (isSolid && stroke.shapeType) {
        const size =
          stroke.shapeSize ||
          new THREE.Vector3(stroke.volume, stroke.volume, stroke.volume);
        if (newProps.volume !== undefined && !newProps.shapeSize) {
          const v = Math.max(0.35, newProps.volume);
          size.set(v, v, v);
          stroke.shapeSize = size;
        }
        const center = stroke.rawPoints[0]?.position || new THREE.Vector3();

        if (geoDirty) {
          const newGeo = buildSolidShapeGeometry(
            stroke.shapeType,
            size,
            center,
            stroke.colorSettings,
            stroke.materialPreset,
            stroke.materialParams,
            false
          );
          const newHitGeo = buildSolidShapeGeometry(
            stroke.shapeType,
            size.clone().multiplyScalar(1.12),
            center,
            stroke.colorSettings,
            'standard',
            getPresetDefaultParams('standard'),
            true
          );

          stroke.mesh.geometry.dispose();
          stroke.mesh.geometry = newGeo;
          stroke.hitMesh.geometry.dispose();
          stroke.hitMesh.geometry = newHitGeo;
          if (stroke.highlightMesh) {
            stroke.highlightMesh.geometry = newGeo;
          }
          stroke.boundingBox.setFromObject(stroke.mesh);
        } else if (colorDirty) {
          updateStrokeGeometryColors(stroke.mesh.geometry, stroke.colorSettings, true);
        }
      } else {
        if (geoDirty) {
          const { geometry: newGeo, sampledPoints } = buildStrokeGeometryFromData(
            stroke.rawPoints,
            stroke.volume,
            stroke.profile,
            stroke.smoothing,
            stroke.colorSettings,
            false,
            { preset: stroke.materialPreset, params: stroke.materialParams }
          );
          const { geometry: newHitGeo } = buildStrokeGeometryFromData(
            stroke.rawPoints,
            stroke.volume,
            stroke.profile,
            stroke.smoothing,
            stroke.colorSettings,
            true
          );

          stroke.points = sampledPoints;
          stroke.mesh.geometry.dispose();
          stroke.mesh.geometry = newGeo;

          stroke.hitMesh.geometry.dispose();
          stroke.hitMesh.geometry = newHitGeo;

          if (stroke.highlightMesh) {
            stroke.highlightMesh.geometry = newGeo;
          }
          stroke.boundingBox.setFromObject(stroke.mesh);
        } else if (colorDirty) {
          updateStrokeGeometryColors(stroke.mesh.geometry, stroke.colorSettings, false);
        }
      }

      if (matDirty) {
        (stroke.mesh.material as THREE.Material).dispose();
        stroke.mesh.material = createStrokeMaterial(
          stroke.materialPreset,
          stroke.materialParams,
          stroke.tool,
          true
        );
      }
    });

    this.updateSelectionBoundsHelper();

    if (pushHistory && strokeIds.length > 0) {
      this.commitStrokeModification(strokeIds, beforeList);
    }
  }

  private rebuildTextMesh(stroke: StrokeData) {
    if (!stroke.textSettings) return;
    const center = stroke.rawPoints[0]?.position || new THREE.Vector3();

    // Remove & dispose old extrusion children
    while (stroke.mesh.children.length > 0) {
      const child = stroke.mesh.children[0] as THREE.Mesh;
      stroke.mesh.remove(child);
      if (child.material && child.material !== stroke.mesh.material) {
        (child.material as THREE.Material).dispose();
      }
    }

    const oldTex = stroke.textTexture;
    const { geometry, hitGeometry, material, texture, extrusionLayers } =
      buildTextMeshResources(
        stroke.textSettings,
        stroke.colorSettings,
        center,
        stroke.transparency,
        this.maxAnisotropy,
        {
          profile: stroke.profile,
          volume: stroke.volume,
          smoothing: stroke.smoothing,
          materialPreset: stroke.materialPreset,
          materialParams: stroke.materialParams,
        }
      );

    stroke.mesh.geometry.dispose();
    stroke.mesh.geometry = geometry;
    (stroke.mesh.material as THREE.Material).dispose();
    stroke.mesh.material = material;
    stroke.hitMesh.geometry.dispose();
    stroke.hitMesh.geometry = hitGeometry;
    if (stroke.highlightMesh) {
      stroke.highlightMesh.geometry = geometry;
    }
    stroke.textTexture = texture;
    if (oldTex) oldTex.dispose();

    for (const layer of extrusionLayers) {
      stroke.mesh.add(layer);
    }
    stroke.boundingBox.setFromObject(stroke.mesh);
  }

  public applyMaterialToAllStrokes(
    preset: MaterialPreset,
    params: MaterialParams,
    customPresetId?: string
  ) {
    const allIds = this.getAllStrokeIds();
    if (allIds.length === 0) return;

    this.updateStrokeProperties(
      allIds,
      {
        materialPreset: preset,
        materialParams: cloneMaterialParams(params),
        transparency: params.opacity,
        customPresetId,
      },
      true
    );
  }

  /**
   * Mirrors / Flips selected objects horizontally ('x') or vertically ('y') across their selection center.
   */
  public flipSelectedStrokes(axis: 'x' | 'y') {
    const selected = this.getSelectedStrokes();
    if (selected.length === 0) return;

    const combined = new THREE.Box3();
    selected.forEach((s) => combined.union(s.boundingBox));
    const pivotWorld = new THREE.Vector3();
    combined.getCenter(pivotWorld);

    const ids = selected.map((s) => s.id);
    const before = this.snapshotStrokeProperties(ids);

    selected.forEach((stroke) => {
      const localPivot = pivotWorld.clone().sub(stroke.offset);
      if (stroke.kind === 'text' || (stroke.kind === 'shape' && isSolidShapeType(stroke.shapeType))) {
        const nextOffset = stroke.offset.clone();
        const currCenterWorld = stroke.rawPoints[0].position.clone().add(stroke.offset);
        if (axis === 'x') {
          const mirroredX = 2 * pivotWorld.x - currCenterWorld.x;
          nextOffset.x = mirroredX - stroke.rawPoints[0].position.x;
        } else {
          const mirroredY = 2 * pivotWorld.y - currCenterWorld.y;
          nextOffset.y = mirroredY - stroke.rawPoints[0].position.y;
        }
        this.applyObjectOffset(stroke, nextOffset);
      } else {
        const mirrored = mirrorRawPoints(stroke.rawPoints, axis, localPivot);
        this.updateStrokeProperties([stroke.id], { rawPoints: mirrored }, false);
      }
    });

    this.updateSelectionBoundsHelper();
    this.commitStrokeModification(ids, before);
  }

  /**
   * Duplicates all selected strokes, shapes, or text objects as one single undo step.
   */
  public duplicateSelectedStrokes() {
    const selected = this.getSelectedStrokes();
    if (selected.length === 0) return;

    const offsetShift = new THREE.Vector3(0.65, 0.45, 0.25);
    const createdBatch: StrokeData[] = [];

    selected.forEach((stroke) => {
      const nextProps: StrokeProperties = {
        colorSettings: cloneColorSettings(stroke.colorSettings),
        volume: stroke.volume,
        transparency: stroke.transparency,
        smoothing: stroke.smoothing,
        profile: stroke.profile,
        materialPreset: stroke.materialPreset,
        materialParams: cloneMaterialParams(stroke.materialParams),
        customPresetId: stroke.customPresetId,
        shapeType: stroke.shapeType,
        shapeSize: stroke.shapeSize ? stroke.shapeSize.clone() : undefined,
        textSettings: stroke.textSettings ? { ...stroke.textSettings } : undefined,
        offset: stroke.offset.clone().add(offsetShift),
      };

      if (stroke.kind === 'text' && stroke.textSettings) {
        createdBatch.push(
          this.createTextData(
            stroke.rawPoints[0].position,
            stroke.textSettings,
            nextProps,
            false
          )
        );
      } else if (stroke.kind === 'shape' && isSolidShapeType(stroke.shapeType) && stroke.shapeType) {
        createdBatch.push(
          this.createSolidShapeData(
            stroke.shapeType,
            stroke.rawPoints[0].position,
            stroke.shapeSize || new THREE.Vector3(1, 1, 1),
            nextProps,
            false
          )
        );
      } else {
        createdBatch.push(
          this.createStrokeFromData(
            stroke.rawPoints,
            nextProps,
            stroke.tool === 'shape' ? 'shape' : 'pen',
            false
          )
        );
      }
    });

    if (createdBatch.length === 1) {
      this.historyManager.push({ type: 'add_stroke', stroke: createdBatch[0] });
    } else if (createdBatch.length > 1) {
      this.historyManager.push({ type: 'add_strokes', strokes: createdBatch });
    }

    this.clearSelection(false);
    createdBatch.forEach((s) => this.selectStroke(s.id, true));
  }

  public focusOnSelected() {
    const selected = this.getSelectedStrokes();
    if (selected.length === 0) return;

    const box = new THREE.Box3();
    selected.forEach((s) => box.union(s.boundingBox));

    const center = new THREE.Vector3();
    box.getCenter(center);
    this.controls.target.copy(center);
    this.camera.lookAt(center);
  }

  /**
   * Smoothly transitions the camera to inspect the drawing straight from Axis X, Y, or Z.
   * Clicking the same axis again flips to the opposite side (-X, -Y, -Z).
   */
  public setCameraView(axis: 'x' | 'y' | 'z'): 'x' | '-x' | 'y' | '-y' | 'z' | '-z' {
    let sign: 1 | -1 = 1;
    if (this.lastAxisView && this.lastAxisView.axis === axis) {
      sign = this.lastAxisView.sign === 1 ? -1 : 1;
    }
    this.lastAxisView = { axis, sign };

    // Frame all drawn strokes nicely (or origin if canvas is empty)
    const box = new THREE.Box3();
    let hasBounds = false;
    this.strokes.forEach((s) => {
      if (!s.boundingBox.isEmpty()) {
        box.union(s.boundingBox);
        hasBounds = true;
      }
    });

    const center = new THREE.Vector3(0, 0, 0);
    let dist = 15.5;
    if (hasBounds) {
      box.getCenter(center);
      const size = new THREE.Vector3();
      box.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z, 2.5);
      const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
      dist = Math.max(8, (maxDim * 0.85) / Math.tan(fovRad / 2));
    }

    const endPos = center.clone();
    if (axis === 'x') {
      endPos.x += sign * dist;
    } else if (axis === 'y') {
      endPos.y += sign * dist;
      // Tiny Z offset prevents OrbitControls pole lock so orbiting stays effortless
      endPos.z += sign * 0.002 * dist;
    } else {
      endPos.z += sign * dist;
    }

    this.camera.up.set(0, 1, 0);
    this.cameraTransition = {
      startPos: this.camera.position.clone(),
      endPos,
      startTarget: this.controls.target.clone(),
      endTarget: center,
      startTime: performance.now(),
      duration: 420,
    };

    return (sign === -1 ? `-${axis}` : axis) as 'x' | '-x' | 'y' | '-y' | 'z' | '-z';
  }

  public handleResize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  // -------------------------------------------------------------
  // Initial Demo Scene
  // -------------------------------------------------------------

  public seedDemoStrokes() {
    const now = performance.now();

    // 1. Tapered cyan->blue->pink gradient glass ribbon curl
    const raw1: RawStrokePoint[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI * 2.2;
      const x = Math.sin(t) * 3.4 - 1.0;
      const y = Math.cos(t) * 2.4 + (i / 40) * 1.5 - 1.0;
      const z = Math.sin(t * 1.5) * 2.0;
      raw1.push({
        position: new THREE.Vector3(x, y, z),
        pressure: 0.75 + 0.25 * Math.sin((i / 40) * Math.PI),
        time: now + i * 16,
      });
    }
    this.createStrokeFromData(
      raw1,
      {
        colorSettings: {
          mode: 'gradient',
          solidColor: '#38bdf8',
          direction: 'length',
          stops: [
            { id: 's1', position: 0, color: '#bbf7d0' },
            { id: 's2', position: 0.5, color: '#3b82f6' },
            { id: 's3', position: 1, color: '#ec4899' },
          ],
        },
        volume: 0.26,
        transparency: 0.92,
        smoothing: 0.5,
        profile: 'tapered',
        materialPreset: 'glass',
        materialParams: getPresetDefaultParams('glass'),
      },
      'pen',
      false
    );

    // 2. Calligraphic flat 45° metallic swoop
    const raw2: RawStrokePoint[] = [];
    for (let i = 0; i <= 34; i++) {
      const u = i / 34;
      const x = -3.6 + u * 7.2;
      const y = Math.sin(u * Math.PI * 1.6) * 2.1 - 0.5;
      const z = Math.cos(u * Math.PI * 1.6) * 2.4;
      raw2.push({
        position: new THREE.Vector3(x, y, z),
        pressure: 0.85,
        time: now + i * 16,
      });
    }
    this.createStrokeFromData(
      raw2,
      {
        colorSettings: createDefaultColorSettings('#ec4899'),
        volume: 0.22,
        transparency: 1.0,
        smoothing: 0.45,
        profile: 'flat',
        materialPreset: 'metallic',
        materialParams: getPresetDefaultParams('metallic'),
      },
      'pen',
      false
    );

    // 3. Sculpted Volumetric Cloud 3D coil
    const raw3: RawStrokePoint[] = [];
    for (let i = 0; i <= 28; i++) {
      const u = i / 28;
      const x = -2.2 + u * 4.4;
      const y = -2.3 + Math.sin(u * Math.PI * 2) * 0.7;
      const z = 1.0 + Math.cos(u * Math.PI * 2) * 1.1;
      raw3.push({
        position: new THREE.Vector3(x, y, z),
        pressure: 0.9,
        time: now + i * 16,
      });
    }
    this.createStrokeFromData(
      raw3,
      {
        colorSettings: createDefaultColorSettings('#e2e8f0'),
        volume: 0.34,
        transparency: 0.92,
        smoothing: 0.5,
        profile: 'rounded',
        materialPreset: 'cloud',
        materialParams: getPresetDefaultParams('cloud'),
      },
      'pen',
      false
    );
  }

  // -------------------------------------------------------------
  // Full-Color Export (PNG, OBJ with per-vertex RGB, Binary GLB)
  // -------------------------------------------------------------

  public exportPNG(transparent: boolean = false): string {
    const origClearColor = new THREE.Color();
    this.renderer.getClearColor(origClearColor);
    const origClearAlpha = this.renderer.getClearAlpha();

    this.helpersGroup.visible = false;
    this.clearEraserHover();

    const highlightState: Map<string, boolean> = new Map();
    this.strokes.forEach((s) => {
      if (s.highlightMesh) {
        highlightState.set(s.id, s.highlightMesh.visible);
        s.highlightMesh.visible = false;
      }
    });

    if (transparent) {
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.renderer.setClearColor(new THREE.Color(this.backgroundColor), 1.0);
    }

    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.canvas.toDataURL('image/png');

    this.renderer.setClearColor(origClearColor, origClearAlpha);
    if (!this.isPreviewMode) {
      this.helpersGroup.visible = true;
    }
    highlightState.forEach((vis, id) => {
      const s = this.strokes.get(id);
      if (s && s.highlightMesh) s.highlightMesh.visible = vis;
    });

    return dataUrl;
  }

  /**
   * Exports Wavefront OBJ with per-vertex sRGB colors (`v x y z r g b`) and applied move offsets.
   */
  public exportOBJ(): string {
    let output = '# 3D RAWING Wavefront OBJ Export (Full Color)\n';
    output += `# Background: ${this.backgroundColor}\n\n`;
    let vertexOffset = 1;
    const tmpColor = new THREE.Color();
    const tmpVec = new THREE.Vector3();

    this.strokes.forEach((stroke, idx) => {
      output += `o ${stroke.kind}_${idx + 1}_${stroke.shapeType || stroke.profile}\n`;
      const geo = stroke.mesh.geometry;
      const posAttr = geo.getAttribute('position');
      const normAttr = geo.getAttribute('normal');
      const colAttr = geo.getAttribute('color');
      const indexAttr = geo.getIndex();

      if (!posAttr) return;

      const ox = stroke.offset.x;
      const oy = stroke.offset.y;
      const oz = stroke.offset.z;

      for (let i = 0; i < posAttr.count; i++) {
        tmpVec.set(posAttr.getX(i) + ox, posAttr.getY(i) + oy, posAttr.getZ(i) + oz);
        if (colAttr) {
          tmpColor.setRGB(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
        } else {
          tmpColor.set(stroke.colorSettings.solidColor || '#3b82f6');
        }
        tmpColor.convertLinearToSRGB();
        output += `v ${tmpVec.x.toFixed(4)} ${tmpVec.y.toFixed(4)} ${tmpVec.z.toFixed(4)} ${tmpColor.r.toFixed(4)} ${tmpColor.g.toFixed(4)} ${tmpColor.b.toFixed(4)}\n`;
      }

      if (normAttr) {
        for (let i = 0; i < normAttr.count; i++) {
          output += `vn ${normAttr.getX(i).toFixed(4)} ${normAttr.getY(i).toFixed(4)} ${normAttr.getZ(i).toFixed(4)}\n`;
        }
      }

      if (indexAttr) {
        for (let i = 0; i < indexAttr.count; i += 3) {
          const a = indexAttr.getX(i) + vertexOffset;
          const b = indexAttr.getX(i + 1) + vertexOffset;
          const c = indexAttr.getX(i + 2) + vertexOffset;
          output += `f ${a}//${a} ${b}//${b} ${c}//${c}\n`;
        }
      }

      vertexOffset += posAttr.count;
      output += '\n';
    });

    return output;
  }

  /**
   * Exports all 3D strokes, shapes, and textured 3D text (preserving colors, gradients,
   * PBR materials, textures, and move offsets) as binary .glb.
   */
  public exportGLTF(): Promise<ArrayBuffer> {
    const exporter = new GLTFExporter();
    const exportGroup = new THREE.Group();
    exportGroup.name = '3D_RAWING_Scene';

    this.strokes.forEach((stroke) => {
      const cloneMesh = stroke.mesh.clone(true);
      cloneMesh.name = stroke.id;
      cloneMesh.position.copy(stroke.offset);
      exportGroup.add(cloneMesh);
    });

    return new Promise((resolve, reject) => {
      exporter.parse(
        exportGroup,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            const jsonStr = JSON.stringify(result);
            resolve(new TextEncoder().encode(jsonStr).buffer);
          }
        },
        (error) => reject(error),
        { binary: true }
      );
    });
  }

  private animate = () => {
    if (this.isDisposed) return;
    this.animationFrameId = requestAnimationFrame(this.animate);

    if (this.cameraTransition) {
      const tr = this.cameraTransition;
      const elapsed = performance.now() - tr.startTime;
      const rawT = Math.min(1, elapsed / tr.duration);
      // Smooth ease-out cubic
      const t = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(tr.startPos, tr.endPos, t);
      this.controls.target.lerpVectors(tr.startTarget, tr.endTarget, t);
      if (rawT >= 1) {
        this.cameraTransition = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.animationFrameId);

    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    window.removeEventListener('keydown', this.boundKeyDown);
    this.canvas.removeEventListener('webglcontextlost', this.boundContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.boundContextRestored);

    this.controls.dispose();
    this.renderer.dispose();
    if (this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
  }
}
