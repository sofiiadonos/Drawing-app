/**
 * @file LeftToolbar.tsx
 * Left vertical toolbar with logically grouped button capsules matching the minimalist studio style:
 *  - Group 1 (Historique): Undo / Redo
 *  - Group 2 (Création & Édition): Select, Pen, Edit existing strokes, Move strokes, Rotate strokes, Delete
 *  - Group 3 (Navigation): Hand / Pan canvas, Orbit 3D
 *  - Group 4 (Studio & Export): Day/Night theme, Preview (Eye), Export
 */

import React from 'react';
import {
  Undo2,
  Redo2,
  MousePointer2,
  Move,
  RotateCw,
  PenTool,
  SlidersHorizontal,
  Trash2,
  Hand,
  Rotate3d,
  Sun,
  Moon,
  Eye,
  Download,
} from 'lucide-react';
import { ToolType, ThemeMode } from '../types';

interface LeftToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  strokeCount: number;
  isEditingStroke: boolean;
  onEditExistingStrokes: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onTogglePreview: () => void;
  onOpenExport: () => void;
}

export const LeftToolbar: React.FC<LeftToolbarProps> = ({
  activeTool,
  onSelectTool,
  strokeCount,
  isEditingStroke,
  onEditExistingStrokes,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  theme,
  onToggleTheme,
  onTogglePreview,
  onOpenExport,
}) => {
  const isNight = theme === 'night';
  const borderCol = isNight ? 'border-neutral-700' : 'border-black';
  const groupBg = isNight ? 'bg-neutral-900/70' : 'bg-neutral-50/70';
  const bgCol = isNight ? 'bg-[#14151a] text-white' : 'bg-white text-black';
  const hoverCol = isNight ? 'hover:bg-neutral-800' : 'hover:bg-neutral-200/70';
  const activeClass = isNight ? 'bg-white text-black' : 'bg-black text-white';

  const groupClass = `flex flex-col items-center gap-1 p-1 rounded-full border ${borderCol} ${groupBg}`;
  const btnBase =
    'w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all';

  return (
    <aside
      className={`w-[62px] sm:w-[68px] border-r ${borderCol} flex flex-col items-center justify-between py-4 px-2 ${bgCol} shrink-0 select-none z-30 transition-colors overflow-y-auto`}
    >
      {/* Top grouped controls */}
      <div className="flex flex-col items-center gap-3 w-full">
        {/* Group 1: Historique (Undo / Redo) */}
        <div role="group" aria-label="Historique" className={groupClass}>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Annuler (Ctrl+Z)"
            aria-label="Annuler"
            className={`${btnBase} ${
              canUndo
                ? `${hoverCol} active:scale-95 cursor-pointer`
                : 'opacity-25 cursor-not-allowed text-neutral-400'
            }`}
          >
            <Undo2 size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Rétablir (Ctrl+Maj+Z)"
            aria-label="Rétablir"
            className={`${btnBase} ${
              canRedo
                ? `${hoverCol} active:scale-95 cursor-pointer`
                : 'opacity-25 cursor-not-allowed text-neutral-400'
            }`}
          >
            <Redo2 size={15} strokeWidth={1.8} />
          </button>
        </div>

        {/* Group 2: Création & Édition */}
        <div role="group" aria-label="Création et édition" className={groupClass}>
          <button
            type="button"
            onClick={() => onSelectTool('select')}
            title="Sélectionner (Cliquer ou Maj+Clic multi-sélection)"
            aria-label="Sélectionner"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'select' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <MousePointer2 size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('pen')}
            title="Plume (Dessin de traits 3D fluides)"
            aria-label="Plume"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'pen' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <PenTool size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={onEditExistingStrokes}
            disabled={strokeCount === 0}
            title="Modifier les traits déjà dessinés (ouvrir l'Inspecteur)"
            aria-label="Modifier les traits"
            className={`${btnBase} ${
              strokeCount === 0
                ? 'opacity-25 cursor-not-allowed text-neutral-400'
                : isEditingStroke
                ? `${activeClass} cursor-pointer`
                : `${hoverCol} active:scale-95 cursor-pointer`
            }`}
          >
            <SlidersHorizontal size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('move')}
            title="Déplacer les traits (attraper et glisser une ligne)"
            aria-label="Déplacer les traits"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'move' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <Move size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('rotate')}
            title="Pivoter les traits (glisser pour tourner en 3D, Maj = rotation plane)"
            aria-label="Pivoter les traits"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'rotate' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <RotateCw size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('eraser')}
            title="Supprimer un objet (Cliquer ou glisser pour supprimer)"
            aria-label="Supprimer un objet"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'eraser' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <Trash2 size={15} strokeWidth={1.8} />
          </button>
        </div>

        {/* Group 3: Navigation sur le canevas */}
        <div role="group" aria-label="Navigation" className={groupClass}>
          <button
            type="button"
            onClick={() => onSelectTool('pan')}
            title="Se déplacer sur le canevas (glisser pour parcourir)"
            aria-label="Main / Déplacer le canevas"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'pan' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <Hand size={15} strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => onSelectTool('navigate')}
            title="Orbite / Caméra 3D (Espace)"
            aria-label="Caméra 3D"
            className={`${btnBase} cursor-pointer ${
              activeTool === 'navigate' ? activeClass : `${hoverCol} active:scale-95`
            }`}
          >
            <Rotate3d size={15} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Bottom Group 4: Affichage & Export */}
      <div role="group" aria-label="Affichage et export" className={`${groupClass} mt-3`}>
        <button
          type="button"
          onClick={onToggleTheme}
          title={isNight ? 'Passer en Mode Jour' : 'Passer en Mode Nuit'}
          aria-label="Mode Jour/Nuit"
          className={`${btnBase} ${hoverCol} active:scale-95 cursor-pointer`}
        >
          {isNight ? (
            <Sun size={15} strokeWidth={1.8} className="text-amber-400" />
          ) : (
            <Moon size={15} strokeWidth={1.8} className="text-neutral-800" />
          )}
        </button>

        <button
          type="button"
          onClick={onTogglePreview}
          title="Aperçu / Vue Finale (Masquer toute l'interface)"
          aria-label="Vue Finale"
          className={`${btnBase} ${hoverCol} active:scale-95 cursor-pointer`}
        >
          <Eye size={15} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          title="Exporter l'image en couleur ou le modèle 3D"
          aria-label="Télécharger"
          className={`${btnBase} ${hoverCol} active:scale-95 cursor-pointer`}
        >
          <Download size={15} strokeWidth={1.8} />
        </button>
      </div>
    </aside>
  );
};
