/**
 * @file RightPanel.tsx
 * Floating, Draggable Right Inspecteur Card for 3D RAWING.
 * Cleanly organized into matching minimalist studio cards:
 *  - Header: Drag handle, Inspecteur title, selection count badge, close button
 *  - Card 1: PINCEAUX (8 distinct 3D brush presets in a crisp 4×2 grid)
 *  - Card 2: VOLUME, LISSAGE & OPACITÉ (clean aligned sliders with tabular values)
 *  - Card 3: MATÉRIAUX (monochrome presets, always-visible Nuage 3D controls & live PBR editor)
 *  - Card 4: COULEURS (Uni / Dégradé multi-stop bar)
 *  - Footer: Grouped action capsules (Miroir H/V • Dupliquer/Centrer • Supprimer)
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  GripHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  BrushProfile,
  ColorSettings,
  MaterialParams,
  MaterialPreset,
  SelectedTarget,
  StrokeData,
  StrokeProperties,
  ThemeMode,
} from '../types';
import {
  areMaterialParamsEqual,
  getPresetDefaultParams,
} from '../engine/materials';
import { areColorSettingsEqual } from '../utils/color';
import { MaterialEditor } from './MaterialEditor';
import { GradientEditor } from './GradientEditor';
import { ExperimentalDisplayText } from './ExperimentalDisplayText';

interface RightPanelProps {
  selectedTarget: SelectedTarget;
  selectedStrokes: StrokeData[];
  onUpdateStrokeProperties: (
    props: Partial<StrokeProperties>,
    commitHistory: boolean
  ) => void;
  onBeginStrokeEdit: () => void;
  onResetStrokeMaterial: () => void;
  onApplyMaterialToAll: (
    preset: MaterialPreset,
    params: MaterialParams,
    customId?: string
  ) => void;
  onFlipStrokes: (axis: 'x' | 'y') => void;
  onDuplicateStrokes: () => void;
  onDeleteStrokes: () => void;
  onFocusSelected: () => void;
  onClose: () => void;
  theme: ThemeMode;
}

const BRUSH_META: { id: BrushProfile; label: string; title: string }[] = [
  { id: 'tapered', label: 'Pointu', title: 'Pinceau fuselé (pointu aux extrémités)' },
  { id: 'rounded', label: 'Rond', title: 'Pinceau rond constant avec bouts hémisphériques' },
  { id: 'flat', label: 'Plat', title: 'Pinceau plat / calligraphique à 45°' },
  { id: 'ribbon', label: 'Ruban', title: 'Ruban plat souple suivant la courbe 3D' },
  { id: 'square', label: 'Carré', title: 'Prisme carré extrudé le long du tracé' },
  { id: 'star', label: 'Étoile', title: 'Profil en étoile à 5 branches sculptées' },
  { id: 'twisted', label: 'Torsadé', title: 'Cordon torsadé hélicoïdal en 3D' },
  { id: 'beaded', label: 'Perlé', title: 'Chaîne de perles sculptées le long du trait' },
];

const BrushProfileIcon: React.FC<{ profile: BrushProfile }> = ({ profile }) => {
  const common = {
    width: 36,
    height: 15,
    viewBox: '0 0 44 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'overflow-visible',
  };

  switch (profile) {
    case 'tapered':
      return (
        <svg {...common} aria-hidden="true">
          <path d="M2.5 8 Q22 2.2 41.5 8 Q22 13.8 2.5 8 Z" />
        </svg>
      );
    case 'rounded':
      return (
        <svg {...common} aria-hidden="true">
          <rect x="4" y="4.5" width="36" height="7" rx="3.5" />
        </svg>
      );
    case 'flat':
      return (
        <svg {...common} aria-hidden="true">
          <path d="M5.5 11.5 L11 4.5 H38.5 L33 11.5 Z" />
        </svg>
      );
    case 'ribbon':
      return (
        <svg {...common} aria-hidden="true">
          <path d="M3 9.5 C11 3 21 12.5 29.5 6 C34 2.5 38 4.5 41 6.5" />
          <path d="M3 12.5 C11 6 21 15.5 29.5 9 C34 5.5 38 7.5 41 9.5" />
          <path d="M3 9.5 V12.5 M41 6.5 V9.5" />
        </svg>
      );
    case 'square':
      return (
        <svg {...common} aria-hidden="true">
          <path d="M4.5 6 L9 3.5 H39.5 L35 6 Z" />
          <path d="M4.5 6 V12.5 H35 V6" />
          <path d="M35 12.5 L39.5 10 V3.5" />
        </svg>
      );
    case 'star':
      return (
        <svg {...common} aria-hidden="true">
          <polygon points="10,2.5 11.8,6.1 15.8,6.7 12.9,9.5 13.6,13.4 10,11.5 6.4,13.4 7.1,9.5 4.2,6.7 8.2,6.1" />
          <path d="M19.5 5.2 H40.5 M20.5 8 H40.5 M19.5 10.8 H40.5" />
        </svg>
      );
    case 'twisted':
      return (
        <svg {...common} aria-hidden="true">
          <path d="M3.5 8 Q9.5 2.5 15.5 8 T27.5 8 T39.5 8" />
          <path d="M3.5 8 Q9.5 13.5 15.5 8 T27.5 8 T39.5 8" />
        </svg>
      );
    case 'beaded':
      return (
        <svg {...common} aria-hidden="true">
          <circle cx="7.5" cy="8" r="3" />
          <circle cx="17" cy="8" r="3" />
          <circle cx="26.5" cy="8" r="3" />
          <circle cx="36" cy="8" r="3" />
          <path d="M10.5 8 H14 M20 8 H23.5 M29.5 8 H33" />
        </svg>
      );
  }
};

export const RightPanel: React.FC<RightPanelProps> = ({
  selectedTarget,
  selectedStrokes,
  onUpdateStrokeProperties,
  onBeginStrokeEdit,
  onResetStrokeMaterial,
  onApplyMaterialToAll,
  onFlipStrokes,
  onDuplicateStrokes,
  onDeleteStrokes,
  onFocusSelected,
  onClose,
  theme,
}) => {
  const isEditMode = selectedTarget?.type === 'stroke' && selectedStrokes.length > 0;
  const isNight = theme === 'night';

  const panelBg = isNight
    ? 'bg-[#14151a] text-white border-neutral-700'
    : 'bg-white text-black border-black';
  const chromeBg = isNight
    ? 'bg-[#191b22] border-neutral-800'
    : 'bg-neutral-50/90 border-neutral-200';
  const cardClass = isNight
    ? 'rounded-[16px] border border-neutral-800 bg-[#191b22]/70 p-3.5'
    : 'rounded-[16px] border border-neutral-200/90 bg-neutral-50/75 p-3.5';
  const borderMuted = isNight ? 'border-neutral-700' : 'border-neutral-300';
  const capsuleClass = `flex items-center gap-0.5 p-1 rounded-full border ${borderMuted} ${
    isNight ? 'bg-[#14151a]' : 'bg-white'
  }`;
  const hoverBtn = isNight ? 'hover:bg-neutral-800' : 'hover:bg-neutral-200/70';
  const activeTile = isNight
    ? 'border-white bg-white text-black'
    : 'border-black bg-black text-white';
  const inactiveTile = isNight
    ? 'border-neutral-700 hover:border-neutral-500 text-neutral-200'
    : 'border-neutral-300 hover:border-black text-neutral-800';

  // Draggable floating card offset
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingCardRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ mx: number; my: number; ox: number; oy: number }>({
    mx: 0,
    my: 0,
    ox: 0,
    oy: 0,
  });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!isDraggingCardRef.current) return;
      const dx = e.clientX - dragStartRef.current.mx;
      const dy = e.clientY - dragStartRef.current.my;
      setDragOffset({
        x: Math.max(-window.innerWidth + 360, Math.min(12, dragStartRef.current.ox + dx)),
        y: Math.max(-44, Math.min(window.innerHeight - 220, dragStartRef.current.oy + dy)),
      });
    };

    const onUp = () => {
      isDraggingCardRef.current = false;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Compute unified or mixed stroke properties across selection
  const resolved = useMemo(() => {
    if (selectedStrokes.length === 0) return null;

    const first = selectedStrokes[0];
    let profile: BrushProfile | 'mixed' = first.profile;
    let volume: number | 'mixed' = first.volume;
    let smoothing: number | 'mixed' = first.smoothing;
    let transparency: number | 'mixed' = first.transparency;
    let materialPreset: MaterialPreset | 'mixed' = first.materialPreset;
    let materialParams: MaterialParams | 'mixed' = first.materialParams;
    let customPresetId: string | undefined = first.customPresetId;
    let colorSettings: ColorSettings | 'mixed' = first.colorSettings;

    for (let i = 1; i < selectedStrokes.length; i++) {
      const s = selectedStrokes[i];
      if (profile !== 'mixed' && s.profile !== profile) profile = 'mixed';
      if (volume !== 'mixed' && Math.abs(s.volume - volume) > 0.005) volume = 'mixed';
      if (smoothing !== 'mixed' && Math.abs(s.smoothing - smoothing) > 0.005)
        smoothing = 'mixed';
      if (transparency !== 'mixed' && Math.abs(s.transparency - transparency) > 0.005)
        transparency = 'mixed';
      if (materialPreset !== 'mixed' && s.materialPreset !== materialPreset)
        materialPreset = 'mixed';
      if (
        materialParams !== 'mixed' &&
        !areMaterialParamsEqual(s.materialParams, materialParams)
      ) {
        materialParams = 'mixed';
      }
      if (customPresetId !== s.customPresetId) customPresetId = undefined;
      if (
        colorSettings !== 'mixed' &&
        !areColorSettingsEqual(s.colorSettings, colorSettings)
      ) {
        colorSettings = 'mixed';
      }
    }

    return {
      profile,
      volume,
      smoothing,
      transparency,
      materialPreset,
      materialParams,
      customPresetId,
      colorSettings,
    };
  }, [selectedStrokes]);

  if (!isEditMode || !resolved) return null;

  const selectionLabel =
    selectedStrokes.length > 1 ? `${selectedStrokes.length} traits` : '1 trait';

  const handlePropChange = (props: Partial<StrokeProperties>, commitHistory: boolean) => {
    onUpdateStrokeProperties(props, commitHistory);
  };

  const handleOpacityChange = (nextOpacity: number, commitHistory: boolean) => {
    const baseParams =
      resolved.materialParams === 'mixed'
        ? getPresetDefaultParams(
            resolved.materialPreset === 'mixed' ? 'standard' : resolved.materialPreset
          )
        : resolved.materialParams;
    handlePropChange(
      {
        transparency: nextOpacity,
        materialParams: { ...baseParams, opacity: nextOpacity },
      },
      commitHistory
    );
  };

  return (
    <aside
      style={{
        transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)`,
      }}
      className={`fixed top-16 right-4 w-[308px] sm:w-[336px] max-h-[calc(100vh-88px)] rounded-[22px] border ${panelBg} flex flex-col z-40 shadow-2xl overflow-hidden select-none`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          isDraggingCardRef.current = true;
          dragStartRef.current = {
            mx: e.clientX,
            my: e.clientY,
            ox: dragOffset.x,
            oy: dragOffset.y,
          };
        }}
        className={`flex items-center justify-between px-4 py-3 border-b ${chromeBg} shrink-0 cursor-grab active:cursor-grabbing`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal size={14} className="opacity-40 shrink-0" />
          <ExperimentalDisplayText text="Inspecteur" height={18} />
          <span
            className={`text-[9px] px-2 py-0.5 rounded-full border ${borderMuted} font-mono-code opacity-80 shrink-0`}
          >
            {selectionLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Fermer (Échap ou clic dans le vide)"
          aria-label="Fermer l'inspecteur"
          className={`w-7 h-7 rounded-full flex items-center justify-center ${hoverBtn} transition-colors cursor-pointer`}
        >
          <X size={14} strokeWidth={2} />
        </button>
      </div>

      {/* Organized Card Stack Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {/* Card 1: PINCEAUX */}
        <section className={cardClass}>
          <div className="flex items-center justify-between mb-2.5">
            <ExperimentalDisplayText text="Pinceaux" height={16} />
            {resolved.profile === 'mixed' && (
              <span className={`text-[10px] font-mono-code px-1.5 py-0.5 rounded border ${borderMuted} opacity-75`}>
                —
              </span>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {BRUSH_META.map((b) => {
              const isActive = resolved.profile === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  title={b.title}
                  onClick={() => {
                    onBeginStrokeEdit();
                    handlePropChange({ profile: b.id }, true);
                  }}
                  className={`py-2 px-1 rounded-[12px] border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    isActive ? activeTile : inactiveTile
                  }`}
                >
                  <BrushProfileIcon profile={b.id} />
                  <span className="text-[9px] font-semibold leading-none">{b.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Card 2: VOLUME, LISSAGE & OPACITÉ */}
        <section className={`${cardClass} space-y-3`}>
          <div>
            <div className="flex justify-between items-center mb-1">
              <ExperimentalDisplayText text="Volume" height={16} />
              <span className="text-[10px] opacity-70 font-mono-code tabular-nums">
                {resolved.volume === 'mixed' ? '—' : resolved.volume.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min="0.04"
              max="0.80"
              step="0.01"
              value={resolved.volume === 'mixed' ? 0.22 : Math.min(0.8, resolved.volume)}
              onPointerDown={onBeginStrokeEdit}
              onChange={(e) =>
                handlePropChange({ volume: parseFloat(e.target.value) }, false)
              }
              onPointerUp={() => handlePropChange({}, true)}
              className="minimal-slider"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <ExperimentalDisplayText text="Lissage" height={16} />
              <span className="text-[10px] opacity-70 font-mono-code tabular-nums">
                {resolved.smoothing === 'mixed'
                  ? '—'
                  : `${Math.round(resolved.smoothing * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min="0.0"
              max="1.0"
              step="0.02"
              value={resolved.smoothing === 'mixed' ? 0.45 : resolved.smoothing}
              onPointerDown={onBeginStrokeEdit}
              onChange={(e) =>
                handlePropChange({ smoothing: parseFloat(e.target.value) }, false)
              }
              onPointerUp={() => handlePropChange({}, true)}
              className="minimal-slider"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <ExperimentalDisplayText text="Opacité" height={16} />
              <span className="text-[10px] opacity-70 font-mono-code tabular-nums">
                {resolved.transparency === 'mixed'
                  ? '—'
                  : `${Math.round(resolved.transparency * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min="0.05"
              max="1.0"
              step="0.01"
              value={resolved.transparency === 'mixed' ? 1 : resolved.transparency}
              onPointerDown={onBeginStrokeEdit}
              onChange={(e) => handleOpacityChange(parseFloat(e.target.value), false)}
              onPointerUp={() => handlePropChange({}, true)}
              className="minimal-slider"
            />
          </div>
        </section>

        {/* Card 3: MATÉRIAUX (with Nuage 3D controls) */}
        <section className={cardClass}>
          <MaterialEditor
            preset={resolved.materialPreset}
            params={resolved.materialParams}
            customPresetId={resolved.customPresetId}
            theme={theme}
            showApplyToAll={selectedStrokes.length > 0}
            onBeginEdit={onBeginStrokeEdit}
            onSelectPreset={(preset, params, customId) => {
              handlePropChange(
                {
                  materialPreset: preset,
                  materialParams: params,
                  transparency: params.opacity,
                  customPresetId: customId,
                },
                true
              );
            }}
            onChangeParams={(partial, commit) => {
              const baseParams =
                resolved.materialParams === 'mixed'
                  ? getPresetDefaultParams(
                      resolved.materialPreset === 'mixed'
                        ? 'standard'
                        : resolved.materialPreset
                    )
                  : resolved.materialParams;

              const merged: MaterialParams = { ...baseParams, ...partial };
              handlePropChange(
                {
                  materialParams: merged,
                  transparency: merged.opacity,
                  customPresetId: undefined,
                },
                commit
              );
            }}
            onResetPreset={onResetStrokeMaterial}
            onApplyToAll={() => {
              const p =
                resolved.materialPreset === 'mixed'
                  ? 'standard'
                  : resolved.materialPreset;
              const mp =
                resolved.materialParams === 'mixed'
                  ? getPresetDefaultParams(p)
                  : resolved.materialParams;
              onApplyMaterialToAll(p, mp, resolved.customPresetId);
            }}
          />
        </section>

        {/* Card 4: COULEURS */}
        <section className={cardClass}>
          <GradientEditor
            value={resolved.colorSettings}
            theme={theme}
            onBeginEdit={onBeginStrokeEdit}
            onChange={(nextColorSettings, commit) => {
              handlePropChange({ colorSettings: nextColorSettings }, commit);
            }}
          />
        </section>
      </div>

      {/* Grouped Footer Actions matching LeftToolbar capsules */}
      <div
        className={`px-3 py-2.5 border-t ${chromeBg} flex items-center justify-between gap-2 shrink-0`}
      >
        {/* Group 1: Transformation (Mirror H / V) */}
        <div role="group" aria-label="Miroir" className={capsuleClass}>
          <button
            type="button"
            onClick={() => onFlipStrokes('x')}
            title="Miroir horizontal"
            aria-label="Miroir horizontal"
            className={`w-8 h-8 rounded-full flex items-center justify-center ${hoverBtn} active:scale-95 transition-all cursor-pointer`}
          >
            <FlipHorizontal2 size={14} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={() => onFlipStrokes('y')}
            title="Miroir vertical"
            aria-label="Miroir vertical"
            className={`w-8 h-8 rounded-full flex items-center justify-center ${hoverBtn} active:scale-95 transition-all cursor-pointer`}
          >
            <FlipVertical2 size={14} strokeWidth={1.8} />
          </button>
        </div>

        {/* Group 2: Dupliquer / Centrer */}
        <div role="group" aria-label="Actions sur la sélection" className={`flex-1 ${capsuleClass} justify-between`}>
          <button
            type="button"
            onClick={onDuplicateStrokes}
            title="Dupliquer la sélection (Ctrl+D)"
            className={`flex-1 h-8 px-2.5 rounded-full flex items-center justify-center gap-1.5 text-[10px] font-semibold tracking-wider uppercase ${hoverBtn} active:scale-95 transition-all cursor-pointer`}
          >
            <Copy size={12} strokeWidth={1.8} />
            <span>Dupliquer</span>
          </button>
          <button
            type="button"
            onClick={onFocusSelected}
            title="Centrer la caméra sur la sélection"
            aria-label="Centrer la caméra"
            className={`w-8 h-8 rounded-full flex items-center justify-center ${hoverBtn} active:scale-95 transition-all cursor-pointer shrink-0`}
          >
            <Focus size={14} strokeWidth={1.8} />
          </button>
        </div>

        {/* Group 3: Supprimer */}
        <button
          type="button"
          onClick={onDeleteStrokes}
          title="Supprimer (Suppr)"
          aria-label="Supprimer"
          className="w-10 h-10 rounded-full border border-red-400/80 text-red-500 hover:bg-red-500/10 flex items-center justify-center active:scale-95 cursor-pointer transition-all shrink-0"
        >
          <Trash2 size={14} strokeWidth={1.8} />
        </button>
      </div>
    </aside>
  );
};
