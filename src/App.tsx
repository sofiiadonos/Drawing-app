/**
 * @file App.tsx
 * Main application container for 3D RAWING.
 * Features:
 *  - Borderless full-viewport 3D studio (outer framing box removed; Eye preview kept)
 *  - Header with geometric "3D RAWING" title, Axe X/Y/Z viewpoint switcher,
 *    and Background Color picker
 *  - Left toolbar: Undo, Redo, Select/Move, Pen, Delete, Orbit, Theme, Eye, Export
 *  - Floating draggable Inspecteur for editing strokes, materials (Nuage 3D),
 *    gradients, mirror flip & duplicate
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ToolType,
  StrokeData,
  StrokeProperties,
  SelectedTarget,
  ThemeMode,
  MaterialPreset,
  MaterialParams,
} from './types';
import { SceneEngine } from './engine/scene';
import { HistoryManager } from './engine/history';
import { getPresetDefaultParams } from './engine/materials';
import { LeftToolbar } from './components/LeftToolbar';
import { RightPanel } from './components/RightPanel';
import { ExportModal } from './components/ExportModal';
import { ExperimentalDisplayText } from './components/ExperimentalDisplayText';
import { EyeOff } from 'lucide-react';

const BG_SWATCHES = [
  { hex: '#ffffff', label: 'Blanc Studio' },
  { hex: '#f5f2eb', label: 'Crème Doux' },
  { hex: '#e5e7eb', label: 'Gris Clair' },
  { hex: '#dbeafe', label: 'Ciel Pâle' },
  { hex: '#fce7f3', label: 'Rose Poudré' },
  { hex: '#1e293b', label: 'Ardoise' },
  { hex: '#18181b', label: 'Charbon' },
  { hex: '#0e0f14', label: 'Nuit Noire' },
];

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneEngineRef = useRef<SceneEngine | null>(null);
  const historyManagerRef = useRef<HistoryManager>(new HistoryManager(60));
  const bgPopoverRef = useRef<HTMLDivElement>(null);

  // Tool state — Selection cursor arrow active by default on load
  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [activeAxisView, setActiveAxisView] = useState<string | null>('z');
  const [selectedTarget, setSelectedTarget] = useState<SelectedTarget>(null);
  const [selectedStrokes, setSelectedStrokes] = useState<StrokeData[]>([]);

  // Theme (UI chrome) & Independent Canvas Background Color
  const [theme, setTheme] = useState<ThemeMode>('day');
  const [backgroundColor, setBackgroundColor] = useState<string>('#ffffff');
  const [bgHexDraft, setBgHexDraft] = useState<string>('#ffffff');
  const [isBgPopoverOpen, setIsBgPopoverOpen] = useState<boolean>(false);

  // Preview Presentation Mode (Eye icon)
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);

  // Scene Stats
  const [strokeCount, setStrokeCount] = useState<number>(0);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);

  // Debounced / batched undo snapshots for continuous slider drags
  const strokeEditSnapshotRef = useRef<{
    ids: string[];
    before: StrokeProperties[];
  } | null>(null);
  const strokeCommitTimerRef = useRef<number | null>(null);

  // Initialize SceneEngine
  useEffect(() => {
    if (!containerRef.current) return;

    const history = historyManagerRef.current;

    const engine = new SceneEngine(containerRef.current, history, {
      onTargetChange: (target) => {
        setSelectedTarget(target);
        if (target && target.type === 'stroke') {
          setSelectedStrokes(engine.getSelectedStrokes());
        } else {
          setSelectedStrokes([]);
        }
      },
      onStrokeCountChange: (count) => {
        setStrokeCount(count);
      },
      onToolChange: (tool) => {
        setActiveTool(tool);
      },
      onPreviewChange: (preview) => {
        setIsPreviewMode(preview);
      },
    });

    sceneEngineRef.current = engine;

    const unsubscribeHistory = history.subscribe(() => {
      setCanUndo(history.canUndo());
      setCanRedo(history.canRedo());
    });

    const handleResize = () => {
      engine.handleResize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      unsubscribeHistory();
      window.removeEventListener('resize', handleResize);
      if (strokeCommitTimerRef.current) window.clearTimeout(strokeCommitTimerRef.current);
      engine.dispose();
      sceneEngineRef.current = null;
    };
  }, []);

  // Sync active tool & background color with engine
  useEffect(() => {
    sceneEngineRef.current?.setTool(activeTool);
  }, [activeTool]);

  useEffect(() => {
    sceneEngineRef.current?.setBackgroundColor(backgroundColor);
  }, [backgroundColor]);

  // Close background popover on click outside or Escape
  useEffect(() => {
    if (!isBgPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (bgPopoverRef.current && !bgPopoverRef.current.contains(e.target as Node)) {
        setIsBgPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsBgPopoverOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isBgPopoverOpen]);

  // Theme toggle — also switches canvas background to night/day (customizable anytime via Fond picker)
  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = theme === 'day' ? 'night' : 'day';
    const nextBg = nextTheme === 'night' ? '#0e0f14' : '#ffffff';
    setTheme(nextTheme);
    setBackgroundColor(nextBg);
    setBgHexDraft(nextBg);
    sceneEngineRef.current?.setBackgroundColor(nextBg);
    sceneEngineRef.current?.setTheme(nextTheme);
  };

  // Preview / Final View presentation toggle (Eye button)
  const handleTogglePreview = useCallback(() => {
    setIsPreviewMode((prev) => {
      const next = !prev;
      sceneEngineRef.current?.setPreviewMode(next);
      return next;
    });
  }, []);

  const handleApplyBackgroundColor = (hex: string) => {
    const normalized = hex.startsWith('#') ? hex : `#${hex}`;
    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      setBackgroundColor(normalized.toLowerCase());
      setBgHexDraft(normalized.toLowerCase());
    }
  };

  const handleSelectAxisView = (axis: 'x' | 'y' | 'z') => {
    const nextView = sceneEngineRef.current?.setCameraView(axis);
    if (nextView) setActiveAxisView(nextView);
  };

  // Undo / Redo operations (supports add_stroke, add_strokes, delete_strokes, move_strokes, modify_strokes)
  const handleUndo = useCallback(() => {
    const engine = sceneEngineRef.current;
    const history = historyManagerRef.current;
    if (!engine || !history.canUndo()) return;

    const action = history.popUndo();
    if (!action) return;

    if (action.type === 'add_stroke') {
      engine.deleteStrokes([action.stroke.id], false);
    } else if (action.type === 'add_strokes') {
      engine.deleteStrokes(
        action.strokes.map((s) => s.id),
        false
      );
    } else if (action.type === 'delete_strokes') {
      engine.restoreStrokes(action.strokes);
    } else if (action.type === 'move_strokes') {
      engine.setObjectOffsets(action.strokeIds, action.beforeOffsets);
      setSelectedStrokes(engine.getSelectedStrokes());
    } else if (action.type === 'modify_strokes') {
      action.strokeIds.forEach((id, index) => {
        const beforeProps = action.before[index];
        if (beforeProps) {
          engine.updateStrokeProperties([id], beforeProps, false);
        }
      });
      setSelectedStrokes(engine.getSelectedStrokes());
    }
  }, []);

  const handleRedo = useCallback(() => {
    const engine = sceneEngineRef.current;
    const history = historyManagerRef.current;
    if (!engine || !history.canRedo()) return;

    const action = history.popRedo();
    if (!action) return;

    if (action.type === 'add_stroke') {
      engine.restoreStrokes([action.stroke]);
    } else if (action.type === 'add_strokes') {
      engine.restoreStrokes(action.strokes);
    } else if (action.type === 'delete_strokes') {
      engine.deleteStrokes(
        action.strokes.map((s) => s.id),
        false
      );
    } else if (action.type === 'move_strokes') {
      engine.setObjectOffsets(action.strokeIds, action.afterOffsets);
      setSelectedStrokes(engine.getSelectedStrokes());
    } else if (action.type === 'modify_strokes') {
      action.strokeIds.forEach((id, index) => {
        const afterProps = action.after[index];
        if (afterProps) {
          engine.updateStrokeProperties([id], afterProps, false);
        }
      });
      setSelectedStrokes(engine.getSelectedStrokes());
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === 'Escape' && isPreviewMode) {
        e.preventDefault();
        handleTogglePreview();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (
        ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'z') ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, isPreviewMode, handleTogglePreview]);

  // Stroke Inspector Handlers (with batched/debounced history commits)
  const commitPendingStrokeEdit = useCallback(() => {
    const engine = sceneEngineRef.current;
    const snap = strokeEditSnapshotRef.current;
    if (strokeCommitTimerRef.current) {
      window.clearTimeout(strokeCommitTimerRef.current);
      strokeCommitTimerRef.current = null;
    }
    if (engine && snap) {
      engine.commitStrokeModification(snap.ids, snap.before);
      strokeEditSnapshotRef.current = null;
    }
  }, []);

  const handleBeginStrokeEdit = useCallback(() => {
    const engine = sceneEngineRef.current;
    if (!engine || selectedTarget?.type !== 'stroke') return;
    if (!strokeEditSnapshotRef.current) {
      strokeEditSnapshotRef.current = {
        ids: [...selectedTarget.ids],
        before: engine.snapshotStrokeProperties(selectedTarget.ids),
      };
    }
  }, [selectedTarget]);

  const handleUpdateStrokeProperties = useCallback(
    (props: Partial<StrokeProperties>, commitHistory: boolean) => {
      const engine = sceneEngineRef.current;
      if (!engine || selectedTarget?.type !== 'stroke') return;

      if (!strokeEditSnapshotRef.current) {
        strokeEditSnapshotRef.current = {
          ids: [...selectedTarget.ids],
          before: engine.snapshotStrokeProperties(selectedTarget.ids),
        };
      }

      const hasChanges = Object.keys(props).length > 0;
      if (hasChanges) {
        engine.updateStrokeProperties(selectedTarget.ids, props, false);
        setSelectedStrokes(engine.getSelectedStrokes());
      }

      if (commitHistory) {
        commitPendingStrokeEdit();
      } else {
        if (strokeCommitTimerRef.current) {
          window.clearTimeout(strokeCommitTimerRef.current);
        }
        strokeCommitTimerRef.current = window.setTimeout(() => {
          commitPendingStrokeEdit();
        }, 450);
      }
    },
    [selectedTarget, commitPendingStrokeEdit]
  );

  const handleResetStrokeMaterial = useCallback(() => {
    if (selectedTarget?.type !== 'stroke') return;
    const first = selectedStrokes[0];
    const preset = first?.materialPreset || 'standard';
    const defParams = getPresetDefaultParams(preset);
    handleUpdateStrokeProperties(
      {
        materialPreset: preset,
        materialParams: defParams,
        transparency: defParams.opacity,
        customPresetId: undefined,
      },
      true
    );
  }, [selectedTarget, selectedStrokes, handleUpdateStrokeProperties]);

  const handleApplyMaterialToAll = useCallback(
    (preset: MaterialPreset, params: MaterialParams, customId?: string) => {
      const engine = sceneEngineRef.current;
      if (!engine) return;
      engine.applyMaterialToAllStrokes(preset, params, customId);
      setSelectedStrokes(engine.getSelectedStrokes());
    },
    []
  );

  const handleFlipStrokes = (axis: 'x' | 'y') => {
    sceneEngineRef.current?.flipSelectedStrokes(axis);
    if (sceneEngineRef.current) {
      setSelectedStrokes(sceneEngineRef.current.getSelectedStrokes());
    }
  };

  const handleDuplicateStrokes = () => {
    sceneEngineRef.current?.duplicateSelectedStrokes();
  };

  const handleDeleteStrokes = () => {
    if (!sceneEngineRef.current || selectedTarget?.type !== 'stroke') return;
    sceneEngineRef.current.deleteStrokes(selectedTarget.ids, true);
  };

  const handleFocusSelected = () => {
    sceneEngineRef.current?.focusOnSelected();
  };

  const handleCloseInspector = () => {
    sceneEngineRef.current?.clearSelection(true);
  };

  const handleEditExistingStrokes = () => {
    const engine = sceneEngineRef.current;
    if (!engine) return;
    if (selectedTarget?.type === 'stroke') {
      engine.clearSelection(true);
      return;
    }
    setActiveTool('select');
    engine.selectLastStroke();
  };

  // Export handlers
  const handleExportPNG = (transparent: boolean) => {
    if (!sceneEngineRef.current) return;
    const dataUrl = sceneEngineRef.current.exportPNG(transparent);
    const link = document.createElement('a');
    link.download = `3d-rawing-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  };

  const handleExportOBJ = () => {
    if (!sceneEngineRef.current) return;
    const objData = sceneEngineRef.current.exportOBJ();
    const blob = new Blob([objData], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `3d-rawing-${Date.now()}.obj`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportGLTF = async () => {
    if (!sceneEngineRef.current) return;
    const buffer = await sceneEngineRef.current.exportGLTF();
    const blob = new Blob([buffer], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `3d-rawing-${Date.now()}.glb`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  const isNight = theme === 'night';
  const headerBorder = isNight ? 'border-neutral-800' : 'border-black';
  const borderCol = isNight ? 'border-neutral-700' : 'border-black';
  const surfaceBg = isNight ? 'bg-[#14151a] text-white' : 'bg-white text-black';
  const hoverCol = isNight ? 'hover:bg-neutral-800' : 'hover:bg-neutral-100';

  return (
    <div
      className={`w-full h-full flex flex-col overflow-hidden relative select-none transition-colors duration-200 ${
        isNight ? 'theme-night bg-[#121318] text-white' : 'bg-white text-black'
      }`}
    >
      {/* Header (Hidden in Preview Mode) */}
      {!isPreviewMode && (
        <header
          className={`h-12 border-b ${headerBorder} ${surfaceBg} flex items-center justify-between px-4 sm:px-6 shrink-0 z-30`}
        >
          <div className="flex items-center gap-3">
            <h1 className="flex items-center leading-none">
              <ExperimentalDisplayText text="3D RAWING" height={24} />
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Axis Viewpoint Switcher (Axe X / Y / Z — click again to flip +/-) */}
            <div
              className={`h-7 rounded-full border ${borderCol} flex items-center overflow-hidden`}
              role="group"
              aria-label="Points de vue des axes X, Y, Z"
            >
              {(['x', 'y', 'z'] as const).map((axis, idx) => {
                const isActive =
                  activeAxisView === axis || activeAxisView === `-${axis}`;
                const label =
                  activeAxisView === `-${axis}`
                    ? `-${axis.toUpperCase()}`
                    : axis.toUpperCase();
                return (
                  <button
                    key={axis}
                    type="button"
                    onClick={() => handleSelectAxisView(axis)}
                    title={`Vue Axe ${axis.toUpperCase()} (cliquer à nouveau pour inverser ±${axis.toUpperCase()})`}
                    className={`h-full px-2.5 text-[10px] font-mono-code font-semibold tracking-wider uppercase transition-colors cursor-pointer ${
                      idx > 0 ? `border-l ${borderCol}` : ''
                    } ${
                      isActive
                        ? isNight
                          ? 'bg-white text-black'
                          : 'bg-black text-white'
                        : hoverCol
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Independent Canvas Background Color Picker */}
            <div ref={bgPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setIsBgPopoverOpen((v) => !v)}
                title="Couleur de fond du canevas"
                aria-label="Couleur de fond"
                className={`h-7 px-2.5 rounded-full border ${borderCol} ${hoverCol} flex items-center gap-1.5 text-[10px] font-semibold tracking-wider uppercase transition-all cursor-pointer`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                    isNight ? 'border-white/40' : 'border-black/40'
                  }`}
                  style={{ backgroundColor }}
                />
                <span className="hidden sm:inline">Fond</span>
              </button>

              {isBgPopoverOpen && (
                <div
                  className={`absolute right-0 top-[calc(100%+8px)] w-[228px] rounded-[16px] border ${borderCol} ${surfaceBg} shadow-2xl p-3 z-50 space-y-2.5`}
                >
                  <span className="text-[9px] font-bold uppercase tracking-widest opacity-60 block">
                    Couleur de fond
                  </span>

                  <div className="grid grid-cols-4 gap-1.5">
                    {BG_SWATCHES.map((swatch) => {
                      const isActive = backgroundColor.toLowerCase() === swatch.hex;
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.label}
                          onClick={() => handleApplyBackgroundColor(swatch.hex)}
                          className={`h-7 rounded-lg border transition-all cursor-pointer ${
                            isActive
                              ? 'border-blue-500 ring-2 ring-blue-500/40 scale-105'
                              : isNight
                              ? 'border-neutral-600 hover:border-white'
                              : 'border-neutral-300 hover:border-black'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <label
                      className={`w-7 h-7 rounded-lg border ${borderCol} overflow-hidden cursor-pointer relative shrink-0`}
                      style={{ backgroundColor }}
                      title="Choisir une couleur personnalisée"
                    >
                      <input
                        type="color"
                        value={backgroundColor}
                        onChange={(e) => handleApplyBackgroundColor(e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>
                    <input
                      type="text"
                      value={bgHexDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBgHexDraft(val);
                        if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
                          handleApplyBackgroundColor(val);
                        }
                      }}
                      onBlur={() => setBgHexDraft(backgroundColor)}
                      className={`flex-1 min-w-0 h-7 px-2 rounded-lg border ${borderCol} bg-transparent text-[11px] font-mono-code focus:outline-none focus:border-blue-500 select-text`}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Main Body — Borderless Edge-to-Edge Viewport */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Toolbar (Hidden in Preview Mode) */}
        {!isPreviewMode && (
          <LeftToolbar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            strokeCount={strokeCount}
            isEditingStroke={selectedTarget?.type === 'stroke'}
            onEditExistingStrokes={handleEditExistingStrokes}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onTogglePreview={handleTogglePreview}
            onOpenExport={() => setIsExportOpen(true)}
          />
        )}

        {/* Center 3D Drawing Canvas */}
        <main className="flex-1 h-full relative overflow-hidden">
          <div ref={containerRef} className="w-full h-full relative" />

          {/* In Preview Mode: Floating Exit Presentation Button */}
          {isPreviewMode && (
            <button
              type="button"
              onClick={handleTogglePreview}
              title="Quitter la vue finale (Échap)"
              className="absolute top-4 right-4 z-50 flex items-center gap-2 px-4 py-2 rounded-full bg-black/90 hover:bg-black text-white text-xs font-semibold tracking-wider uppercase border border-white/25 shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
            >
              <EyeOff size={14} />
              <span>Quitter l'Aperçu (Échap)</span>
            </button>
          )}

          {/* Floating Draggable Right Inspecteur (Hidden in Preview Mode) */}
          {!isPreviewMode && (
            <RightPanel
              selectedTarget={selectedTarget}
              selectedStrokes={selectedStrokes}
              onUpdateStrokeProperties={handleUpdateStrokeProperties}
              onBeginStrokeEdit={handleBeginStrokeEdit}
              onResetStrokeMaterial={handleResetStrokeMaterial}
              onApplyMaterialToAll={handleApplyMaterialToAll}
              onFlipStrokes={handleFlipStrokes}
              onDuplicateStrokes={handleDuplicateStrokes}
              onDeleteStrokes={handleDeleteStrokes}
              onFocusSelected={handleFocusSelected}
              onClose={handleCloseInspector}
              theme={theme}
            />
          )}
        </main>
      </div>

      {/* Export Dialog */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        onExportPNG={handleExportPNG}
        onExportOBJ={handleExportOBJ}
        onExportGLTF={handleExportGLTF}
        strokeCount={strokeCount}
        backgroundColor={backgroundColor}
        theme={theme}
      />
    </div>
  );
}
