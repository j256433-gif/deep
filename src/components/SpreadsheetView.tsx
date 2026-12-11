import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Bold,
  Check,
  ChevronDown,
  Columns3,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  FileUp,
  HelpCircle,
  Italic,
  Loader2,
  Lock,
  PaintBucket,
  Percent,
  Plus,
  Redo2,
  Search,
  Sparkles,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { ACCENT_THEMES, normalizeAccent } from '../lib/accentTheme';
import { exportSpreadsheetToGoogleSheets } from '../lib/firebase';
import {
  colIndexToLetter,
  computeSelectionStats,
  evaluateCell,
  extractFormulaReferences,
  formatEvaluatedCell,
  parseTsvGrid,
  shiftFormulaOnStructureChange,
  shiftFormulaRelative,
  spreadsheetToCsv,
  spreadsheetToTsv,
} from '../lib/formulaEngine';
import type {
  AccentColor,
  CellNumberFormat,
  ColumnType,
  SheetCell,
  SheetColumn,
  SheetRow,
  StudySpreadsheet,
} from '../types/study';
import { SheetContextMenu, type SheetContextTarget } from './SheetContextMenu';

interface SpreadsheetViewProps {
  spreadsheets: StudySpreadsheet[];
  onSaveSheet: (sheet: StudySpreadsheet) => Promise<void> | void;
  onDeleteSheet: (id: string) => Promise<void> | void;
}

type SelectionMode = 'cells' | 'rows' | 'cols' | 'all';

interface GridSelection {
  mode: SelectionMode;
  anchorRow: number;
  anchorCol: number;
  focusRow: number;
  focusCol: number;
}

interface FreezeConfig {
  frozenRows: number;
  frozenCols: number;
}

const FREEZE_STORAGE_KEY = 'deep_deep_deep_sheet_freeze_v1';
const ROW_HEADER_W = 48;
const COL_HEADER_H = 44;
const ROW_H = 40;
const DEFAULT_COL_W = 152;

const SHEETS_COMMANDS = [
  { syntax: '=SUM(B1:B4)', label: 'SUM / SOMA' },
  { syntax: '=AVERAGE(B1:D1)', label: 'AVERAGE / MEDIA' },
  { syntax: '=IF(E1>=7, "Aprovado", "Exame")', label: 'IF / SE' },
  { syntax: '=ROUND(B1*0.4+C1*0.6, 2)', label: 'ROUND / ARRED' },
  { syntax: '=COUNTIF(F1:F4, "Aprovado")', label: 'COUNTIF / CONT.SE' },
  { syntax: '=SUMIF(A1:A4, "Prova", B1:B4)', label: 'SUMIF / SOMASE' },
  { syntax: '=MEDIAN(B1:B4)', label: 'MEDIAN / MEDIANA' },
  { syntax: '=MAX(B1:B4)', label: 'MAX / MIN' },
];

const FORMULA_REF_COLORS = ['#EC2B7E', '#00B894', '#7C3AED', '#FF5C35', '#0284C7'];
const FORMULA_SIGNS = ['+', '-', '*', '/', '^', '(', ')', ',', ';'];
const FORMULA_QUICK_FUNCS = [
  { label: 'SOMA(', insert: 'SUM(' },
  { label: 'MÉDIA(', insert: 'AVERAGE(' },
  { label: 'SE(', insert: 'IF(' },
  { label: 'ARRED(', insert: 'ROUND(' },
  { label: 'MÁX(', insert: 'MAX(' },
  { label: 'MÍN(', insert: 'MIN(' },
];

const FILL_SWATCHES = [
  { id: 'none', label: 'Sem preenchimento', value: 'none' },
  { id: 'mint', label: 'Menta suave', value: '#D8FBF1' },
  { id: 'lime', label: 'Lima suave', value: '#F0FAD0' },
  { id: 'pink', label: 'Rosa suave', value: '#FDE8F2' },
  { id: 'coral', label: 'Tangerina suave', value: '#FFEDE6' },
  { id: 'violet', label: 'Lavanda suave', value: '#EFE8FD' },
  { id: 'slate', label: 'Creme neutro', value: '#EAE8DC' },
];

const TEXT_SWATCHES = [
  { id: 'none', label: 'Padrão', value: 'none' },
  { id: 'aubergine', label: 'Escuro', value: '#1B1136' },
  { id: 'mint', label: 'Esmeralda', value: '#047857' },
  { id: 'pink', label: 'Rosa', value: '#BE185D' },
  { id: 'coral', label: 'Laranja', value: '#C23013' },
  { id: 'violet', label: 'Violeta', value: '#6D28D9' },
  { id: 'light', label: 'Claro', value: '#F6F4EC' },
];

