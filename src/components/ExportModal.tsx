/**
 * @file ExportModal.tsx
 * Modal dialog for exporting the 3D drawing in full color as:
 *  - High-res PNG image (selected background color or transparent)
 *  - Binary GLB / GLTF 2.0 model (preserving vertex colors & PBR materials)
 *  - Wavefront OBJ 3D model (with per-vertex sRGB color data)
 */

import React, { useState } from 'react';
import { X, Image as ImageIcon, Box, Layers, Download, Check } from 'lucide-react';
import { ThemeMode } from '../types';
import { ExperimentalDisplayText } from './ExperimentalDisplayText';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExportPNG: (transparent: boolean) => void;
  onExportOBJ: () => void;
  onExportGLTF: () => Promise<void>;
  strokeCount: number;
  backgroundColor: string;
  theme: ThemeMode;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  onExportPNG,
  onExportOBJ,
  onExportGLTF,
  strokeCount,
  backgroundColor,
  theme,
}) => {
  const [exportType, setExportType] = useState<'png' | 'glb' | 'obj'>('png');
  const [transparentBg, setTransparentBg] = useState(false);
  const [hasExported, setHasExported] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  const isNight = theme === 'night';
  const modalBg = isNight
    ? 'bg-[#14151a] text-white border-neutral-700'
    : 'bg-white text-black border-black';
  const cardBg = isNight
    ? 'bg-neutral-800/60 border-neutral-700'
    : 'bg-neutral-50 border-neutral-200';
  const borderLine = isNight ? 'border-neutral-800' : 'border-black';
  const activeCard = isNight
    ? 'border-white bg-neutral-800 ring-1 ring-white'
    : 'border-black bg-neutral-50 ring-1 ring-black';
  const inactiveCard = isNight
    ? 'border-neutral-700 hover:border-neutral-500'
    : 'border-neutral-300 hover:border-black/50';

  const handleDownload = async () => {
    setIsExporting(true);
    try {
      if (exportType === 'png') {
        onExportPNG(transparentBg);
      } else if (exportType === 'glb') {
        await onExportGLTF();
      } else {
        onExportOBJ();
      }
      setHasExported(true);
      setTimeout(() => setHasExported(false), 2000);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 select-none">
      <div
        className={`w-[440px] max-w-[94vw] border rounded-[24px] shadow-2xl overflow-hidden flex flex-col ${modalBg}`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between px-6 py-4 border-b ${borderLine}`}>
          <h2 className="flex items-center leading-none">
            <ExperimentalDisplayText text="Exporter le dessin" height={20} />
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:opacity-70 transition-opacity cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 flex flex-col gap-5">
          {/* Format selection */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setExportType('png')}
              className={`p-3 rounded-[16px] border flex flex-col items-center gap-2 cursor-pointer transition-all ${
                exportType === 'png' ? activeCard : inactiveCard
              }`}
            >
              <ImageIcon size={20} strokeWidth={1.7} />
              <div className="text-center">
                <span className="text-xs font-bold block">Image PNG</span>
                <span className="text-[9px] opacity-60">Couleurs & fond</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setExportType('glb')}
              className={`p-3 rounded-[16px] border flex flex-col items-center gap-2 cursor-pointer transition-all ${
                exportType === 'glb' ? activeCard : inactiveCard
              }`}
            >
              <Layers size={20} strokeWidth={1.7} />
              <div className="text-center">
                <span className="text-xs font-bold block">GLB / GLTF</span>
                <span className="text-[9px] opacity-60">Couleurs & PBR</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setExportType('obj')}
              className={`p-3 rounded-[16px] border flex flex-col items-center gap-2 cursor-pointer transition-all ${
                exportType === 'obj' ? activeCard : inactiveCard
              }`}
            >
              <Box size={20} strokeWidth={1.7} />
              <div className="text-center">
                <span className="text-xs font-bold block">Modèle OBJ</span>
                <span className="text-[9px] opacity-60">Couleurs incluses</span>
              </div>
            </button>
          </div>

          {/* PNG Options */}
          {exportType === 'png' && (
            <div className={`p-3.5 rounded-[14px] border ${cardBg} space-y-3`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full border shrink-0 ${
                      isNight ? 'border-neutral-600' : 'border-black/25'
                    }`}
                    style={{
                      backgroundColor: transparentBg ? 'transparent' : backgroundColor,
                      backgroundImage: transparentBg
                        ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)'
                        : undefined,
                      backgroundSize: transparentBg ? '8px 8px' : undefined,
                      backgroundPosition: transparentBg
                        ? '0 0, 0 4px, 4px -4px, -4px 0'
                        : undefined,
                    }}
                  />
                  <div>
                    <span className="text-xs font-semibold block">
                      Arrière-plan transparent
                    </span>
                    <span className="text-[10px] opacity-60 block">
                      {transparentBg
                        ? 'PNG détouré (canal alpha)'
                        : `Fond inclus : ${backgroundColor.toUpperCase()}`}
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={transparentBg}
                  onChange={(e) => setTransparentBg(e.target.checked)}
                  className="w-4 h-4 accent-blue-500 cursor-pointer rounded shrink-0"
                />
              </div>
              <p className="text-[10px] opacity-65 leading-snug">
                Exporte le dessin complet en couleur (traits, dégradés et effets Nuage 3D).
              </p>
            </div>
          )}

          {/* GLB Info */}
          {exportType === 'glb' && (
            <div className={`p-3.5 rounded-[14px] border ${cardBg} text-[11px] space-y-1`}>
              <div className="flex justify-between">
                <span className="opacity-75">Nombre d'objets :</span>
                <span className="font-mono-code font-bold">{strokeCount}</span>
              </div>
              <p className="text-[10px] opacity-65 pt-1 leading-snug">
                Fichier binaire GLTF 2.0 (.glb) conservant toutes les couleurs, dégradés par sommet et matériaux PBR pour Blender, Unity ou le web.
              </p>
            </div>
          )}

          {/* OBJ Info */}
          {exportType === 'obj' && (
            <div className={`p-3.5 rounded-[14px] border ${cardBg} text-[11px] space-y-1`}>
              <div className="flex justify-between">
                <span className="opacity-75">Nombre d'objets :</span>
                <span className="font-mono-code font-bold">{strokeCount}</span>
              </div>
              <p className="text-[10px] opacity-65 pt-1 leading-snug">
                Fichier Wavefront .obj avec coordonnées 3D, normales lissées, groupes d'objets et couleurs par sommet (RGB sRGB).
              </p>
            </div>
          )}

          {/* Action Button */}
          <button
            type="button"
            onClick={handleDownload}
            disabled={strokeCount === 0 || isExporting}
            className={`w-full h-11 rounded-[14px] border flex items-center justify-center gap-2 text-xs font-bold tracking-widest uppercase transition-all ${
              strokeCount === 0 || isExporting
                ? 'opacity-40 cursor-not-allowed border-neutral-400'
                : isNight
                ? 'bg-white text-black border-white hover:bg-neutral-200 cursor-pointer'
                : 'bg-black text-white border-black hover:bg-neutral-800 cursor-pointer'
            }`}
          >
            {hasExported ? (
              <>
                <Check size={16} />
                <span>Téléchargé !</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Télécharger {exportType.toUpperCase()}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
