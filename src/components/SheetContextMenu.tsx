import { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Clipboard,
  Copy,
  Eraser,
  Lock,
  Scissors,
  Trash2,
  Unlock,
} from 'lucide-react';

export interface SheetContextTarget {
  x: number;
  y: number;
  kind: 'cell' | 'row' | 'col';
  rowIdx: number;
  colIdx: number;
  colLabel: string;
}

interface SheetContextMenuProps {
  target: SheetContextTarget | null;
  frozenRows: number;
  frozenCols: number;
  selectedRowCount: number;
  selectedColCount: number;
  canDeleteRow: boolean;
  canDeleteCol: boolean;
  onClose: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onClear: () => void;
  onInsertRowAbove: () => void;
  onInsertRowBelow: () => void;
  onInsertColLeft: () => void;
  onInsertColRight: () => void;
  onDeleteRows: () => void;
  onDeleteCols: () => void;
  onFreezeRows: (count: number) => void;
  onFreezeCols: (count: number) => void;
  onSortCol: (colIdx: number, dir: 'asc' | 'desc') => void;
}

export function SheetContextMenu({
  target,
  frozenRows,
  frozenCols,
  selectedRowCount,
  selectedColCount,
  canDeleteRow,
  canDeleteCol,
  onClose,
  onCopy,
  onCut,
  onPaste,
  onClear,
  onInsertRowAbove,
  onInsertRowBelow,
  onInsertColLeft,
  onInsertColRight,
  onDeleteRows,
  onDeleteCols,
  onFreezeRows,
  onFreezeCols,
  onSortCol,
}: SheetContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!target) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [target, onClose]);

  if (!target) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.min(target.x, vw - 260);
  const top = Math.min(target.y, vh - 420);

  const rowPlural = selectedRowCount > 1 ? `${selectedRowCount} linhas` : '1 linha';
  const colPlural = selectedColCount > 1 ? `${selectedColCount} colunas` : '1 coluna';

  const itemClass =
    'w-full px-3 py-1.5 text-left text-xs font-medium text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center justify-between gap-3 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div
      ref={menuRef}
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      className="fixed z-50 w-64 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl py-1.5 select-none"
    >
      <button
        type="button"
        onClick={() => {
          onCut();
          onClose();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2.5">
          <Scissors className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
          Recortar
        </span>
        <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+X</span>
      </button>
      <button
        type="button"
        onClick={() => {
          onCopy();
          onClose();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2.5">
          <Copy className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
          Copiar
        </span>
        <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+C</span>
      </button>
      <button
        type="button"
        onClick={() => {
          onPaste();
          onClose();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2.5">
          <Clipboard className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
          Colar
        </span>
        <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+V</span>
      </button>
      <button
        type="button"
        onClick={() => {
          onClear();
          onClose();
        }}
        className={itemClass}
      >
        <span className="flex items-center gap-2.5">
          <Eraser className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
          Limpar conteúdo
        </span>
        <span className="font-mono text-[10px] text-[#7E70A0]">Del</span>
      </button>

      <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />

      {target.kind !== 'col' && (
        <>
          <button
            type="button"
            onClick={() => {
              onInsertRowAbove();
              onClose();
            }}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ArrowUp className="w-3.5 h-3.5 text-[#047857] dark:text-[#2EE8C2]" />
              Inserir {rowPlural} acima
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onInsertRowBelow();
              onClose();
            }}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ArrowDown className="w-3.5 h-3.5 text-[#047857] dark:text-[#2EE8C2]" />
              Inserir {rowPlural} abaixo
            </span>
          </button>
        </>
      )}

      {target.kind !== 'row' && (
        <>
          <button
            type="button"
            onClick={() => {
              onInsertColLeft();
              onClose();
            }}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ArrowLeft className="w-3.5 h-3.5 text-[#047857] dark:text-[#2EE8C2]" />
              Inserir {colPlural} à esquerda
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onInsertColRight();
              onClose();
            }}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ArrowRight className="w-3.5 h-3.5 text-[#047857] dark:text-[#2EE8C2]" />
              Inserir {colPlural} à direita
            </span>
          </button>
        </>
      )}

      <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />

      {target.kind !== 'col' && canDeleteRow && (
        <button
          type="button"
          onClick={() => {
            onDeleteRows();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left text-xs font-medium text-[#C23013] dark:text-[#FF8566] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] flex items-center gap-2.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Excluir {rowPlural}
        </button>
      )}

      {target.kind !== 'row' && canDeleteCol && (
        <button
          type="button"
          onClick={() => {
            onDeleteCols();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left text-xs font-medium text-[#C23013] dark:text-[#FF8566] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] flex items-center gap-2.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Excluir {colPlural}
        </button>
      )}

      <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />

      {target.kind !== 'col' && (
        <button
          type="button"
          onClick={() => {
            onFreezeRows(target.rowIdx + 1);
            onClose();
          }}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Lock className="w-3.5 h-3.5 text-[#BE185D] dark:text-[#FF69AA]" />
            Fixar até a linha {target.rowIdx + 1}
          </span>
        </button>
      )}

      {target.kind !== 'row' && (
        <button
          type="button"
          onClick={() => {
            onFreezeCols(target.colIdx + 1);
            onClose();
          }}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Lock className="w-3.5 h-3.5 text-[#BE185D] dark:text-[#FF69AA]" />
            Fixar até a coluna {target.colLabel}
          </span>
        </button>
      )}

      {(frozenRows > 0 || frozenCols > 0) && (
        <button
          type="button"
          onClick={() => {
            if (target.kind === 'row') onFreezeRows(0);
            else if (target.kind === 'col') onFreezeCols(0);
            else {
              onFreezeRows(0);
              onFreezeCols(0);
            }
            onClose();
          }}
          className={itemClass}
        >
          <span className="flex items-center gap-2.5">
            <Unlock className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
            {target.kind === 'row'
              ? 'Desafixar linhas'
              : target.kind === 'col'
                ? 'Desafixar colunas'
                : 'Desafixar linhas e colunas'}
          </span>
        </button>
      )}

      {target.kind !== 'row' && (
        <>
          <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />
          <button
            type="button"
            onClick={() => {
              onSortCol(target.colIdx, 'asc');
              onClose();
            }}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
              Classificar {target.colLabel} (A → Z)
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSortCol(target.colIdx, 'desc');
              onClose();
            }}
            className={itemClass}
          >
            <span className="flex items-center gap-2.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8]" />
              Classificar {target.colLabel} (Z → A)
            </span>
          </button>
        </>
      )}
    </div>
  );
}