function readFreezeMap(): Record<string, FreezeConfig> {
  try {
    const raw = localStorage.getItem(FREEZE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, FreezeConfig>;
  } catch {
    return {};
  }
}

export function SpreadsheetView({
  spreadsheets,
  onSaveSheet,
  onDeleteSheet,
}: SpreadsheetViewProps) {
  const [activeId, setActiveId] = useState<string>(spreadsheets[0]?.id ?? '');
  const activeSheet = useMemo(
    () => spreadsheets.find((s) => s.id === activeId) ?? spreadsheets[0],
    [spreadsheets, activeId]
  );

  useEffect(() => {
    if (!spreadsheets.some((s) => s.id === activeId) && spreadsheets[0]) {
      setActiveId(spreadsheets[0].id);
    }
  }, [spreadsheets, activeId]);

  const [freezeMap, setFreezeMap] = useState<Record<string, FreezeConfig>>(() => readFreezeMap());
  const currentFreeze = useMemo<FreezeConfig>(() => {
    if (!activeSheet) return { frozenRows: 0, frozenCols: 0 };
    const cfg = freezeMap[activeSheet.id] ?? { frozenRows: 0, frozenCols: 0 };
    return {
      frozenRows: Math.max(0, Math.min(cfg.frozenRows, Math.max(0, activeSheet.rows.length - 1))),
      frozenCols: Math.max(
        0,
        Math.min(cfg.frozenCols, Math.max(0, activeSheet.columns.length - 1))
      ),
    };
  }, [freezeMap, activeSheet]);

  const setSheetFreeze = useCallback(
    (patch: Partial<FreezeConfig>) => {
      if (!activeSheet) return;
      setFreezeMap((prev) => {
        const cur = prev[activeSheet.id] ?? { frozenRows: 0, frozenCols: 0 };
        const nextMap = {
          ...prev,
          [activeSheet.id]: {
            frozenRows: patch.frozenRows !== undefined ? Math.max(0, patch.frozenRows) : cur.frozenRows,
            frozenCols: patch.frozenCols !== undefined ? Math.max(0, patch.frozenCols) : cur.frozenCols,
          },
        };
        try {
          localStorage.setItem(FREEZE_STORAGE_KEY, JSON.stringify(nextMap));
        } catch {
          // ignore storage quota errors
        }
        return nextMap;
      });
    },
    [activeSheet]
  );

  // Selection & Editing states
  const [selection, setSelection] = useState<GridSelection>({
    mode: 'cells',
    anchorRow: 0,
    anchorCol: 0,
    focusRow: 0,
    focusCol: 0,
  });
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; colIdx: number } | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [dragMode, setDragMode] = useState<'none' | 'cells' | 'rows' | 'cols' | 'formula'>('none');

  // Column editing / renaming / resizing
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [inlineColRenameId, setInlineColRenameId] = useState<string | null>(null);
  const [colRenameDraft, setColRenameDraft] = useState('');
  const [resizingCol, setResizingCol] = useState<{
    colId: string;
    startX: number;
    startWidth: number;
    liveWidth: number;
  } | null>(null);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<StudySpreadsheet[]>([]);
  const [redoStack, setRedoStack] = useState<StudySpreadsheet[]>([]);

  // Internal clipboard for exact formula-aware copy/paste
  const internalClipboardRef = useRef<{
    startRow: number;
    startCol: number;
    cells: SheetCell[][];
  } | null>(null);

  // Menus, Popovers, Modals
  const [openMenu, setOpenMenu] = useState<
    null | 'file' | 'edit' | 'insert' | 'view' | 'data' | 'freeze' | 'fill' | 'textColor'
  >(null);
  const [contextTarget, setContextTarget] = useState<SheetContextTarget | null>(null);
  const [editingHeader, setEditingHeader] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedTsv, setCopiedTsv] = useState(false);
  const [showCommandsHelp, setShowCommandsHelp] = useState(false);
  const [addRowsCount, setAddRowsCount] = useState(5);

  const [showGradingUpload, setShowGradingUpload] = useState(false);
  const [gradingNotes, setGradingNotes] = useState('');
  const [gradingFile, setGradingFile] = useState<{
    name: string;
    mimeType: string;
    base64Data: string;
  } | null>(null);
  const [gradingLoading, setGradingLoading] = useState(false);
  const [gradingError, setGradingError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showAiSheet, setShowAiSheet] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [showGoogleExportConfirm, setShowGoogleExportConfirm] = useState(false);
  const [exportingGoogle, setExportingGoogle] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const gridViewportRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const formulaInputRef = useRef<HTMLInputElement | null>(null);
  const inlineCellInputRef = useRef<HTMLInputElement | null>(null);
  const activeFormulaInputTargetRef = useRef<'cell' | 'fx'>('cell');
  const formulaRefSpanRef = useRef<{
    start: number;
    end: number;
    anchorRow: number;
    anchorCol: number;
  } | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Reset undo/redo & editing when switching sheets
  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    setEditingCell(null);
    setEditingColId(null);
    setInlineColRenameId(null);
    setSelection({
      mode: 'cells',
      anchorRow: 0,
      anchorCol: 0,
      focusRow: 0,
      focusCol: 0,
    });
  }, [activeId]);

  // Close menus on outside click
  useEffect(() => {
    if (!openMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [openMenu]);

  // End mouse drag selection
  useEffect(() => {
    if (dragMode === 'none') return;
    const stop = () => setDragMode('none');
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, [dragMode]);

  // Column drag resizing
  useEffect(() => {
    if (!resizingCol || !activeSheet) return;
    const onMove = (e: MouseEvent) => {
      const nextW = Math.max(84, Math.min(420, resizingCol.startWidth + (e.clientX - resizingCol.startX)));
      setResizingCol((prev) => (prev ? { ...prev, liveWidth: nextW } : null));
    };
    const onUp = () => {
      const finalWidth = resizingCol.liveWidth;
      const colId = resizingCol.colId;
      setResizingCol(null);
      const nextCols = activeSheet.columns.map((c) =>
        c.id === colId ? { ...c, width: finalWidth } : c
      );
      void onSaveSheet({ ...activeSheet, columns: nextCols });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingCol, activeSheet, onSaveSheet]);

  const commitWithHistory = useCallback(
    (nextSheet: StudySpreadsheet) => {
      if (!activeSheet) return;
      setUndoStack((prev) => [...prev.slice(-39), activeSheet]);
      setRedoStack([]);
      void onSaveSheet(nextSheet);
    },
    [activeSheet, onSaveSheet]
  );

  const handleUndo = useCallback(() => {
    if (!activeSheet || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, activeSheet]);
    setEditingCell(null);
    void onSaveSheet(prev);
  }, [activeSheet, undoStack, onSaveSheet]);

  const handleRedo = useCallback(() => {
    if (!activeSheet || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, activeSheet]);
    setEditingCell(null);
    void onSaveSheet(next);
  }, [activeSheet, redoStack, onSaveSheet]);

  // Clamp selection bounds safely to current rows/cols
  const clampedSelection = useMemo(() => {
    const rowCount = activeSheet?.rows.length ?? 0;
    const colCount = activeSheet?.columns.length ?? 0;
    if (rowCount === 0 || colCount === 0) {
      return {
        mode: 'cells' as SelectionMode,
        anchorRow: 0,
        anchorCol: 0,
        focusRow: 0,
        focusCol: 0,
        minRow: 0,
        maxRow: -1,
        minCol: 0,
        maxCol: -1,
      };
    }
    const clampR = (r: number) => Math.max(0, Math.min(rowCount - 1, r));
    const clampC = (c: number) => Math.max(0, Math.min(colCount - 1, c));

    const ar = clampR(selection.anchorRow);
    const fr = clampR(selection.focusRow);
    const ac = clampC(selection.anchorCol);
    const fc = clampC(selection.focusCol);

    if (selection.mode === 'all') {
      return {
        mode: 'all' as SelectionMode,
        anchorRow: ar,
        anchorCol: ac,
        focusRow: fr,
        focusCol: fc,
        minRow: 0,
        maxRow: rowCount - 1,
        minCol: 0,
        maxCol: colCount - 1,
      };
    }
    if (selection.mode === 'rows') {
      return {
        mode: 'rows' as SelectionMode,
        anchorRow: ar,
        anchorCol: 0,
        focusRow: fr,
        focusCol: colCount - 1,
        minRow: Math.min(ar, fr),
        maxRow: Math.max(ar, fr),
        minCol: 0,
        maxCol: colCount - 1,
      };
    }
    if (selection.mode === 'cols') {
      return {
        mode: 'cols' as SelectionMode,
        anchorRow: 0,
        anchorCol: ac,
        focusRow: rowCount - 1,
        focusCol: fc,
        minRow: 0,
        maxRow: rowCount - 1,
        minCol: Math.min(ac, fc),
        maxCol: Math.max(ac, fc),
      };
    }
    return {
      mode: 'cells' as SelectionMode,
      anchorRow: ar,
      anchorCol: ac,
      focusRow: fr,
      focusCol: fc,
      minRow: Math.min(ar, fr),
      maxRow: Math.max(ar, fr),
      minCol: Math.min(ac, fc),
      maxCol: Math.max(ac, fc),
    };
  }, [selection, activeSheet]);

  const selectionLabel = useMemo(() => {
    if (!activeSheet || activeSheet.rows.length === 0 || activeSheet.columns.length === 0) return '—';
    const { mode, minRow, maxRow, minCol, maxCol, anchorRow, anchorCol } = clampedSelection;
    if (mode === 'all') {
      return `A1:${colIndexToLetter(maxCol)}${maxRow + 1}`;
    }
    if (mode === 'rows') {
      return minRow === maxRow ? `Linha ${minRow + 1}` : `Linhas ${minRow + 1}:${maxRow + 1}`;
    }
    if (mode === 'cols') {
      return minCol === maxCol
        ? `Coluna ${colIndexToLetter(minCol)}`
        : `${colIndexToLetter(minCol)}:${colIndexToLetter(maxCol)}`;
    }
    if (minRow === maxRow && minCol === maxCol) {
      return `${colIndexToLetter(anchorCol)}${anchorRow + 1}`;
    }
    return `${colIndexToLetter(minCol)}${minRow + 1}:${colIndexToLetter(maxCol)}${maxRow + 1}`;
  }, [activeSheet, clampedSelection]);

  const activeAnchorCell = useMemo(() => {
    if (!activeSheet) return null;
    const row = activeSheet.rows[clampedSelection.anchorRow];
    const col = activeSheet.columns[clampedSelection.anchorCol];
    if (!row || !col) return null;
    return {
      rowIdx: clampedSelection.anchorRow,
      colIdx: clampedSelection.anchorCol,
      row,
      col,
      cell: row.cells[col.id] ?? { value: '' },
    };
  }, [activeSheet, clampedSelection]);

  // Column pixel widths and cumulative sticky left offsets
  const colWidths = useMemo(() => {
    if (!activeSheet) return [];
    return activeSheet.columns.map((c) => {
      if (resizingCol && resizingCol.colId === c.id) return resizingCol.liveWidth;
      return c.width && c.width >= 80 ? c.width : DEFAULT_COL_W;
    });
  }, [activeSheet, resizingCol]);

  const colLeftOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = ROW_HEADER_W;
    for (let i = 0; i < colWidths.length; i++) {
      offsets.push(acc);
      acc += colWidths[i];
    }
    return offsets;
  }, [colWidths]);

  const totalTableWidth = useMemo(() => {
    return ROW_HEADER_W + colWidths.reduce((a, b) => a + b, 0) + 44;
  }, [colWidths]);

  // Visible rows with real indices so search filtering still maps back to activeSheet.rows
  const visibleRowEntries = useMemo(() => {
    if (!activeSheet) return [];
    const q = searchTerm.trim().toLowerCase();
    return activeSheet.rows
      .map((row, realIdx) => ({ row, realIdx }))
      .filter(({ row }) => {
        if (!q) return true;
        return activeSheet.columns.some((col) => {
          const raw = row.cells[col.id]?.value ?? '';
          const evaluated = evaluateCell(raw, activeSheet.columns, activeSheet.rows);
          return raw.toLowerCase().includes(q) || evaluated.toLowerCase().includes(q);
        });
      });
  }, [activeSheet, searchTerm]);

  // Evaluated values across selected range for Google Sheets bottom-right summary
  const selectionStats = useMemo(() => {
    if (!activeSheet || clampedSelection.maxRow < clampedSelection.minRow) return null;
    const totalCells =
      (clampedSelection.maxRow - clampedSelection.minRow + 1) *
      (clampedSelection.maxCol - clampedSelection.minCol + 1);
    if (totalCells <= 1) return null;

    const vals: string[] = [];
    for (let r = clampedSelection.minRow; r <= clampedSelection.maxRow; r++) {
      const row = activeSheet.rows[r];
      if (!row) continue;
      for (let c = clampedSelection.minCol; c <= clampedSelection.maxCol; c++) {
        const col = activeSheet.columns[c];
        if (!col) continue;
        const raw = row.cells[col.id]?.value ?? '';
        vals.push(evaluateCell(raw, activeSheet.columns, activeSheet.rows));
      }
    }
    return computeSelectionStats(vals);
  }, [activeSheet, clampedSelection]);

  // Single cell update
  const updateSingleCell = useCallback(
    (rowIdx: number, colIdx: number, patch: Partial<SheetCell>) => {
      if (!activeSheet) return;
      const row = activeSheet.rows[rowIdx];
      const col = activeSheet.columns[colIdx];
      if (!row || !col) return;
      const existing = row.cells[col.id] ?? { value: '' };
      const nextRows = activeSheet.rows.map((r, idx) =>
        idx === rowIdx
          ? {
              ...r,
              cells: {
                ...r.cells,
                [col.id]: { ...existing, ...patch },
              },
            }
          : r
      );
      commitWithHistory({ ...activeSheet, rows: nextRows });
    },
    [activeSheet, commitWithHistory]
  );

  // Batch update formatting across entire selection range
  const applyStyleToSelection = useCallback(
    (patchOrUpdater: Partial<SheetCell> | ((cell: SheetCell) => Partial<SheetCell>)) => {
      if (!activeSheet || clampedSelection.maxRow < clampedSelection.minRow) return;
      const { minRow, maxRow, minCol, maxCol } = clampedSelection;
      const nextRows = activeSheet.rows.map((row, rIdx) => {
        if (rIdx < minRow || rIdx > maxRow) return row;
        const nextCells = { ...row.cells };
        for (let cIdx = minCol; cIdx <= maxCol; cIdx++) {
          const col = activeSheet.columns[cIdx];
          if (!col) continue;
          const cur = nextCells[col.id] ?? { value: '' };
          const patch =
            typeof patchOrUpdater === 'function' ? patchOrUpdater(cur) : patchOrUpdater;
          nextCells[col.id] = { ...cur, ...patch };
        }
        return { ...row, cells: nextCells };
      });
      commitWithHistory({ ...activeSheet, rows: nextRows });
    },
    [activeSheet, clampedSelection, commitWithHistory]
  );

  // Commit active inline editor
  const commitInlineEdit = useCallback(
    (moveDir?: 'down' | 'right' | 'left' | 'up') => {
      if (!activeSheet || !editingCell) return;
      const { rowIdx, colIdx } = editingCell;
      const curRow = activeSheet.rows[rowIdx];
      const curCol = activeSheet.columns[colIdx];
      const currentVal = (curRow && curCol ? curRow.cells[curCol.id]?.value : '') ?? '';
      if (editDraft !== currentVal) {
        updateSingleCell(rowIdx, colIdx, { value: editDraft });
      }
      formulaRefSpanRef.current = null;
      setEditingCell(null);

      if (moveDir && activeSheet.rows.length > 0 && activeSheet.columns.length > 0) {
        let nr = rowIdx;
        let nc = colIdx;
        if (moveDir === 'down') nr = Math.min(activeSheet.rows.length - 1, rowIdx + 1);
        if (moveDir === 'up') nr = Math.max(0, rowIdx - 1);
        if (moveDir === 'right') nc = Math.min(activeSheet.columns.length - 1, colIdx + 1);
        if (moveDir === 'left') nc = Math.max(0, colIdx - 1);
        setSelection({
          mode: 'cells',
          anchorRow: nr,
          anchorCol: nc,
          focusRow: nr,
          focusCol: nc,
        });
      }
    },
    [activeSheet, editingCell, editDraft, updateSingleCell]
  );

  const startEditingCell = useCallback(
    (rowIdx: number, colIdx: number, initialValue?: string) => {
      if (!activeSheet) return;
      const row = activeSheet.rows[rowIdx];
      const col = activeSheet.columns[colIdx];
      if (!row || !col) return;
      formulaRefSpanRef.current = null;
      activeFormulaInputTargetRef.current = 'cell';
      setSelection({
        mode: 'cells',
        anchorRow: rowIdx,
        anchorCol: colIdx,
        focusRow: rowIdx,
        focusCol: colIdx,
      });
      setEditingCell({ rowIdx, colIdx });
      setEditDraft(initialValue !== undefined ? initialValue : (row.cells[col.id]?.value ?? ''));
    },
    [activeSheet]
  );

  const isFormulaEditing = Boolean(editingCell && editDraft.trimStart().startsWith('='));

  const formulaRefHighlights = useMemo(
    () => (isFormulaEditing ? extractFormulaReferences(editDraft) : []),
    [isFormulaEditing, editDraft]
  );

  const liveFormulaPreview = useMemo(() => {
    if (!isFormulaEditing || !activeSheet) return '';
    return evaluateCell(editDraft.trimStart(), activeSheet.columns, activeSheet.rows);
  }, [isFormulaEditing, editDraft, activeSheet]);

  const getActiveFormulaInputEl = () =>
    activeFormulaInputTargetRef.current === 'fx'
      ? formulaInputRef.current
      : inlineCellInputRef.current;

  const insertOrReplaceFormulaToken = useCallback(
    (
      token: string,
      nextSpanAnchor?: { rowIdx: number; colIdx: number },
      forceNewInsert = false
    ) => {
      const inputEl = getActiveFormulaInputEl();
      const existingSpan = formulaRefSpanRef.current;
      let nextDraft = editDraft;
      let nextCaret = editDraft.length;

      if (
        !forceNewInsert &&
        existingSpan &&
        existingSpan.start >= 0 &&
        existingSpan.end <= editDraft.length
      ) {
        nextDraft =
          editDraft.slice(0, existingSpan.start) + token + editDraft.slice(existingSpan.end);
        nextCaret = existingSpan.start + token.length;
        formulaRefSpanRef.current = nextSpanAnchor
          ? {
              start: existingSpan.start,
              end: nextCaret,
              anchorRow: nextSpanAnchor.rowIdx,
              anchorCol: nextSpanAnchor.colIdx,
            }
          : null;
      } else {
        const selStart = inputEl?.selectionStart ?? editDraft.length;
        const selEnd = inputEl?.selectionEnd ?? selStart;
        nextDraft = editDraft.slice(0, selStart) + token + editDraft.slice(selEnd);
        nextCaret = selStart + token.length;
        formulaRefSpanRef.current = nextSpanAnchor
          ? {
              start: selStart,
              end: nextCaret,
              anchorRow: nextSpanAnchor.rowIdx,
              anchorCol: nextSpanAnchor.colIdx,
            }
          : null;
      }

      setEditDraft(nextDraft);
      window.requestAnimationFrame(() => {
        const el = getActiveFormulaInputEl();
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [editDraft]
  );

  const handleInsertFormulaSignOrFunc = useCallback(
    (snippet: string) => {
      formulaRefSpanRef.current = null;
      if (!editingCell && activeAnchorCell) {
        activeFormulaInputTargetRef.current = 'fx';
        const starter = snippet.startsWith('=') ? snippet : `=${snippet}`;
        setEditingCell({ rowIdx: activeAnchorCell.rowIdx, colIdx: activeAnchorCell.colIdx });
        setEditDraft(starter);
        window.requestAnimationFrame(() => {
          const el = formulaInputRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(starter.length, starter.length);
          }
        });
        return;
      }
      insertOrReplaceFormulaToken(snippet, undefined, true);
    },
    [editingCell, activeAnchorCell, insertOrReplaceFormulaToken]
  );

  // Shift all formulas in all rows during structural insert/delete
  const rewriteSheetFormulas = (
    rows: SheetRow[],
    columns: SheetColumn[],
    kind: 'row' | 'col',
    op: 'insert' | 'delete',
    atIndex: number
  ): SheetRow[] => {
    return rows.map((r) => {
      let changed = false;
      const nextCells: Record<string, SheetCell> = { ...r.cells };
      for (const col of columns) {
        const cell = nextCells[col.id];
        if (cell?.value?.startsWith('=')) {
          const shifted = shiftFormulaOnStructureChange(cell.value, kind, op, atIndex);
          if (shifted !== cell.value) {
            nextCells[col.id] = { ...cell, value: shifted };
            changed = true;
          }
        }
      }
      return changed ? { ...r, cells: nextCells } : r;
    });
  };

  // Structural Insert / Delete Rows
  const handleInsertRows = useCallback(
    (position: 'above' | 'below', countOverride?: number) => {
      if (!activeSheet) return;
      const maxInsert = Math.max(0, 150 - activeSheet.rows.length);
      if (maxInsert <= 0) return;

      const selectedCount = Math.max(1, clampedSelection.maxRow - clampedSelection.minRow + 1);
      const count = Math.min(maxInsert, countOverride ?? selectedCount);
      const atIndex =
        position === 'above' ? clampedSelection.minRow : clampedSelection.maxRow + 1;

      let workingRows = [...activeSheet.rows];
      for (let k = 0; k < count; k++) {
        workingRows = rewriteSheetFormulas(
          workingRows,
          activeSheet.columns,
          'row',
          'insert',
          atIndex
        );
      }

      const created: SheetRow[] = Array.from({ length: count }, (_, idx) => ({
        id: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        cells: {},
      }));
      workingRows.splice(atIndex, 0, ...created);

      commitWithHistory({ ...activeSheet, rows: workingRows });
      setSelection({
        mode: 'rows',
        anchorRow: atIndex,
        anchorCol: 0,
        focusRow: atIndex + count - 1,
        focusCol: activeSheet.columns.length - 1,
      });
    },
    [activeSheet, clampedSelection, commitWithHistory]
  );

  const handleDeleteSelectedRows = useCallback(() => {
    if (!activeSheet || activeSheet.rows.length <= 1) return;
    const { minRow, maxRow } = clampedSelection;
    let workingRows = [...activeSheet.rows];
    for (let idx = maxRow; idx >= minRow; idx--) {
      if (workingRows.length <= 1) break;
      workingRows.splice(idx, 1);
      workingRows = rewriteSheetFormulas(workingRows, activeSheet.columns, 'row', 'delete', idx);
    }
    commitWithHistory({ ...activeSheet, rows: workingRows });
    const nextIdx = Math.min(minRow, workingRows.length - 1);
    setSelection({
      mode: 'cells',
      anchorRow: nextIdx,
      anchorCol: clampedSelection.anchorCol,
      focusRow: nextIdx,
      focusCol: clampedSelection.anchorCol,
    });
  }, [activeSheet, clampedSelection, commitWithHistory]);

  // Structural Insert / Delete Columns
  const handleInsertColumns = useCallback(
    (position: 'left' | 'right', countOverride?: number) => {
      if (!activeSheet || activeSheet.columns.length >= 30) return;
      const maxInsert = Math.max(0, 30 - activeSheet.columns.length);
      const selectedCount = Math.max(1, clampedSelection.maxCol - clampedSelection.minCol + 1);
      const count = Math.min(maxInsert, countOverride ?? selectedCount);
      const atIndex =
        position === 'left' ? clampedSelection.minCol : clampedSelection.maxCol + 1;

      const createdCols: SheetColumn[] = Array.from({ length: count }, (_, idx) => ({
        id: `col-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: `Coluna ${activeSheet.columns.length + idx + 1}`,
        type: 'text',
        width: DEFAULT_COL_W,
      }));

      const nextCols = [...activeSheet.columns];
      nextCols.splice(atIndex, 0, ...createdCols);

      let workingRows = [...activeSheet.rows];
      for (let k = 0; k < count; k++) {
        workingRows = rewriteSheetFormulas(workingRows, nextCols, 'col', 'insert', atIndex);
      }

      commitWithHistory({ ...activeSheet, columns: nextCols, rows: workingRows });
      setSelection({
        mode: 'cols',
        anchorRow: 0,
        anchorCol: atIndex,
        focusRow: Math.max(0, workingRows.length - 1),
        focusCol: atIndex + count - 1,
      });
    },
    [activeSheet, clampedSelection, commitWithHistory]
  );

  const handleDeleteSelectedColumns = useCallback(() => {
    if (!activeSheet || activeSheet.columns.length <= 1) return;
    const { minCol, maxCol } = clampedSelection;
    let workingCols = [...activeSheet.columns];
    let workingRows = activeSheet.rows.map((r) => ({ ...r, cells: { ...r.cells } }));

    for (let idx = maxCol; idx >= minCol; idx--) {
      if (workingCols.length <= 1) break;
      const removedCol = workingCols[idx];
      workingCols.splice(idx, 1);
      workingRows = workingRows.map((r) => {
        const nextCells = { ...r.cells };
        delete nextCells[removedCol.id];
        return { ...r, cells: nextCells };
      });
      workingRows = rewriteSheetFormulas(workingRows, workingCols, 'col', 'delete', idx);
    }

    commitWithHistory({ ...activeSheet, columns: workingCols, rows: workingRows });
    const nextIdx = Math.min(minCol, workingCols.length - 1);
    setSelection({
      mode: 'cells',
      anchorRow: clampedSelection.anchorRow,
      anchorCol: nextIdx,
      focusRow: clampedSelection.anchorRow,
      focusCol: nextIdx,
    });
    setEditingColId(null);
  }, [activeSheet, clampedSelection, commitWithHistory]);

  const handleUpdateColumn = (colId: string, patch: Partial<SheetColumn>) => {
    if (!activeSheet) return;
    commitWithHistory({
      ...activeSheet,
      columns: activeSheet.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
    });
  };

  // Clear selection range values
  const handleClearSelection = useCallback(() => {
    if (!activeSheet || clampedSelection.maxRow < clampedSelection.minRow) return;
    applyStyleToSelection({ value: '' });
  }, [activeSheet, clampedSelection, applyStyleToSelection]);

  // Sort by column
  const handleSortColumn = useCallback(
    (colIdx: number, direction: 'asc' | 'desc') => {
      if (!activeSheet || activeSheet.rows.length <= 1) return;
      const col = activeSheet.columns[colIdx];
      if (!col) return;

      const sorted = [...activeSheet.rows].sort((a, b) => {
        const rawA = a.cells[col.id]?.value ?? '';
        const rawB = b.cells[col.id]?.value ?? '';
        const evalA = evaluateCell(rawA, activeSheet.columns, activeSheet.rows).trim();
        const evalB = evaluateCell(rawB, activeSheet.columns, activeSheet.rows).trim();

        if (!evalA && !evalB) return 0;
        if (!evalA) return 1;
        if (!evalB) return -1;

        const numA = parseFloat(evalA.replace(',', '.').replace(/[^\d.-]/g, ''));
        const numB = parseFloat(evalB.replace(',', '.').replace(/[^\d.-]/g, ''));
        const bothNum =
          /^-?\d+([.,]\d+)?%?$/.test(evalA.replace(/\s/g, '')) &&
          /^-?\d+([.,]\d+)?%?$/.test(evalB.replace(/\s/g, '')) &&
          Number.isFinite(numA) &&
          Number.isFinite(numB);

        const cmp = bothNum
          ? numA - numB
          : evalA.localeCompare(evalB, 'pt-BR', { numeric: true, sensitivity: 'base' });
        return direction === 'asc' ? cmp : -cmp;
      });

      commitWithHistory({ ...activeSheet, rows: sorted });
    },
    [activeSheet, commitWithHistory]
  );

  // Copy / Cut / Paste Range
  const handleCopyRange = useCallback(async () => {
    if (!activeSheet || clampedSelection.maxRow < clampedSelection.minRow) return;
    const { minRow, maxRow, minCol, maxCol } = clampedSelection;
    const copiedGrid: SheetCell[][] = [];
    const tsvLines: string[] = [];

    for (let r = minRow; r <= maxRow; r++) {
      const row = activeSheet.rows[r];
      const cellRow: SheetCell[] = [];
      const tsvCols: string[] = [];
      for (let c = minCol; c <= maxCol; c++) {
        const col = activeSheet.columns[c];
        const cell = row?.cells[col.id] ?? { value: '' };
        cellRow.push({ ...cell });
        tsvCols.push(evaluateCell(cell.value, activeSheet.columns, activeSheet.rows));
      }
      copiedGrid.push(cellRow);
      tsvLines.push(tsvCols.join('\t'));
    }

    internalClipboardRef.current = {
      startRow: minRow,
      startCol: minCol,
      cells: copiedGrid,
    };

    try {
      await navigator.clipboard.writeText(tsvLines.join('\n'));
    } catch {
      // Clipboard API may be restricted without user gesture
    }
  }, [activeSheet, clampedSelection]);

  const handleCutRange = useCallback(async () => {
    await handleCopyRange();
    handleClearSelection();
  }, [handleCopyRange, handleClearSelection]);

  const handlePasteRange = useCallback(async () => {
    if (!activeSheet) return;
    const targetRow = clampedSelection.minRow;
    const targetCol = clampedSelection.minCol;

    let clipText = '';
    try {
      clipText = await navigator.clipboard.readText();
    } catch {
      clipText = '';
    }

    const internal = internalClipboardRef.current;
    // Check if internal clipboard matches clipboard text or if browser clipboard wasn't readable
    if (internal && (!clipText || internal.cells.length > 0)) {
      const internalPlain = internal.cells
        .map((row) =>
          row
            .map((cell) => evaluateCell(cell.value, activeSheet.columns, activeSheet.rows))
            .join('\t')
        )
        .join('\n');
      if (!clipText || clipText.trim() === internalPlain.trim()) {
        const dRow = targetRow - internal.startRow;
        const dCol = targetCol - internal.startCol;
        const neededRows = Math.min(150, targetRow + internal.cells.length);
        const workingRows = [...activeSheet.rows];
        while (workingRows.length < neededRows) {
          workingRows.push({
            id: `row-${Date.now()}-${workingRows.length}`,
            cells: {},
          });
        }
        for (let dr = 0; dr < internal.cells.length; dr++) {
          const rIdx = targetRow + dr;
          if (rIdx >= workingRows.length) break;
          const nextCells = { ...workingRows[rIdx].cells };
          for (let dc = 0; dc < internal.cells[dr].length; dc++) {
            const cIdx = targetCol + dc;
            if (cIdx >= activeSheet.columns.length) break;
            const colId = activeSheet.columns[cIdx].id;
            const srcCell = internal.cells[dr][dc];
            nextCells[colId] = {
              ...srcCell,
              value: srcCell.value.startsWith('=')
                ? shiftFormulaRelative(srcCell.value, dCol, dRow)
                : srcCell.value,
            };
          }
          workingRows[rIdx] = { ...workingRows[rIdx], cells: nextCells };
        }
        commitWithHistory({ ...activeSheet, rows: workingRows });
        setSelection({
          mode: 'cells',
          anchorRow: targetRow,
          anchorCol: targetCol,
          focusRow: Math.min(workingRows.length - 1, targetRow + internal.cells.length - 1),
          focusCol: Math.min(
            activeSheet.columns.length - 1,
            targetCol + (internal.cells[0]?.length ?? 1) - 1
          ),
        });
        return;
      }
    }

    if (!clipText) return;
    const grid = parseTsvGrid(clipText);
    if (grid.length === 0) return;

    const neededRows = Math.min(150, targetRow + grid.length);
    const workingRows = [...activeSheet.rows];
    while (workingRows.length < neededRows) {
      workingRows.push({
        id: `row-${Date.now()}-${workingRows.length}`,
        cells: {},
      });
    }

    for (let dr = 0; dr < grid.length; dr++) {
      const rIdx = targetRow + dr;
      if (rIdx >= workingRows.length) break;
      const nextCells = { ...workingRows[rIdx].cells };
      for (let dc = 0; dc < grid[dr].length; dc++) {
        const cIdx = targetCol + dc;
        if (cIdx >= activeSheet.columns.length) break;
        const colId = activeSheet.columns[cIdx].id;
        const existing = nextCells[colId] ?? { value: '' };
        nextCells[colId] = { ...existing, value: grid[dr][dc] ?? '' };
      }
      workingRows[rIdx] = { ...workingRows[rIdx], cells: nextCells };
    }
    commitWithHistory({ ...activeSheet, rows: workingRows });
  }, [activeSheet, clampedSelection, commitWithHistory]);

  // Keyboard navigation & shortcuts on the sheet grid
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!activeSheet || activeSheet.rows.length === 0 || activeSheet.columns.length === 0) return;
    if (editingCell || inlineColRenameId) return;
    const targetTag = (e.target as HTMLElement)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;

    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      void handleCopyRange();
      return;
    }
    if (mod && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      void handleCutRange();
      return;
    }
    if (mod && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      void handlePasteRange();
      return;
    }
    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      const targetBold = !activeAnchorCell?.cell.bold;
      applyStyleToSelection({ bold: targetBold });
      return;
    }
    if (mod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      const targetItalic = !activeAnchorCell?.cell.italic;
      applyStyleToSelection({ italic: targetItalic });
      return;
    }
    if (mod && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      const targetU = !activeAnchorCell?.cell.underline;
      applyStyleToSelection({ underline: targetU });
      return;
    }
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      searchInputRef.current?.focus();
      return;
    }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelection({
        mode: 'all',
        anchorRow: 0,
        anchorCol: 0,
        focusRow: activeSheet.rows.length - 1,
        focusCol: activeSheet.columns.length - 1,
      });
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      handleClearSelection();
      return;
    }

    if (e.key === 'F2' || e.key === 'Enter') {
      e.preventDefault();
      startEditingCell(clampedSelection.anchorRow, clampedSelection.anchorCol);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const delta = e.shiftKey ? -1 : 1;
      const nextCol = Math.max(
        0,
        Math.min(activeSheet.columns.length - 1, clampedSelection.anchorCol + delta)
      );
      setSelection({
        mode: 'cells',
        anchorRow: clampedSelection.anchorRow,
        anchorCol: nextCol,
        focusRow: clampedSelection.anchorRow,
        focusCol: nextCol,
      });
      return;
    }

    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight'
    ) {
      e.preventDefault();
      const dR = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      const dC = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;

      if (e.shiftKey) {
        const nextFR = Math.max(
          0,
          Math.min(activeSheet.rows.length - 1, clampedSelection.focusRow + dR)
        );
        const nextFC = Math.max(
          0,
          Math.min(activeSheet.columns.length - 1, clampedSelection.focusCol + dC)
        );
        setSelection((prev) => ({
          ...prev,
          mode: prev.mode === 'all' ? 'cells' : prev.mode,
          focusRow: nextFR,
          focusCol: nextFC,
        }));
      } else {
        const nextR = Math.max(
          0,
          Math.min(activeSheet.rows.length - 1, clampedSelection.anchorRow + dR)
        );
        const nextC = Math.max(
          0,
          Math.min(activeSheet.columns.length - 1, clampedSelection.anchorCol + dC)
        );
        setSelection({
          mode: 'cells',
          anchorRow: nextR,
          anchorCol: nextC,
          focusRow: nextR,
          focusCol: nextC,
        });
      }
      return;
    }

    // Printable character starts editing directly (just like Google Sheets)
    if (e.key.length === 1 && !mod && !e.altKey) {
      e.preventDefault();
      startEditingCell(clampedSelection.anchorRow, clampedSelection.anchorCol, e.key);
    }
  };

  // Create truly blank Google Sheets-style sheet
  const handleCreateBlankSheet = async () => {
    const id = `sheet-${Date.now()}`;
    const cols: SheetColumn[] = [
      { id: 'c1', name: 'Coluna A', type: 'text', width: 170 },
      { id: 'c2', name: 'Coluna B', type: 'text', width: 150 },
      { id: 'c3', name: 'Coluna C', type: 'text', width: 150 },
      { id: 'c4', name: 'Coluna D', type: 'text', width: 150 },
      { id: 'c5', name: 'Coluna E', type: 'text', width: 150 },
    ];
    const emptyRows: SheetRow[] = Array.from({ length: 6 }, (_, i) => ({
      id: `r-${Date.now()}-${i + 1}`,
      cells: {
        c1: { value: '' },
        c2: { value: '' },
        c3: { value: '' },
        c4: { value: '' },
        c5: { value: '' },
      },
    }));
    const blank: StudySpreadsheet = {
      id,
      title: `Planilha ${spreadsheets.length + 1}`,
      description: 'Planilha em branco com fórmulas (=) e edição estilo Google Sheets.',
      accent: 'cobalt',
      updatedAt: new Date().toISOString().slice(0, 10),
      columns: cols,
      rows: emptyRows,
    };
    await onSaveSheet(blank);
    setActiveId(id);
  };

  const handlePickGradingFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setGradingError('O arquivo deve ter no máximo 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setGradingFile({
        name: file.name,
        mimeType: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        base64Data: base64,
      });
      setGradingError(null);
    };
    reader.readAsDataURL(file);
  };

  const buildSheetFromJarvisJson = (
    data: Record<string, unknown>,
    accent: AccentColor
  ): StudySpreadsheet => {
    const rawCols = Array.isArray(data.columns) ? data.columns : [];
    const columns: SheetColumn[] = rawCols.map(
      (c: { name?: string; type?: string }, idx: number) => ({
        id: `gcol-${Date.now()}-${idx}`,
        name: String(c.name || `Coluna ${idx + 1}`),
        type: (['text', 'number', 'status', 'date', 'formula'].includes(String(c.type))
          ? c.type
          : 'text') as ColumnType,
        width: idx === 0 ? 190 : DEFAULT_COL_W,
      })
    );

    const rawRows = Array.isArray(data.rows) ? data.rows : [];
    const rows: SheetRow[] = rawRows.map((rowVals: unknown[], rIdx: number) => {
      const cells: SheetRow['cells'] = {};
      columns.forEach((col, cIdx) => {
        const val = Array.isArray(rowVals) ? String(rowVals[cIdx] ?? '') : '';
        cells[col.id] = {
          value: val,
          bold: cIdx === 0 || val.startsWith('='),
          accent: val.startsWith('=') ? accent : 'none',
        };
      });
      return { id: `grow-${Date.now()}-${rIdx}`, cells };
    });

    return {
      id: `sheet-j-${Date.now()}`,
      title: String(data.title || 'Planilha JARVIS'),
      description: String(data.description || 'Pronta para o Google Sheets.'),
      gradingSummary: data.gradingSummary ? String(data.gradingSummary) : undefined,
      accent,
      columns,
      rows,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
  };

  const handleExtractGradingSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradingFile && !gradingNotes.trim()) {
      setGradingError('Envie uma foto ou PDF do critério de avaliação.');
      return;
    }
    setGradingLoading(true);
    setGradingError(null);

    try {
      const res = await fetch('/api/jarvis/extract-grading', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: gradingFile?.mimeType,
          base64Data: gradingFile?.base64Data,
          notes: gradingNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao analisar critério.');

      const newSheet = buildSheetFromJarvisJson(data, 'pink');
      await onSaveSheet(newSheet);
      setActiveId(newSheet.id);
      setGradingFile(null);
      setGradingNotes('');
      setShowGradingUpload(false);
    } catch (err) {
      setGradingError(err instanceof Error ? err.message : 'Falha ao extrair avaliação.');
    } finally {
      setGradingLoading(false);
    }
  };

  const handleGenerateSheetWithJarvis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiError(null);

    try {
      const res = await fetch('/api/jarvis/spreadsheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: aiPrompt,
          currentSheet: activeSheet
            ? {
                title: activeSheet.title,
                columns: activeSheet.columns.map((c) => c.name),
                rowCount: activeSheet.rows.length,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar planilha.');

      const newSheet = buildSheetFromJarvisJson(data, 'cobalt');
      await onSaveSheet(newSheet);
      setActiveId(newSheet.id);
      setAiPrompt('');
      setShowAiSheet(false);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Erro ao criar planilha com JARVIS.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmExportToGoogleSheets = async () => {
    if (!activeSheet) return;
    setExportingGoogle(true);
    setExportError(null);
    try {
      const { spreadsheetUrl } = await exportSpreadsheetToGoogleSheets(activeSheet, currentFreeze);
      await onSaveSheet({ ...activeSheet, googleSheetUrl: spreadsheetUrl });
      setShowGoogleExportConfirm(false);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Não foi possível exportar para o Google Sheets.'
      );
    } finally {
      setExportingGoogle(false);
    }
  };

  const handleCopyForGoogleSheets = async () => {
    if (!activeSheet) return;
    const tsv = spreadsheetToTsv(activeSheet);
    try {
      await navigator.clipboard.writeText(tsv);
      setCopiedTsv(true);
      window.setTimeout(() => setCopiedTsv(false), 2400);
    } catch {
      handleDownloadCsv();
    }
  };

  const handleDownloadCsv = () => {
    if (!activeSheet) return;
    const csv = spreadsheetToCsv(activeSheet);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSheet.title.toLowerCase().replace(/[^a-z0-9]+/gi, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isCellSelected = (rIdx: number, cIdx: number) => {
    if (clampedSelection.maxRow < clampedSelection.minRow) return false;
    return (
      rIdx >= clampedSelection.minRow &&
      rIdx <= clampedSelection.maxRow &&
      cIdx >= clampedSelection.minCol &&
      cIdx <= clampedSelection.maxCol
    );
  };

  const freezeSummaryText =
    currentFreeze.frozenRows === 0 && currentFreeze.frozenCols === 0
      ? 'Fixar'
      : `Fixar: ${currentFreeze.frozenRows > 0 ? `${currentFreeze.frozenRows}L` : ''}${
          currentFreeze.frozenRows > 0 && currentFreeze.frozenCols > 0 ? ' · ' : ''
        }${currentFreeze.frozenCols > 0 ? `${currentFreeze.frozenCols}C` : ''}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#BE185D] dark:text-[#FF69AA]">
            Planilhas · Google Sheets
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#1B1136] dark:text-[#F6F4EC] mt-1">
            Médias e Planilhas
          </h1>
          <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-1">
            Edição estilo Google Sheets: selecione linhas/colunas, fixe painéis, insira ao lado ou abaixo e exporte.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowAiSheet((v) => !v);
              setShowGradingUpload(false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4F842] text-[#182400] text-xs font-bold hover:bg-[#C3EB2B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            Pedir ao JARVIS
          </button>
          <button
            type="button"
            onClick={handleCreateBlankSheet}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold hover:bg-[#2EE8C2] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova planilha
          </button>
        </div>
      </div>

      {/* JARVIS Sheet Prompt */}
      {showAiSheet && (
        <form
          onSubmit={handleGenerateSheetWithJarvis}
          className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/15 dark:border-white/15 p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              Criar Planilha com o JARVIS
            </h2>
            <button
              type="button"
              onClick={() => setShowAiSheet(false)}
              className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Ex: Controle de simulados com % de Acerto e Meta"
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
            />
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400] text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {aiLoading ? 'Gerando...' : 'Gerar'}
            </button>
          </div>
          {aiError && <p className="text-xs font-bold text-[#C23013] dark:text-[#FF8566]">{aiError}</p>}
        </form>
      )}

      {/* Sheet Switcher Tabs */}
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
        {spreadsheets.map((sheet) => {
          const isActive = activeSheet?.id === sheet.id;
          const theme = ACCENT_THEMES[normalizeAccent(sheet.accent)];
          return (
            <button
              key={sheet.id}
              type="button"
              onClick={() => {
                setActiveId(sheet.id);
                setExportError(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-[#4C3F6E] dark:text-[#B9B0D8]'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-xs ${isActive ? 'bg-[#00D4AA] dark:bg-[#182400]' : theme.barColor}`} />
              {sheet.title}
            </button>
          );
        })}
      </div>

      {/* Active Google Sheets Workspace */}
      {activeSheet ? (
        <div
          ref={menuContainerRef}
          className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 overflow-hidden"
        >
          {/* Title & Export Header */}
          <div className="px-5 sm:px-7 py-4 border-b border-[#1B1136]/10 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              {editingHeader ? (
                <div className="space-y-2 max-w-xl">
                  <input
                    type="text"
                    value={activeSheet.title}
                    onChange={(e) => void onSaveSheet({ ...activeSheet, title: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/15 dark:border-white/15 text-lg font-bold text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                  <input
                    type="text"
                    value={activeSheet.description}
                    onChange={(e) =>
                      void onSaveSheet({ ...activeSheet, description: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/15 dark:border-white/15 text-xs text-[#4C3F6E] dark:text-[#B9B0D8]"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingHeader(false)}
                    className="text-xs font-bold text-[#047857] dark:text-[#2EE8C2] underline cursor-pointer"
                  >
                    Concluir
                  </button>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                      {activeSheet.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditingHeader(true)}
                      className="text-xs font-bold text-[#047857] dark:text-[#2EE8C2] hover:underline cursor-pointer shrink-0"
                    >
                      Renomear
                    </button>
                  </div>
                  <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-0.5 truncate">
                    {activeSheet.gradingSummary
                      ? `Regra: ${activeSheet.gradingSummary}`
                      : activeSheet.description}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  placeholder="Localizar (Ctrl+F)..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-xs text-[#1B1136] dark:text-[#F6F4EC] w-40 focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
                />
              </div>

              {activeSheet.googleSheetUrl && (
                <a
                  href={activeSheet.googleSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir no Sheets
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  setExportError(null);
                  setShowGoogleExportConfirm(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B1136] dark:bg-[#00D4AA] text-[#F5F4EC] dark:text-[#06241D] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Exportar p/ Sheets
              </button>

              <button
                type="button"
                onClick={handleCopyForGoogleSheets}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5F4EC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedTsv ? <Check className="w-3.5 h-3.5 text-[#00B894]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTsv ? 'Copiado!' : 'TSV'}
              </button>

              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5F4EC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>

              {spreadsheets.length > 1 && (
                <button
                  type="button"
                  onClick={() => void onDeleteSheet(activeSheet.id)}
                  aria-label="Excluir planilha"
                  className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] hover:text-[#C23013] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Google Sheets Menubar: Arquivo, Editar, Ver (Fixar), Inserir, Dados + Importar Avaliação */}
          <div className="px-4 sm:px-6 py-2 bg-[#FAF9F5] dark:bg-[#1E1538] border-b border-[#1B1136]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 relative z-40">
            <div className="flex flex-wrap items-center gap-1 text-xs font-semibold text-[#1B1136] dark:text-[#F6F4EC]">
              {/* Arquivo */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
                  className={`px-2.5 py-1 rounded-md hover:bg-[#EAE8DC] dark:hover:bg-[#2C2050] cursor-pointer ${
                    openMenu === 'file' ? 'bg-[#EAE8DC] dark:bg-[#2C2050]' : ''
                  }`}
                >
                  Arquivo
                </button>
                {openMenu === 'file' && (
                  <div className="absolute left-0 top-full mt-1 w-56 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        void handleCreateBlankSheet();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] cursor-pointer"
                    >
                      Nova planilha
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHeader(true);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] cursor-pointer"
                    >
                      Renomear planilha
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowGoogleExportConfirm(true);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] cursor-pointer"
                    >
                      Exportar para Google Sheets
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleDownloadCsv();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] cursor-pointer"
                    >
                      Fazer download (.csv)
                    </button>
                  </div>
                )}
              </div>

              {/* Editar */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'edit' ? null : 'edit'))}
                  className={`px-2.5 py-1 rounded-md hover:bg-[#EAE8DC] dark:hover:bg-[#2C2050] cursor-pointer ${
                    openMenu === 'edit' ? 'bg-[#EAE8DC] dark:bg-[#2C2050]' : ''
                  }`}
                >
                  Editar
                </button>
                {openMenu === 'edit' && (
                  <div className="absolute left-0 top-full mt-1 w-60 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      disabled={undoStack.length === 0}
                      onClick={() => {
                        handleUndo();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between disabled:opacity-40 cursor-pointer"
                    >
                      <span>Desfazer</span>
                      <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+Z</span>
                    </button>
                    <button
                      type="button"
                      disabled={redoStack.length === 0}
                      onClick={() => {
                        handleRedo();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between disabled:opacity-40 cursor-pointer"
                    >
                      <span>Refazer</span>
                      <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+Y</span>
                    </button>
                    <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        void handleCutRange();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Recortar</span>
                      <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+X</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopyRange();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Copiar</span>
                      <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+C</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void handlePasteRange();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Colar</span>
                      <span className="font-mono text-[10px] text-[#7E70A0]">Ctrl+V</span>
                    </button>
                    <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        handleClearSelection();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Limpar seleção</span>
                      <span className="font-mono text-[10px] text-[#7E70A0]">Del</span>
                    </button>
                    <button
                      type="button"
                      disabled={activeSheet.rows.length <= 1}
                      onClick={() => {
                        handleDeleteSelectedRows();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs text-[#C23013] dark:text-[#FF8566] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] disabled:opacity-40 cursor-pointer"
                    >
                      Excluir linha(s) selecionada(s)
                    </button>
                    <button
                      type="button"
                      disabled={activeSheet.columns.length <= 1}
                      onClick={() => {
                        handleDeleteSelectedColumns();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs text-[#C23013] dark:text-[#FF8566] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] disabled:opacity-40 cursor-pointer"
                    >
                      Excluir coluna(s) selecionada(s)
                    </button>
                  </div>
                )}
              </div>

              {/* Ver (Fixar) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
                  className={`px-2.5 py-1 rounded-md hover:bg-[#EAE8DC] dark:hover:bg-[#2C2050] cursor-pointer ${
                    openMenu === 'view' ? 'bg-[#EAE8DC] dark:bg-[#2C2050]' : ''
                  }`}
                >
                  Ver
                </button>
                {openMenu === 'view' && (
                  <div className="absolute left-0 top-full mt-1 w-64 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl py-2 z-50">
                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#7E70A0]">
                      Fixar linhas (horizontal)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 0 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Nenhuma linha</span>
                      {currentFreeze.frozenRows === 0 && <Check className="w-3.5 h-3.5 text-[#00B894]" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 1 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>1 linha</span>
                      {currentFreeze.frozenRows === 1 && <Check className="w-3.5 h-3.5 text-[#00B894]" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 2 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>2 linhas</span>
                      {currentFreeze.frozenRows === 2 && <Check className="w-3.5 h-3.5 text-[#00B894]" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: clampedSelection.anchorRow + 1 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Até a linha atual (L{clampedSelection.anchorRow + 1})</span>
                      {currentFreeze.frozenRows === clampedSelection.anchorRow + 1 && (
                        <Check className="w-3.5 h-3.5 text-[#00B894]" />
                      )}
                    </button>

                    <div className="my-1.5 border-t border-[#1B1136]/10 dark:border-white/10" />

                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#7E70A0]">
                      Fixar colunas (vertical)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: 0 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Nenhuma coluna</span>
                      {currentFreeze.frozenCols === 0 && <Check className="w-3.5 h-3.5 text-[#00B894]" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: 1 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>1 coluna</span>
                      {currentFreeze.frozenCols === 1 && <Check className="w-3.5 h-3.5 text-[#00B894]" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: 2 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>2 colunas</span>
                      {currentFreeze.frozenCols === 2 && <Check className="w-3.5 h-3.5 text-[#00B894]" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: clampedSelection.anchorCol + 1 });
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex justify-between cursor-pointer"
                    >
                      <span>Até a coluna atual ({colIndexToLetter(clampedSelection.anchorCol)})</span>
                      {currentFreeze.frozenCols === clampedSelection.anchorCol + 1 && (
                        <Check className="w-3.5 h-3.5 text-[#00B894]" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Inserir */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'insert' ? null : 'insert'))}
                  className={`px-2.5 py-1 rounded-md hover:bg-[#EAE8DC] dark:hover:bg-[#2C2050] cursor-pointer ${
                    openMenu === 'insert' ? 'bg-[#EAE8DC] dark:bg-[#2C2050]' : ''
                  }`}
                >
                  Inserir
                </button>
                {openMenu === 'insert' && (
                  <div className="absolute left-0 top-full mt-1 w-60 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertRows('above', 1);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-[#00B894]" />
                      Linha acima (L{clampedSelection.minRow + 1})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertRows('below', 1);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-[#00B894]" />
                      Linha embaixo (L{clampedSelection.maxRow + 1})
                    </button>
                    <div className="my-1 border-t border-[#1B1136]/10 dark:border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertColumns('left', 1);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[#00B894]" />
                      Coluna à esquerda ({colIndexToLetter(clampedSelection.minCol)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertColumns('right', 1);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5 text-[#00B894]" />
                      Coluna à direita ({colIndexToLetter(clampedSelection.maxCol)})
                    </button>
                  </div>
                )}
              </div>

              {/* Dados */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'data' ? null : 'data'))}
                  className={`px-2.5 py-1 rounded-md hover:bg-[#EAE8DC] dark:hover:bg-[#2C2050] cursor-pointer ${
                    openMenu === 'data' ? 'bg-[#EAE8DC] dark:bg-[#2C2050]' : ''
                  }`}
                >
                  Dados
                </button>
                {openMenu === 'data' && (
                  <div className="absolute left-0 top-full mt-1 w-64 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        handleSortColumn(clampedSelection.anchorCol, 'asc');
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-[#00B894]" />
                      Classificar coluna {colIndexToLetter(clampedSelection.anchorCol)} (A → Z)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleSortColumn(clampedSelection.anchorCol, 'desc');
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#E2FBF4] dark:hover:bg-[#231A40] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-[#00B894]" />
                      Classificar coluna {colIndexToLetter(clampedSelection.anchorCol)} (Z → A)
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right-aligned Importar Avaliação + Comandos */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCommandsHelp((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#00B894]" />
                Fórmulas
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowGradingUpload((v) => !v);
                  setShowAiSheet(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EC2B7E] text-white text-xs font-bold hover:bg-[#C91D67] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileUp className="w-3.5 h-3.5" />
                Importar Avaliação (Foto/PDF)
              </button>
            </div>
          </div>

          {/* Formatting & Structure Icon Toolbar (Google Sheets style) */}
          <div className="px-4 sm:px-6 py-2.5 bg-[#F5F4EC] dark:bg-[#231A40] border-b border-[#1B1136]/10 dark:border-white/10 flex flex-wrap items-center gap-1.5 relative z-30">
            {/* Undo / Redo */}
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Desfazer (Ctrl+Z)"
              className="p-1.5 rounded-md hover:bg-white dark:hover:bg-[#18112D] text-[#1B1136] dark:text-[#F6F4EC] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Refazer (Ctrl+Y)"
              className="p-1.5 rounded-md hover:bg-white dark:hover:bg-[#18112D] text-[#1B1136] dark:text-[#F6F4EC] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <span className="h-5 w-px bg-[#1B1136]/12 dark:bg-white/15 mx-1" />

            {/* Number Formats */}
            <button
              type="button"
              onClick={() =>
                applyStyleToSelection((c) => ({
                  format: c.format === 'currency' ? 'auto' : 'currency',
                }))
              }
              title="Formatar como Moeda (R$)"
              className={`p-1.5 rounded-md text-xs font-bold cursor-pointer ${
                activeAnchorCell?.cell.format === 'currency'
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                applyStyleToSelection((c) => ({
                  format: c.format === 'percent' ? 'auto' : 'percent',
                }))
              }
              title="Formatar como Porcentagem (%)"
              className={`p-1.5 rounded-md text-xs font-bold cursor-pointer ${
                activeAnchorCell?.cell.format === 'percent'
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <Percent className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                applyStyleToSelection((c) => ({
                  decimals: Math.max(0, (c.decimals ?? 2) - 1),
                  format: c.format ?? 'number',
                }))
              }
              title="Diminuir casas decimais"
              className="px-1.5 py-1 rounded-md text-[11px] font-mono font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D] cursor-pointer"
            >
              .0-
            </button>
            <button
              type="button"
              onClick={() =>
                applyStyleToSelection((c) => ({
                  decimals: Math.min(4, (c.decimals ?? 1) + 1),
                  format: c.format ?? 'number',
                }))
              }
              title="Aumentar casas decimais"
              className="px-1.5 py-1 rounded-md text-[11px] font-mono font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D] cursor-pointer"
            >
              .0+
            </button>
            <button
              type="button"
              onClick={() =>
                applyStyleToSelection({
                  format: 'auto' as CellNumberFormat,
                  decimals: undefined,
                })
              }
              title="Formato Automático"
              className="px-1.5 py-1 rounded-md text-[11px] font-mono font-bold text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-white dark:hover:bg-[#18112D] cursor-pointer"
            >
              123
            </button>

            <span className="h-5 w-px bg-[#1B1136]/12 dark:bg-white/15 mx-1" />

            {/* Font Styling */}
            <button
              type="button"
              onClick={() => applyStyleToSelection({ bold: !activeAnchorCell?.cell.bold })}
              title="Negrito (Ctrl+B)"
              className={`p-1.5 rounded-md cursor-pointer ${
                activeAnchorCell?.cell.bold
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyStyleToSelection({ italic: !activeAnchorCell?.cell.italic })}
              title="Itálico (Ctrl+I)"
              className={`p-1.5 rounded-md cursor-pointer ${
                activeAnchorCell?.cell.italic
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyStyleToSelection({ underline: !activeAnchorCell?.cell.underline })}
              title="Sublinhado (Ctrl+U)"
              className={`p-1.5 rounded-md cursor-pointer ${
                activeAnchorCell?.cell.underline
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>

            {/* Text Color Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'textColor' ? null : 'textColor'))}
                title="Cor do texto"
                className="p-1.5 rounded-md text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D] cursor-pointer flex items-center gap-0.5"
              >
                <Type className="w-3.5 h-3.5" />
                <span
                  className="w-2.5 h-1 rounded-xs"
                  style={{
                    backgroundColor:
                      activeAnchorCell?.cell.textColor && activeAnchorCell.cell.textColor !== 'none'
                        ? activeAnchorCell.cell.textColor
                        : '#00D4AA',
                  }}
                />
              </button>
              {openMenu === 'textColor' && (
                <div className="absolute left-0 top-full mt-1 p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl z-50 flex items-center gap-1.5">
                  {TEXT_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      title={sw.label}
                      onClick={() => {
                        applyStyleToSelection({ textColor: sw.value });
                        setOpenMenu(null);
                      }}
                      className="w-6 h-6 rounded-md border border-[#1B1136]/15 dark:border-white/15 flex items-center justify-center text-[10px] font-bold cursor-pointer"
                      style={sw.value === 'none' ? undefined : { backgroundColor: sw.value }}
                    >
                      {sw.value === 'none' ? '×' : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Fill Color Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'fill' ? null : 'fill'))}
                title="Cor de preenchimento"
                className="p-1.5 rounded-md text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D] cursor-pointer flex items-center gap-0.5"
              >
                <PaintBucket className="w-3.5 h-3.5" />
                <span
                  className="w-2.5 h-1 rounded-xs"
                  style={{
                    backgroundColor:
                      activeAnchorCell?.cell.bgColor && activeAnchorCell.cell.bgColor !== 'none'
                        ? activeAnchorCell.cell.bgColor
                        : '#D4F842',
                  }}
                />
              </button>
              {openMenu === 'fill' && (
                <div className="absolute left-0 top-full mt-1 p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl z-50 flex items-center gap-1.5">
                  {FILL_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      title={sw.label}
                      onClick={() => {
                        applyStyleToSelection({ bgColor: sw.value, accent: 'none' });
                        setOpenMenu(null);
                      }}
                      className="w-6 h-6 rounded-md border border-[#1B1136]/15 dark:border-white/15 flex items-center justify-center text-[10px] font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer"
                      style={sw.value === 'none' ? undefined : { backgroundColor: sw.value }}
                    >
                      {sw.value === 'none' ? '×' : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span className="h-5 w-px bg-[#1B1136]/12 dark:bg-white/15 mx-1" />

            {/* Alignment */}
            <button
              type="button"
              onClick={() => applyStyleToSelection({ align: 'left' })}
              title="Alinhar à esquerda"
              className={`p-1.5 rounded-md cursor-pointer ${
                activeAnchorCell?.cell.align === 'left'
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyStyleToSelection({ align: 'center' })}
              title="Centralizar"
              className={`p-1.5 rounded-md cursor-pointer ${
                activeAnchorCell?.cell.align === 'center'
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyStyleToSelection({ align: 'right' })}
              title="Alinhar à direita"
              className={`p-1.5 rounded-md cursor-pointer ${
                activeAnchorCell?.cell.align === 'right'
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#1B1136] dark:text-[#F6F4EC] hover:bg-white dark:hover:bg-[#18112D]'
              }`}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>

            <span className="h-5 w-px bg-[#1B1136]/12 dark:bg-white/15 mx-1" />

            {/* Quick Insert Col Left/Right & Row Above/Below */}
            <button
              type="button"
              onClick={() => handleInsertColumns('left', 1)}
              title="Inserir coluna à esquerda"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[11px] font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:border-[#00D4AA] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3 h-3 text-[#00B894]" />
              Col
            </button>
            <button
              type="button"
              onClick={() => handleInsertColumns('right', 1)}
              title="Inserir coluna à direita (ao lado)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[11px] font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:border-[#00D4AA] cursor-pointer whitespace-nowrap"
            >
              Col
              <ArrowRight className="w-3 h-3 text-[#00B894]" />
            </button>
            <button
              type="button"
              onClick={() => handleInsertRows('above', 1)}
              title="Inserir linha acima"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[11px] font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:border-[#00D4AA] cursor-pointer whitespace-nowrap"
            >
              <ArrowUp className="w-3 h-3 text-[#00B894]" />
              Linha
            </button>
            <button
              type="button"
              onClick={() => handleInsertRows('below', 1)}
              title="Inserir linha embaixo"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[11px] font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:border-[#00D4AA] cursor-pointer whitespace-nowrap"
            >
              Linha
              <ArrowDown className="w-3 h-3 text-[#00B894]" />
            </button>

            <span className="h-5 w-px bg-[#1B1136]/12 dark:bg-white/15 mx-1" />

            {/* Dedicated Freeze Quick Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'freeze' ? null : 'freeze'))}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                  currentFreeze.frozenRows > 0 || currentFreeze.frozenCols > 0
                    ? 'bg-[#D4F842] text-[#182400] border-[#D4F842]'
                    : 'bg-white dark:bg-[#18112D] border-[#1B1136]/12 dark:border-white/12 text-[#1B1136] dark:text-[#F6F4EC]'
                }`}
              >
                <Lock className="w-3 h-3" />
                {freezeSummaryText}
                <ChevronDown className="w-3 h-3" />
              </button>

              {openMenu === 'freeze' && (
                <div className="absolute right-0 sm:left-0 top-full mt-1 w-64 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 shadow-xl p-2 z-50 space-y-1">
                  <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-[#7E70A0]">
                    Fixar linhas
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 0 });
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                        currentFreeze.frozenRows === 0
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                          : 'hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                      }`}
                    >
                      0 linhas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 1 });
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                        currentFreeze.frozenRows === 1
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                          : 'hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                      }`}
                    >
                      Só 1 linha
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 2 });
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                        currentFreeze.frozenRows === 2
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                          : 'hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                      }`}
                    >
                      2 linhas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: clampedSelection.anchorRow + 1 });
                        setOpenMenu(null);
                      }}
                      className="px-2 py-1.5 rounded-lg text-xs font-semibold text-left hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#047857] dark:text-[#2EE8C2] cursor-pointer"
                    >
                      Até L{clampedSelection.anchorRow + 1}
                    </button>
                  </div>

                  <p className="px-2 pt-2 text-[10px] font-bold uppercase tracking-wider text-[#7E70A0]">
                    Fixar colunas
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: 0 });
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                        currentFreeze.frozenCols === 0
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                          : 'hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                      }`}
                    >
                      0 colunas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: 1 });
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                        currentFreeze.frozenCols === 1
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                          : 'hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                      }`}
                    >
                      Só 1 coluna
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: 2 });
                        setOpenMenu(null);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                        currentFreeze.frozenCols === 2
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                          : 'hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                      }`}
                    >
                      2 colunas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenCols: clampedSelection.anchorCol + 1 });
                        setOpenMenu(null);
                      }}
                      className="px-2 py-1.5 rounded-lg text-xs font-semibold text-left hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] text-[#047857] dark:text-[#2EE8C2] cursor-pointer"
                    >
                      Até Col {colIndexToLetter(clampedSelection.anchorCol)}
                    </button>
                  </div>

                  {(currentFreeze.frozenRows > 0 || currentFreeze.frozenCols > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSheetFreeze({ frozenRows: 0, frozenCols: 0 });
                        setOpenMenu(null);
                      }}
                      className="w-full mt-1 px-2 py-1.5 rounded-lg text-xs font-bold text-[#C23013] dark:text-[#FF8566] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Desafixar tudo
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Name Box + Formula Bar (fx) */}
          <div className="px-4 sm:px-6 py-2 bg-white dark:bg-[#18112D] border-b border-[#1B1136]/10 dark:border-white/10 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="font-mono text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] bg-[#F5F4EC] dark:bg-[#231A40] px-2.5 py-1.5 rounded-md border border-[#1B1136]/12 dark:border-white/12 tabular-nums min-w-[78px] text-center truncate">
                {selectionLabel}
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!activeAnchorCell) return;
                  if (!isFormulaEditing) {
                    activeFormulaInputTargetRef.current = 'fx';
                    formulaRefSpanRef.current = null;
                    setEditingCell({
                      rowIdx: activeAnchorCell.rowIdx,
                      colIdx: activeAnchorCell.colIdx,
                    });
                    const cur = activeAnchorCell.cell.value;
                    const nextVal = cur.startsWith('=') ? cur : '=';
                    setEditDraft(nextVal);
                    window.requestAnimationFrame(() => {
                      if (formulaInputRef.current) {
                        formulaInputRef.current.focus();
                        formulaInputRef.current.setSelectionRange(nextVal.length, nextVal.length);
                      }
                    });
                  }
                }}
                title="Iniciar fórmula com ="
                className={`px-2 py-1 rounded-md font-mono text-xs font-bold cursor-pointer transition-colors ${
                  isFormulaEditing
                    ? 'bg-[#00D4AA] text-[#06241D]'
                    : 'bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] hover:bg-[#00D4AA] hover:text-[#06241D]'
                }`}
              >
                fx =
              </button>
              <input
                ref={formulaInputRef}
                type="text"
                disabled={!activeAnchorCell}
                value={
                  editingCell
                    ? editDraft
                    : (activeAnchorCell?.cell.value ?? '')
                }
                onMouseDown={() => {
                  formulaRefSpanRef.current = null;
                }}
                onFocus={() => {
                  activeFormulaInputTargetRef.current = 'fx';
                  if (!editingCell && activeAnchorCell) {
                    setEditingCell({
                      rowIdx: activeAnchorCell.rowIdx,
                      colIdx: activeAnchorCell.colIdx,
                    });
                    setEditDraft(activeAnchorCell.cell.value);
                  }
                }}
                onChange={(e) => {
                  formulaRefSpanRef.current = null;
                  if (!activeAnchorCell) return;
                  if (!editingCell) {
                    setEditingCell({
                      rowIdx: activeAnchorCell.rowIdx,
                      colIdx: activeAnchorCell.colIdx,
                    });
                  }
                  setEditDraft(e.target.value);
                }}
                onBlur={(e) => {
                  if (e.relatedTarget === inlineCellInputRef.current) return;
                  if (editingCell) commitInlineEdit();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (editingCell) commitInlineEdit('down');
                    gridViewportRef.current?.focus();
                  } else if (e.key === 'Tab') {
                    e.preventDefault();
                    if (editingCell) commitInlineEdit(e.shiftKey ? 'left' : 'right');
                    gridViewportRef.current?.focus();
                  } else if (e.key === 'Escape') {
                    formulaRefSpanRef.current = null;
                    setEditingCell(null);
                    gridViewportRef.current?.focus();
                  }
                }}
                placeholder="Digite = e clique nas células para somar, multiplicar, dividir... (ex: =B1*0,4 + C1*0,6)"
                className="flex-1 px-3 py-1.5 rounded-md bg-[#FAF9F5] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 font-mono text-xs text-[#1B1136] dark:text-[#F6F4EC] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
              />
            </div>

            {isFormulaEditing && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#1B1136]/8 dark:border-white/8">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#047857] dark:text-[#2EE8C2] mr-1">
                    Clique ou arraste células · Sinais:
                  </span>
                  {FORMULA_SIGNS.map((sign) => (
                    <button
                      key={sign}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertFormulaSignOrFunc(sign)}
                      className="min-w-[26px] h-7 px-2 rounded-md bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/15 dark:border-white/15 font-mono text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#00D4AA] hover:text-[#06241D] hover:border-transparent cursor-pointer"
                    >
                      {sign}
                    </button>
                  ))}

                  <span className="h-4 w-px bg-[#1B1136]/12 dark:bg-white/15 mx-1" />

                  {FORMULA_QUICK_FUNCS.map((fn) => (
                    <button
                      key={fn.label}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertFormulaSignOrFunc(fn.insert)}
                      className="h-7 px-2 rounded-md bg-[#F1EBFF] dark:bg-[#2A1B4E] text-[11px] font-mono font-bold text-[#6D28D9] dark:text-[#D4F842] hover:bg-[#D4F842] hover:text-[#182400] cursor-pointer"
                    >
                      {fn.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <span className="text-xs font-mono tabular-nums text-[#4C3F6E] dark:text-[#B9B0D8]">
                    Prévia:{' '}
                    <strong className="text-[#1B1136] dark:text-[#F6F4EC]">
                      {liveFormulaPreview || '—'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      commitInlineEdit('down');
                      gridViewportRef.current?.focus();
                    }}
                    className="h-7 px-2.5 rounded-md bg-[#00D4AA] text-[#06241D] text-[11px] font-bold cursor-pointer"
                  >
                    Aplicar (Enter)
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      formulaRefSpanRef.current = null;
                      setEditingCell(null);
                      gridViewportRef.current?.focus();
                    }}
                    className="h-7 px-2 rounded-md bg-[#F5F4EC] dark:bg-[#231A40] text-[11px] font-bold text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
                  >
                    Esc
                  </button>
                </div>
              </div>
            )}
          </div>

          {showGoogleExportConfirm && (
            <div className="px-6 py-4 bg-[#E2FBF4] dark:bg-[#0D382E] border-b border-[#00D4AA]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                  Criar "{activeSheet.title} — DEEP DEEP DEEP" no Google Sheets mantendo linhas/colunas fixas?
                </p>
                {exportError && (
                  <p className="text-xs font-bold text-[#C23013] dark:text-[#FF8566]">{exportError}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGoogleExportConfirm(false)}
                  className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#18112D] text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={exportingGoogle}
                  onClick={handleConfirmExportToGoogleSheets}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#00D4AA] text-[#06241D] text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {exportingGoogle && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {exportingGoogle ? 'Exportando...' : 'Confirmar'}
                </button>
              </div>
            </div>
          )}

          {showGradingUpload && (
            <form
              onSubmit={handleExtractGradingSheet}
              className="px-6 py-5 bg-[#FDEBF3] dark:bg-[#3D142B] border-b border-[#EC2B7E]/25 space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                    Importar Avaliação (Foto ou PDF)
                  </h2>
                  <p className="text-xs text-[#4C3F6E] dark:text-[#E9C5D7] mt-0.5">
                    O JARVIS lê os pesos e cria as fórmulas aqui.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGradingUpload(false)}
                  className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#E9C5D7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,application/pdf"
                    onChange={handlePickGradingFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-5 px-4 rounded-2xl border border-dashed border-[#EC2B7E]/50 bg-white dark:bg-[#18112D] text-center cursor-pointer"
                  >
                    <FileUp className="w-5 h-5 mx-auto mb-1.5 text-[#EC2B7E]" />
                    <p className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                      {gradingFile ? gradingFile.name : 'Foto ou PDF do Professor'}
                    </p>
                  </button>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#E9C5D7]">
                    Detalhes extras (opcional)
                  </span>
                  <textarea
                    rows={3}
                    value={gradingNotes}
                    onChange={(e) => setGradingNotes(e.target.value)}
                    placeholder="Ex: P1 30%, P2 40%, Trabalho 30%"
                    className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                </label>
              </div>

              {gradingError && (
                <p className="text-xs font-bold text-[#BE185D] dark:text-[#FF69AA]">{gradingError}</p>
              )}

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowGradingUpload(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#4C3F6E] dark:text-[#E9C5D7] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={gradingLoading}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#EC2B7E] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {gradingLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {gradingLoading ? 'Calculando...' : 'Gerar planilha'}
                </button>
              </div>
            </form>
          )}

          {showCommandsHelp && (
            <div className="px-6 py-3 bg-[#EAE8DC] dark:bg-[#231A40] border-b border-[#1B1136]/10 dark:border-white/10 flex flex-wrap items-center gap-2">
              {SHEETS_COMMANDS.map((cmd) => (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={() => {
                    if (activeAnchorCell) {
                      updateSingleCell(activeAnchorCell.rowIdx, activeAnchorCell.colIdx, {
                        value: cmd.syntax,
                      });
                    }
                  }}
                  className="px-2.5 py-1 rounded-md bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-[11px] font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer"
                >
                  {cmd.label}:{' '}
                  <span className="font-mono text-[#047857] dark:text-[#2EE8C2]">{cmd.syntax}</span>
                </button>
              ))}
            </div>
          )}

          {editingColId &&
            (() => {
              const colIdx = activeSheet.columns.findIndex((c) => c.id === editingColId);
              const col = activeSheet.columns[colIdx];
              if (!col) return null;
              return (
                <div className="px-6 py-3 bg-[#E2FBF4] dark:bg-[#0D382E] border-b border-[#1B1136]/10 dark:border-white/10 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                    Coluna {colIndexToLetter(colIdx)}:
                  </span>
                  <input
                    type="text"
                    value={col.name}
                    onChange={(e) => handleUpdateColumn(col.id, { name: e.target.value })}
                    className="px-3 py-1 rounded-lg bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 text-xs text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                  <select
                    value={col.type}
                    onChange={(e) =>
                      handleUpdateColumn(col.id, { type: e.target.value as ColumnType })
                    }
                    className="px-3 py-1 rounded-lg bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 text-xs text-[#1B1136] dark:text-[#F6F4EC]"
                  >
                    <option value="text">Texto</option>
                    <option value="number">Número</option>
                    <option value="formula">Fórmula</option>
                    <option value="status">Status</option>
                    <option value="date">Data</option>
                  </select>
                  {activeSheet.columns.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelection({
                          mode: 'cols',
                          anchorRow: 0,
                          anchorCol: colIdx,
                          focusRow: Math.max(0, activeSheet.rows.length - 1),
                          focusCol: colIdx,
                        });
                        handleDeleteSelectedColumns();
                      }}
                      className="px-3 py-1 rounded-lg bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] text-xs font-bold cursor-pointer"
                    >
                      Excluir coluna
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingColId(null)}
                    className="ml-auto text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              );
            })()}

          {/* Interactive 2D Scrollable Google Sheets Grid */}
          <div
            ref={gridViewportRef}
            tabIndex={0}
            onKeyDown={handleGridKeyDown}
            className="max-h-[540px] overflow-auto relative focus:outline-none select-none bg-white dark:bg-[#18112D]"
          >
            <table
              className="border-collapse table-fixed text-left"
              style={{ width: totalTableWidth }}
            >
              <colgroup>
                <col style={{ width: ROW_HEADER_W }} />
                {colWidths.map((w, idx) => (
                  <col key={activeSheet.columns[idx]?.id ?? idx} style={{ width: w }} />
                ))}
                <col style={{ width: 44 }} />
              </colgroup>

              <thead>
                <tr style={{ height: COL_HEADER_H }} className="bg-[#1B1136] dark:bg-[#231A40] text-[#F5F4EC]">
                  {/* Select-All Corner */}
                  <th
                    style={{ width: ROW_HEADER_W, height: COL_HEADER_H }}
                    onClick={() =>
                      setSelection({
                        mode: 'all',
                        anchorRow: 0,
                        anchorCol: 0,
                        focusRow: Math.max(0, activeSheet.rows.length - 1),
                        focusCol: Math.max(0, activeSheet.columns.length - 1),
                      })
                    }
                    title="Selecionar tudo (Ctrl+A)"
                    className={`sticky top-0 left-0 z-40 border-b border-r border-white/15 cursor-pointer text-center hover:bg-[#2A1D4E] ${
                      clampedSelection.mode === 'all'
                        ? 'bg-[#047857]'
                        : 'bg-[#1B1136] dark:bg-[#231A40]'
                    }`}
                  >
                    <div className="w-3 h-3 mx-auto border-r-2 border-b-2 border-[#00D4AA]/70 rotate-0" />
                  </th>

                  {activeSheet.columns.map((col, cIdx) => {
                    const isColSelected =
                      cIdx >= clampedSelection.minCol &&
                      cIdx <= clampedSelection.maxCol &&
                      (clampedSelection.mode === 'cols' || clampedSelection.mode === 'all');
                    const isColFrozen = cIdx < currentFreeze.frozenCols;
                    const isLastFrozenCol =
                      currentFreeze.frozenCols > 0 && cIdx === currentFreeze.frozenCols - 1;
                    const isRenaming = inlineColRenameId === col.id;

                    return (
                      <th
                        key={col.id}
                        style={{
                          height: COL_HEADER_H,
                          left: isColFrozen ? colLeftOffsets[cIdx] : undefined,
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0 || isRenaming) return;
                          if (e.shiftKey) {
                            setSelection((prev) => ({
                              mode: 'cols',
                              anchorRow: 0,
                              anchorCol: prev.anchorCol,
                              focusRow: Math.max(0, activeSheet.rows.length - 1),
                              focusCol: cIdx,
                            }));
                          } else {
                            setSelection({
                              mode: 'cols',
                              anchorRow: 0,
                              anchorCol: cIdx,
                              focusRow: Math.max(0, activeSheet.rows.length - 1),
                              focusCol: cIdx,
                            });
                            setDragMode('cols');
                          }
                          gridViewportRef.current?.focus();
                        }}
                        onMouseEnter={() => {
                          if (dragMode === 'cols') {
                            setSelection((prev) => ({
                              ...prev,
                              mode: 'cols',
                              focusCol: cIdx,
                            }));
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setInlineColRenameId(col.id);
                          setColRenameDraft(col.name);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!isColSelected) {
                            setSelection({
                              mode: 'cols',
                              anchorRow: 0,
                              anchorCol: cIdx,
                              focusRow: Math.max(0, activeSheet.rows.length - 1),
                              focusCol: cIdx,
                            });
                          }
                          setContextTarget({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'col',
                            rowIdx: 0,
                            colIdx: cIdx,
                            colLabel: colIndexToLetter(cIdx),
                          });
                        }}
                        className={`sticky top-0 ${
                          isColFrozen ? 'z-[35]' : 'z-20'
                        } px-2.5 border-b border-r border-white/15 relative group cursor-pointer transition-colors ${
                          isColSelected
                            ? 'bg-[#0E4A40] dark:bg-[#134E42] text-[#D4F842]'
                            : 'bg-[#1B1136] dark:bg-[#231A40] text-[#F5F4EC] hover:bg-[#2A1D4E]'
                        } ${
                          isLastFrozenCol
                            ? 'border-r-2 border-r-[#00D4AA] dark:border-r-[#D4F842]'
                            : ''
                        }`}
                      >
                        {isRenaming ? (
                          <input
                            type="text"
                            autoFocus
                            value={colRenameDraft}
                            onChange={(e) => setColRenameDraft(e.target.value)}
                            onBlur={() => {
                              if (colRenameDraft.trim()) {
                                handleUpdateColumn(col.id, { name: colRenameDraft.trim() });
                              }
                              setInlineColRenameId(null);
                            }}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') {
                                if (colRenameDraft.trim()) {
                                  handleUpdateColumn(col.id, { name: colRenameDraft.trim() });
                                }
                                setInlineColRenameId(null);
                              } else if (e.key === 'Escape') {
                                setInlineColRenameId(null);
                              }
                            }}
                            className="w-full px-1.5 py-0.5 rounded bg-white text-[#1B1136] text-xs font-bold focus:outline-none"
                          />
                        ) : (
                          <div className="flex items-center justify-between gap-1.5 pr-1">
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span className="font-mono text-[10px] font-bold text-[#00D4AA] shrink-0 tabular-nums">
                                {colIndexToLetter(cIdx)}
                              </span>
                              <span className="text-xs font-bold truncate">{col.name}</span>
                            </div>
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingColId((prev) => (prev === col.id ? null : col.id));
                              }}
                              title="Propriedades da coluna"
                              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/15 shrink-0 cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Column Resize Handle */}
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            const curW = colWidths[cIdx] ?? DEFAULT_COL_W;
                            setResizingCol({
                              colId: col.id,
                              startX: e.clientX,
                              startWidth: curW,
                              liveWidth: curW,
                            });
                          }}
                          title="Arraste para redimensionar"
                          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#00D4AA] transition-colors"
                        />
                      </th>
                    );
                  })}

                  {/* Quick Append Column Header */}
                  <th
                    style={{ height: COL_HEADER_H }}
                    className="sticky top-0 z-20 bg-[#1B1136] dark:bg-[#231A40] border-b border-white/15 text-center"
                  >
                    <button
                      type="button"
                      onClick={() => handleInsertColumns('right', 1)}
                      title="Adicionar coluna ao final"
                      className="p-1.5 rounded-md text-[#00D4AA] hover:bg-white/10 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody>
                {visibleRowEntries.map(({ row, realIdx }) => {
                  const isRowSelected =
                    realIdx >= clampedSelection.minRow &&
                    realIdx <= clampedSelection.maxRow &&
                    (clampedSelection.mode === 'rows' || clampedSelection.mode === 'all');
                  const isRowFrozen = !searchTerm.trim() && realIdx < currentFreeze.frozenRows;
                  const isLastFrozenRow =
                    !searchTerm.trim() &&
                    currentFreeze.frozenRows > 0 &&
                    realIdx === currentFreeze.frozenRows - 1;
                  const stickyTopOffset = isRowFrozen ? COL_HEADER_H + realIdx * ROW_H : undefined;

                  return (
                    <tr key={row.id} style={{ height: ROW_H }}>
                      {/* Row Header */}
                      <td
                        style={{
                          top: stickyTopOffset,
                          height: ROW_H,
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          if (e.shiftKey) {
                            setSelection((prev) => ({
                              mode: 'rows',
                              anchorRow: prev.anchorRow,
                              anchorCol: 0,
                              focusRow: realIdx,
                              focusCol: Math.max(0, activeSheet.columns.length - 1),
                            }));
                          } else {
                            setSelection({
                              mode: 'rows',
                              anchorRow: realIdx,
                              anchorCol: 0,
                              focusRow: realIdx,
                              focusCol: Math.max(0, activeSheet.columns.length - 1),
                            });
                            setDragMode('rows');
                          }
                          gridViewportRef.current?.focus();
                        }}
                        onMouseEnter={() => {
                          if (dragMode === 'rows') {
                            setSelection((prev) => ({
                              ...prev,
                              mode: 'rows',
                              focusRow: realIdx,
                            }));
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!isRowSelected) {
                            setSelection({
                              mode: 'rows',
                              anchorRow: realIdx,
                              anchorCol: 0,
                              focusRow: realIdx,
                              focusCol: Math.max(0, activeSheet.columns.length - 1),
                            });
                          }
                          setContextTarget({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'row',
                            rowIdx: realIdx,
                            colIdx: 0,
                            colLabel: 'A',
                          });
                        }}
                        className={`sticky left-0 ${
                          isRowFrozen ? 'z-[25]' : 'z-[15]'
                        } text-center font-mono text-xs border-r border-b border-[#1B1136]/12 dark:border-white/12 tabular-nums cursor-pointer ${
                          isRowSelected
                            ? 'bg-[#00D4AA] text-[#06241D] font-bold'
                            : 'bg-[#F5F4EC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#2E2352]'
                        } ${
                          isLastFrozenRow
                            ? 'border-b-2 border-b-[#00D4AA] dark:border-b-[#D4F842]'
                            : ''
                        }`}
                      >
                        {realIdx + 1}
                      </td>

                      {/* Data Cells */}
                      {activeSheet.columns.map((col, cIdx) => {
                        const cell = row.cells[col.id] ?? { value: '' };
                        const selected = isCellSelected(realIdx, cIdx);
                        const isAnchor =
                          clampedSelection.anchorRow === realIdx &&
                          clampedSelection.anchorCol === cIdx;
                        const isEditingThis =
                          editingCell?.rowIdx === realIdx && editingCell?.colIdx === cIdx;

                        const isColFrozen = cIdx < currentFreeze.frozenCols;
                        const isLastFrozenCol =
                          currentFreeze.frozenCols > 0 && cIdx === currentFreeze.frozenCols - 1;

                        const evaluated = evaluateCell(
                          cell.value,
                          activeSheet.columns,
                          activeSheet.rows
                        );
                        const displayText = formatEvaluatedCell(evaluated, cell);
                        const accentStyle =
                          cell.accent && cell.accent !== 'none'
                            ? ACCENT_THEMES[normalizeAccent(cell.accent)]
                            : null;
                        const isNumeric =
                          col.type === 'number' ||
                          col.type === 'formula' ||
                          cell.format === 'currency' ||
                          cell.format === 'percent';

                        const resolvedAlign =
                          cell.align ?? (isNumeric ? 'right' : 'left');

                        const stickyClasses =
                          isRowFrozen && isColFrozen
                            ? 'sticky z-20'
                            : isRowFrozen
                              ? 'sticky z-10'
                              : isColFrozen
                                ? 'sticky z-10'
                                : 'relative';

                        const hasCustomBg = Boolean(cell.bgColor && cell.bgColor !== 'none');
                        const baseOpaqueBg = hasCustomBg
                          ? ''
                          : accentStyle
                            ? accentStyle.bgSoft
                            : 'bg-white dark:bg-[#18112D]';

                        return (
                          <td
                            key={col.id}
                            style={{
                              top: isRowFrozen ? stickyTopOffset : undefined,
                              left: isColFrozen ? colLeftOffsets[cIdx] : undefined,
                              height: ROW_H,
                              backgroundColor: hasCustomBg ? cell.bgColor : undefined,
                            }}
                            onMouseDown={(e) => {
                              if (e.button !== 0) return;
                              if (isEditingThis) return;

                              // Google Sheets Formula Point-and-Click Mode: clicking a cell inserts/updates its ref in `=...`!
                              if (isFormulaEditing) {
                                e.preventDefault();
                                const refToken = `${colIndexToLetter(cIdx)}${realIdx + 1}`;
                                insertOrReplaceFormulaToken(refToken, {
                                  rowIdx: realIdx,
                                  colIdx: cIdx,
                                });
                                setDragMode('formula');
                                return;
                              }

                              if (editingCell) {
                                commitInlineEdit();
                              }
                              if (e.shiftKey) {
                                setSelection((prev) => ({
                                  mode: 'cells',
                                  anchorRow: prev.anchorRow,
                                  anchorCol: prev.anchorCol,
                                  focusRow: realIdx,
                                  focusCol: cIdx,
                                }));
                              } else {
                                setSelection({
                                  mode: 'cells',
                                  anchorRow: realIdx,
                                  anchorCol: cIdx,
                                  focusRow: realIdx,
                                  focusCol: cIdx,
                                });
                                setDragMode('cells');
                              }
                              gridViewportRef.current?.focus();
                            }}
                            onMouseEnter={() => {
                              if (dragMode === 'formula' && isFormulaEditing && formulaRefSpanRef.current) {
                                const ar = formulaRefSpanRef.current.anchorRow;
                                const ac = formulaRefSpanRef.current.anchorCol;
                                const minR = Math.min(ar, realIdx);
                                const maxR = Math.max(ar, realIdx);
                                const minC = Math.min(ac, cIdx);
                                const maxC = Math.max(ac, cIdx);
                                const token =
                                  minR === maxR && minC === maxC
                                    ? `${colIndexToLetter(minC)}${minR + 1}`
                                    : `${colIndexToLetter(minC)}${minR + 1}:${colIndexToLetter(maxC)}${maxR + 1}`;
                                insertOrReplaceFormulaToken(token, { rowIdx: ar, colIdx: ac });
                                return;
                              }
                              if (dragMode === 'cells') {
                                setSelection((prev) => ({
                                  ...prev,
                                  mode: 'cells',
                                  focusRow: realIdx,
                                  focusCol: cIdx,
                                }));
                              }
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (isFormulaEditing) return;
                              startEditingCell(realIdx, cIdx);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              if (!selected) {
                                setSelection({
                                  mode: 'cells',
                                  anchorRow: realIdx,
                                  anchorCol: cIdx,
                                  focusRow: realIdx,
                                  focusCol: cIdx,
                                });
                              }
                              setContextTarget({
                                x: e.clientX,
                                y: e.clientY,
                                kind: 'cell',
                                rowIdx: realIdx,
                                colIdx: cIdx,
                                colLabel: colIndexToLetter(cIdx),
                              });
                            }}
                            className={`${stickyClasses} p-0 border-r border-b border-[#1B1136]/10 dark:border-white/10 ${baseOpaqueBg} ${
                              isLastFrozenCol
                                ? 'border-r-2 border-r-[#00D4AA] dark:border-r-[#D4F842]'
                                : ''
                            } ${
                              isLastFrozenRow
                                ? 'border-b-2 border-b-[#00D4AA] dark:border-b-[#D4F842]'
                                : ''
                            }`}
                          >
                            {/* Formula Referenced Cell Color-Coded Highlight (Google Sheets style) */}
                            {(() => {
                              if (!isFormulaEditing || isEditingThis) return null;
                              const refMatch = formulaRefHighlights.find(
                                (h) =>
                                  realIdx >= h.minRow &&
                                  realIdx <= h.maxRow &&
                                  cIdx >= h.minCol &&
                                  cIdx <= h.maxCol
                              );
                              if (!refMatch) return null;
                              const color =
                                FORMULA_REF_COLORS[refMatch.colorIndex % FORMULA_REF_COLORS.length];
                              return (
                                <div
                                  style={{
                                    borderColor: color,
                                    backgroundColor: `${color}18`,
                                  }}
                                  className="pointer-events-none absolute inset-0 border-2 border-dashed z-[5]"
                                />
                              );
                            })()}

                            {/* Selection Highlight Tint Overlay (preserves opaque base under sticky cells) */}
                            {selected && !isEditingThis && !isFormulaEditing && (
                              <div
                                className={`pointer-events-none absolute inset-0 ${
                                  isAnchor
                                    ? 'ring-2 ring-inset ring-[#00D4AA] dark:ring-[#D4F842] bg-[#00D4AA]/10'
                                    : 'bg-[#00D4AA]/18 dark:bg-[#00D4AA]/20'
                                }`}
                              />
                            )}

                            {isEditingThis ? (
                              <input
                                ref={inlineCellInputRef}
                                type="text"
                                autoFocus
                                value={editDraft}
                                onMouseDown={() => {
                                  formulaRefSpanRef.current = null;
                                }}
                                onFocus={() => {
                                  activeFormulaInputTargetRef.current = 'cell';
                                }}
                                onChange={(e) => {
                                  formulaRefSpanRef.current = null;
                                  setEditDraft(e.target.value);
                                }}
                                onBlur={(e) => {
                                  if (e.relatedTarget === formulaInputRef.current) return;
                                  commitInlineEdit();
                                }}
                                onKeyDown={(e) => {
                                  e.stopPropagation();
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitInlineEdit(e.shiftKey ? 'up' : 'down');
                                    gridViewportRef.current?.focus();
                                  } else if (e.key === 'Tab') {
                                    e.preventDefault();
                                    commitInlineEdit(e.shiftKey ? 'left' : 'right');
                                    gridViewportRef.current?.focus();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    formulaRefSpanRef.current = null;
                                    setEditingCell(null);
                                    gridViewportRef.current?.focus();
                                  }
                                }}
                                style={{
                                  color:
                                    cell.textColor && cell.textColor !== 'none'
                                      ? cell.textColor
                                      : undefined,
                                }}
                                className={`relative z-10 w-full h-full px-3 bg-white dark:bg-[#140E26] text-sm text-[#1B1136] dark:text-[#F6F4EC] ring-2 ring-inset ring-[#00D4AA] focus:outline-none ${
                                  isNumeric ? 'font-mono tabular-nums' : ''
                                } ${cell.bold ? 'font-bold' : 'font-normal'} ${
                                  cell.italic ? 'italic' : ''
                                } ${cell.underline ? 'underline' : ''}`}
                              />
                            ) : (
                              <div
                                style={{
                                  color:
                                    cell.textColor && cell.textColor !== 'none'
                                      ? cell.textColor
                                      : undefined,
                                }}
                                className={`relative z-10 h-full px-3 flex items-center text-sm truncate ${
                                  resolvedAlign === 'right'
                                    ? 'justify-end'
                                    : resolvedAlign === 'center'
                                      ? 'justify-center'
                                      : 'justify-start'
                                } ${isNumeric ? 'font-mono tabular-nums' : ''} ${
                                  cell.bold ? 'font-bold' : 'font-medium'
                                } ${cell.italic ? 'italic' : ''} ${
                                  cell.underline ? 'underline' : ''
                                } ${
                                  cell.textColor && cell.textColor !== 'none'
                                    ? ''
                                    : accentStyle
                                      ? accentStyle.textAccent
                                      : hasCustomBg
                                        ? 'text-[#1B1136]'
                                        : 'text-[#1B1136] dark:text-[#F6F4EC]'
                                }`}
                              >
                                {displayText || <span className="text-transparent">.</span>}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      {/* Row quick delete cell */}
                      <td className="p-0 border-b border-[#1B1136]/10 dark:border-white/10 text-center bg-white dark:bg-[#18112D]">
                        {activeSheet.rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelection({
                                mode: 'rows',
                                anchorRow: realIdx,
                                anchorCol: 0,
                                focusRow: realIdx,
                                focusCol: activeSheet.columns.length - 1,
                              });
                              const nextRows = activeSheet.rows.filter((_, idx) => idx !== realIdx);
                              const shifted = rewriteSheetFormulas(
                                nextRows,
                                activeSheet.columns,
                                'row',
                                'delete',
                                realIdx
                              );
                              commitWithHistory({ ...activeSheet, rows: shifted });
                            }}
                            aria-label={`Excluir linha ${realIdx + 1}`}
                            className="p-1.5 rounded-md text-[#7E70A0] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] hover:text-[#C23013] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Google Sheets Footer Bar: + Adicionar linhas & Live Selection Aggregation */}
          <div className="px-4 sm:px-6 py-3 bg-[#FAF9F5] dark:bg-[#1E1538] border-t border-[#1B1136]/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
              <button
                type="button"
                onClick={() => {
                  const lastIdx = Math.max(0, activeSheet.rows.length - 1);
                  const maxInsert = Math.max(0, 150 - activeSheet.rows.length);
                  const count = Math.min(maxInsert, Math.max(1, addRowsCount));
                  if (count <= 0) return;
                  const created: SheetRow[] = Array.from({ length: count }, (_, idx) => ({
                    id: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                    cells: {},
                  }));
                  commitWithHistory({ ...activeSheet, rows: [...activeSheet.rows, ...created] });
                  setSelection({
                    mode: 'cells',
                    anchorRow: lastIdx + 1,
                    anchorCol: 0,
                    focusRow: lastIdx + 1,
                    focusCol: 0,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400] font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </button>
              <input
                type="number"
                min={1}
                max={50}
                value={addRowsCount}
                onChange={(e) => setAddRowsCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-[#18112D] border border-[#1B1136]/15 dark:border-white/15 font-mono text-xs text-center text-[#1B1136] dark:text-[#F6F4EC] tabular-nums"
              />
              <span>linhas embaixo</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => handleInsertColumns('right', 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer"
              >
                <Columns3 className="w-3.5 h-3.5 text-[#00B894]" />
                + Coluna ao lado
              </button>
            </div>

            {/* Live Selection Aggregation (Google Sheets bottom-right status) */}
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-[#1B1136] dark:text-[#F6F4EC]">
              {selectionStats ? (
                <>
                  {selectionStats.numericCount > 0 && (
                    <>
                      <span>
                        Soma:{' '}
                        <strong className="text-[#047857] dark:text-[#2EE8C2]">
                          {selectionStats.sum.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span>
                        Média:{' '}
                        <strong>
                          {selectionStats.avg.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span>
                        Mín:{' '}
                        <strong>
                          {selectionStats.min.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span>
                        Máx:{' '}
                        <strong>
                          {selectionStats.max.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                        </strong>
                      </span>
                    </>
                  )}
                  <span className="text-[#4C3F6E] dark:text-[#B9B0D8]">
                    Contagem: {selectionStats.count}
                  </span>
                </>
              ) : (
                <span className="text-[#7E70A0] dark:text-[#8E82B5]">
                  {activeSheet.rows.length} linhas · {activeSheet.columns.length} colunas
                </span>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-12 text-center space-y-5">
          <h3 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
            Nenhuma planilha criada
          </h3>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleCreateBlankSheet}
              className="px-5 py-2.5 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold cursor-pointer"
            >
              Criar planilha
            </button>
            <button
              type="button"
              onClick={() => {
                void handleCreateBlankSheet();
                setShowGradingUpload(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EC2B7E] text-white text-xs font-bold cursor-pointer"
            >
              <FileUp className="w-4 h-4" />
              Importar Avaliação (Foto/PDF)
            </button>
          </div>
        </div>
      )}

      {/* Right-click Context Menu */}
      <SheetContextMenu
        target={contextTarget}
        frozenRows={currentFreeze.frozenRows}
        frozenCols={currentFreeze.frozenCols}
        selectedRowCount={Math.max(1, clampedSelection.maxRow - clampedSelection.minRow + 1)}
        selectedColCount={Math.max(1, clampedSelection.maxCol - clampedSelection.minCol + 1)}
        canDeleteRow={(activeSheet?.rows.length ?? 0) > 1}
        canDeleteCol={(activeSheet?.columns.length ?? 0) > 1}
        onClose={() => setContextTarget(null)}
        onCopy={() => void handleCopyRange()}
        onCut={() => void handleCutRange()}
        onPaste={() => void handlePasteRange()}
        onClear={handleClearSelection}
        onInsertRowAbove={() => handleInsertRows('above')}
        onInsertRowBelow={() => handleInsertRows('below')}
        onInsertColLeft={() => handleInsertColumns('left')}
        onInsertColRight={() => handleInsertColumns('right')}
        onDeleteRows={handleDeleteSelectedRows}
        onDeleteCols={handleDeleteSelectedColumns}
        onFreezeRows={(count) => setSheetFreeze({ frozenRows: count })}
        onFreezeCols={(count) => setSheetFreeze({ frozenCols: count })}
        onSortCol={(cIdx, dir) => handleSortColumn(cIdx, dir)}
      />
    </div>
  );
}
