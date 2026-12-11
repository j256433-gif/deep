import type { SheetColumn, SheetRow, StudySpreadsheet } from '../types/study';

export function colIndexToLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let index = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    index = index * 26 + (upper.charCodeAt(i) - 64);
  }
  return index - 1;
}

function parseCellRef(ref: string): { colIdx: number; rowIdx: number } | null {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref.trim());
  if (!match) return null;
  const colIdx = letterToColIndex(match[1]);
  const rowIdx = parseInt(match[2], 10) - 1;
  if (colIdx < 0 || rowIdx < 0) return null;
  return { colIdx, rowIdx };
}

function getRawCellEvaluated(
  columns: SheetColumn[],
  rows: SheetRow[],
  colIdx: number,
  rowIdx: number,
  visited: Set<string>
): string {
  if (rowIdx < 0 || rowIdx >= rows.length || colIdx < 0 || colIdx >= columns.length) {
    return '';
  }
  const col = columns[colIdx];
  const raw = rows[rowIdx]?.cells[col.id]?.value ?? '';
  return evaluateCell(raw, columns, rows, visited);
}

function toNumber(val: string): number {
  const cleaned = String(val ?? '').trim().replace(',', '.');
  if (!cleaned) return 0;
  if (cleaned.endsWith('%')) {
    const p = parseFloat(cleaned.slice(0, -1));
    return Number.isFinite(p) ? p / 100 : 0;
  }
  const n = parseFloat(cleaned.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function isNumericText(val: string): boolean {
  const s = String(val ?? '').trim().replace(',', '.');
  if (!s) return false;
  return /^-?\d+(\.\d+)?%?$/.test(s);
}

function expandRangeStrings(
  startRef: string,
  endRef: string,
  columns: SheetColumn[],
  rows: SheetRow[],
  visited: Set<string>
): string[] {
  const start = parseCellRef(startRef);
  const end = parseCellRef(endRef);
  if (!start || !end) return [];

  const minR = Math.min(start.rowIdx, end.rowIdx);
  const maxR = Math.max(start.rowIdx, end.rowIdx);
  const minC = Math.min(start.colIdx, end.colIdx);
  const maxC = Math.max(start.colIdx, end.colIdx);

  const values: string[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (r < rows.length && c < columns.length) {
        values.push(getRawCellEvaluated(columns, rows, c, r, visited));
      }
    }
  }
  return values;
}

// Split arguments respecting parentheses and quotes
function splitArgs(str: string): string[] {
  const args: string[] = [];
  let current = '';
  let depth = 0;
  let inQuotes = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (!inQuotes && ch === '(') {
      depth++;
      current += ch;
    } else if (!inQuotes && ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (!inQuotes && depth === 0 && (ch === ',' || ch === ';')) {
      args.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') args.push(current.trim());
  return args;
}

function collectRangeNumbers(
  args: string[],
  columns: SheetColumn[],
  rows: SheetRow[],
  visited: Set<string>
): number[] {
  const nums: number[] = [];
  for (const arg of args) {
    if (/^\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+$/i.test(arg)) {
      const [s, e] = arg.split(':');
      for (const v of expandRangeStrings(s, e, columns, rows, visited)) {
        if (v.trim() !== '' && isNumericText(v)) {
          nums.push(toNumber(v));
        }
      }
    } else {
      const val = evalExpr(arg, columns, rows, visited);
      if (String(val).trim() !== '') {
        const n = typeof val === 'number' ? val : toNumber(String(val));
        if (Number.isFinite(n)) nums.push(n);
      }
    }
  }
  return nums;
}

function matchesCriteria(cellVal: string, criteriaRaw: string): boolean {
  const crit = criteriaRaw.trim().replace(/^"(.*)"$/, '$1');
  const opMatch = /^(>=|<=|<>|!=|>|<|=)(.*)$/.exec(crit);
  if (opMatch) {
    const op = opMatch[1];
    const targetStr = opMatch[2].trim();
    const cellNum = toNumber(cellVal);
    const targetNum = toNumber(targetStr);
    const bothNumeric = isNumericText(cellVal) && isNumericText(targetStr);
    if (op === '>=') return bothNumeric && cellNum >= targetNum;
    if (op === '<=') return bothNumeric && cellNum <= targetNum;
    if (op === '>') return bothNumeric && cellNum > targetNum;
    if (op === '<') return bothNumeric && cellNum < targetNum;
    if (op === '<>' || op === '!=') {
      return bothNumeric ? cellNum !== targetNum : cellVal.toLowerCase() !== targetStr.toLowerCase();
    }
    if (op === '=') {
      return bothNumeric ? cellNum === targetNum : cellVal.toLowerCase() === targetStr.toLowerCase();
    }
  }
  if (isNumericText(cellVal) && isNumericText(crit)) {
    return toNumber(cellVal) === toNumber(crit);
  }
  return cellVal.trim().toLowerCase() === crit.toLowerCase();
}

function evalCondition(
  condExpr: string,
  columns: SheetColumn[],
  rows: SheetRow[],
  visited: Set<string>
): boolean {
  const trimmed = condExpr.trim();
  const fnMatch = /^([A-Z_.]+)\((.*)\)$/i.exec(trimmed);
  if (fnMatch) {
    const fn = fnMatch[1].toUpperCase();
    if (fn === 'AND' || fn === 'E') {
      return splitArgs(fnMatch[2]).every((a) => evalCondition(a, columns, rows, visited));
    }
    if (fn === 'OR' || fn === 'OU') {
      return splitArgs(fnMatch[2]).some((a) => evalCondition(a, columns, rows, visited));
    }
  }

  const cmpMatch = /^(.*?)(>=|<=|<>|!=|=|>|<)(.*)$/.exec(trimmed);
  if (!cmpMatch) {
    const v = evalExpr(trimmed, columns, rows, visited);
    return Boolean(v && v !== '0' && String(v).toUpperCase() !== 'FALSE');
  }
  const left = String(evalExpr(cmpMatch[1], columns, rows, visited));
  const op = cmpMatch[2];
  const right = String(evalExpr(cmpMatch[3], columns, rows, visited));
  const bothNum = isNumericText(left) && isNumericText(right);
  const ln = toNumber(left);
  const rn = toNumber(right);

  if (op === '>=') return bothNum ? ln >= rn : left >= right;
  if (op === '<=') return bothNum ? ln <= rn : left <= right;
  if (op === '>') return bothNum ? ln > rn : left > right;
  if (op === '<') return bothNum ? ln < rn : left < right;
  if (op === '<>' || op === '!=') return bothNum ? ln !== rn : left.toLowerCase() !== right.toLowerCase();
  return bothNum ? ln === rn : left.toLowerCase() === right.toLowerCase();
}

function evalExpr(
  rawExpr: string,
  columns: SheetColumn[],
  rows: SheetRow[],
  visited: Set<string>
): string | number {
  const expr = rawExpr.trim();
  if (!expr) return '';

  // String literal
  if (/^"([^"]*)"$/.test(expr)) {
    return expr.slice(1, -1);
  }

  // Handle string concatenation with & outside quotes/parens
  const concatParts: string[] = [];
  let buf = '';
  let depth = 0;
  let inQ = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch === '(') depth++;
    else if (!inQ && ch === ')') depth = Math.max(0, depth - 1);
    else if (!inQ && depth === 0 && ch === '&') {
      concatParts.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (concatParts.length > 0) {
    concatParts.push(buf.trim());
    return concatParts.map((p) => String(evalExpr(p, columns, rows, visited))).join('');
  }

  // Function call (outermost)
  const fnMatch = /^([A-Z_.ÁÉÍÓÚÂÊÔÃÕÇ]+)\((.*)\)$/i.exec(expr);
  if (fnMatch) {
    const fn = fnMatch[1].toUpperCase();
    const args = splitArgs(fnMatch[2]);

    if (fn === 'SUM' || fn === 'SOMA') {
      const nums = collectRangeNumbers(args, columns, rows, visited);
      return nums.reduce((a, b) => a + b, 0);
    }
    if (fn === 'AVERAGE' || fn === 'MEDIA' || fn === 'MÉDIA') {
      const nums = collectRangeNumbers(args, columns, rows, visited);
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    }
    if (fn === 'MEDIAN' || fn === 'MEDIANA') {
      const nums = collectRangeNumbers(args, columns, rows, visited).sort((a, b) => a - b);
      if (!nums.length) return 0;
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 !== 0 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
    }
    if (fn === 'MIN' || fn === 'MÍNIMO') {
      const nums = collectRangeNumbers(args, columns, rows, visited);
      return nums.length ? Math.min(...nums) : 0;
    }
    if (fn === 'MAX' || fn === 'MÁXIMO') {
      const nums = collectRangeNumbers(args, columns, rows, visited);
      return nums.length ? Math.max(...nums) : 0;
    }
    if (fn === 'COUNT' || fn === 'CONT' || fn === 'CONT.NÚM') {
      return collectRangeNumbers(args, columns, rows, visited).length;
    }
    if (fn === 'COUNTA' || fn === 'CONT.VALORES') {
      let count = 0;
      for (const a of args) {
        if (/^\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+$/i.test(a)) {
          const [s, e] = a.split(':');
          count += expandRangeStrings(s, e, columns, rows, visited).filter((v) => v.trim() !== '').length;
        } else if (String(evalExpr(a, columns, rows, visited)).trim() !== '') {
          count++;
        }
      }
      return count;
    }
    if (fn === 'COUNTIF' || fn === 'CONT.SE') {
      const rangeArg = args[0] ?? '';
      const crit = String(evalExpr(args[1] ?? '""', columns, rows, visited));
      const [s, e] = rangeArg.split(':');
      if (!s || !e) return 0;
      return expandRangeStrings(s, e, columns, rows, visited).filter((v) =>
        matchesCriteria(v, crit)
      ).length;
    }
    if (fn === 'SUMIF' || fn === 'SOMASE' || fn === 'AVERAGEIF' || fn === 'MEDIASE') {
      const [s1, e1] = (args[0] ?? '').split(':');
      const crit = String(evalExpr(args[1] ?? '""', columns, rows, visited));
      const [s2, e2] = (args[2] ?? args[0] ?? '').split(':');
      if (!s1 || !e1 || !s2 || !e2) return 0;
      const condVals = expandRangeStrings(s1, e1, columns, rows, visited);
      const sumVals = expandRangeStrings(s2, e2, columns, rows, visited);
      let total = 0;
      let matched = 0;
      for (let i = 0; i < condVals.length; i++) {
        if (matchesCriteria(condVals[i], crit)) {
          total += toNumber(sumVals[i] ?? '0');
          matched++;
        }
      }
      if (fn === 'AVERAGEIF' || fn === 'MEDIASE') {
        return matched ? total / matched : 0;
      }
      return total;
    }
    if (fn === 'IF' || fn === 'SE') {
      const ok = evalCondition(args[0] ?? '', columns, rows, visited);
      return ok
        ? evalExpr(args[1] ?? '""', columns, rows, visited)
        : evalExpr(args[2] ?? '""', columns, rows, visited);
    }
    if (fn === 'AND' || fn === 'E') {
      return args.every((a) => evalCondition(a, columns, rows, visited)) ? 'TRUE' : 'FALSE';
    }
    if (fn === 'OR' || fn === 'OU') {
      return args.some((a) => evalCondition(a, columns, rows, visited)) ? 'TRUE' : 'FALSE';
    }
    if (fn === 'ROUND' || fn === 'ARRED') {
      const n = toNumber(String(evalExpr(args[0] ?? '0', columns, rows, visited)));
      const digits = Math.max(0, Math.min(6, Math.round(toNumber(String(evalExpr(args[1] ?? '0', columns, rows, visited))))));
      const factor = Math.pow(10, digits);
      return Math.round(n * factor) / factor;
    }
    if (fn === 'ABS') {
      return Math.abs(toNumber(String(evalExpr(args[0] ?? '0', columns, rows, visited))));
    }
    if (fn === 'SQRT' || fn === 'RAIZ') {
      return Math.sqrt(Math.max(0, toNumber(String(evalExpr(args[0] ?? '0', columns, rows, visited)))));
    }
    if (fn === 'POWER' || fn === 'POTÊNCIA') {
      const base = toNumber(String(evalExpr(args[0] ?? '0', columns, rows, visited)));
      const exp = toNumber(String(evalExpr(args[1] ?? '1', columns, rows, visited)));
      return Math.pow(base, exp);
    }
    if (fn === 'CONCAT' || fn === 'CONCATENATE' || fn === 'CONCATENAR') {
      return args.map((a) => String(evalExpr(a, columns, rows, visited))).join('');
    }
    if (fn === 'UPPER' || fn === 'MAIÚSCULA') {
      return String(evalExpr(args[0] ?? '', columns, rows, visited)).toUpperCase();
    }
    if (fn === 'LOWER' || fn === 'MINÚSCULA') {
      return String(evalExpr(args[0] ?? '', columns, rows, visited)).toLowerCase();
    }
    if (fn === 'LEN' || fn === 'NÚM.CARACT') {
      return String(evalExpr(args[0] ?? '', columns, rows, visited)).length;
    }
  }

  // Single cell ref
  const singleRef = parseCellRef(expr);
  if (singleRef) {
    const val = getRawCellEvaluated(columns, rows, singleRef.colIdx, singleRef.rowIdx, visited);
    return isNumericText(val) ? toNumber(val) : val;
  }

  // Replace nested function calls & cell references inside arithmetic expression
  let arithmetic = expr;
  // Iteratively evaluate inner function calls (from innermost outward)
  let guard = 0;
  while (/[A-Z_.ÁÉÍÓÚÂÊÔÃÕÇ]+\([^()]*\)/i.test(arithmetic) && guard < 12) {
    arithmetic = arithmetic.replace(/([A-Z_.ÁÉÍÓÚÂÊÔÃÕÇ]+\([^()]*\))/gi, (sub) => {
      const res = evalExpr(sub, columns, rows, visited);
      return typeof res === 'number' ? String(res) : isNumericText(String(res)) ? String(toNumber(String(res))) : '0';
    });
    guard++;
  }

  arithmetic = arithmetic.replace(/\$?([A-Z]+)\$?(\d+)/gi, (match) => {
    const ref = parseCellRef(match);
    if (!ref) return '0';
    const val = getRawCellEvaluated(columns, rows, ref.colIdx, ref.rowIdx, visited);
    return String(toNumber(val));
  });

  // Normalize pt-BR comma decimals (e.g. 0,4 -> 0.4), percentages (10% -> (10/100)), and power (^ -> **)
  arithmetic = arithmetic
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')
    .replace(/\^/g, '**');

  if (/^[0-9+\-*/().\s*]+$/.test(arithmetic)) {
    try {
      const fn = new Function(`"use strict"; return (${arithmetic});`);
      const out = fn();
      if (typeof out === 'number' && Number.isFinite(out)) {
        return out;
      }
    } catch {
      return '#ERRO';
    }
  }

  return isNumericText(expr) ? toNumber(expr) : expr;
}

export interface FormulaRefHighlight {
  token: string;
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
  colorIndex: number;
}

export function extractFormulaReferences(formula: string): FormulaRefHighlight[] {
  if (!formula || !formula.trimStart().startsWith('=')) return [];
  const results: FormulaRefHighlight[] = [];
  const seen = new Set<string>();
  const parts = formula.split(/("[^"]*")/g);

  parts.forEach((part, idx) => {
    if (idx % 2 === 1) return;
    const regex = /(\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?)/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(part)) !== null) {
      const token = m[1].toUpperCase();
      if (seen.has(token)) continue;
      seen.add(token);
      if (token.includes(':')) {
        const [s, e] = token.split(':');
        const p1 = parseCellRef(s);
        const p2 = parseCellRef(e);
        if (p1 && p2) {
          results.push({
            token,
            minRow: Math.min(p1.rowIdx, p2.rowIdx),
            maxRow: Math.max(p1.rowIdx, p2.rowIdx),
            minCol: Math.min(p1.colIdx, p2.colIdx),
            maxCol: Math.max(p1.colIdx, p2.colIdx),
            colorIndex: results.length,
          });
        }
      } else {
        const p = parseCellRef(token);
        if (p) {
          results.push({
            token,
            minRow: p.rowIdx,
            maxRow: p.rowIdx,
            minCol: p.colIdx,
            maxCol: p.colIdx,
            colorIndex: results.length,
          });
        }
      }
    }
  });

  return results;
}

export function evaluateCell(
  rawValue: string,
  columns: SheetColumn[],
  rows: SheetRow[],
  visited: Set<string> = new Set()
): string {
  if (!rawValue || !rawValue.startsWith('=')) {
    return rawValue;
  }

  const expr = rawValue.slice(1).trim();
  if (visited.has(expr)) {
    return '#CICLO';
  }
  const nextVisited = new Set(visited);
  nextVisited.add(expr);

  try {
    const res = evalExpr(expr, columns, rows, nextVisited);
    if (typeof res === 'number') {
      return formatComputedNumber(res);
    }
    return String(res);
  } catch {
    return '#ERRO';
  }
}

function formatComputedNumber(n: number): string {
  if (!Number.isFinite(n)) return '#ERRO';
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/\.00$/, '');
}

/**
 * Translates Portuguese Google Sheets aliases to canonical English Google Sheets functions
 * before pushing USER_ENTERED values via Google Sheets API v4.
 */
export function translateFormulaToGoogleSheets(rawValue: string): string {
  if (!rawValue || !rawValue.startsWith('=')) return rawValue;
  const map: Record<string, string> = {
    SOMA: 'SUM',
    MEDIA: 'AVERAGE',
    MÉDIA: 'AVERAGE',
    MEDIANA: 'MEDIAN',
    MÍNIMO: 'MIN',
    MÁXIMO: 'MAX',
    CONT: 'COUNT',
    'CONT.NÚM': 'COUNT',
    'CONT.VALORES': 'COUNTA',
    'CONT.SE': 'COUNTIF',
    SOMASE: 'SUMIF',
    MEDIASE: 'AVERAGEIF',
    SE: 'IF',
    E: 'AND',
    OU: 'OR',
    ARRED: 'ROUND',
    RAIZ: 'SQRT',
    POTÊNCIA: 'POWER',
    CONCATENAR: 'CONCATENATE',
    MAIÚSCULA: 'UPPER',
    MINÚSCULA: 'LOWER',
    'NÚM.CARACT': 'LEN',
  };
  let out = rawValue;
  for (const [pt, en] of Object.entries(map)) {
    const regex = new RegExp(`\\b${pt.replace('.', '\\.')}\\(`, 'gi');
    out = out.replace(regex, `${en}(`);
  }
  return out;
}

export function spreadsheetToCsv(sheet: StudySpreadsheet): string {
  const escape = (val: string) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = sheet.columns.map((c) => escape(c.name)).join(',');
  const lines = sheet.rows.map((r) =>
    sheet.columns
      .map((c) => escape(evaluateCell(r.cells[c.id]?.value ?? '', sheet.columns, sheet.rows)))
      .join(',')
  );
  return [header, ...lines].join('\n');
}

export function spreadsheetToTsv(sheet: StudySpreadsheet): string {
  const header = sheet.columns.map((c) => c.name).join('\t');
  const lines = sheet.rows.map((r) =>
    sheet.columns
      .map((c) => evaluateCell(r.cells[c.id]?.value ?? '', sheet.columns, sheet.rows).replace(/\t/g, ' '))
      .join('\t')
  );
  return [header, ...lines].join('\n');
}

export function formatEvaluatedCell(
  evaluated: string,
  cell?: { format?: 'auto' | 'number' | 'percent' | 'currency'; decimals?: number }
): string {
  if (!evaluated || evaluated.startsWith('#')) return evaluated;
  const format = cell?.format ?? 'auto';
  const decimals = cell?.decimals;
  if (format === 'auto' && decimals === undefined) {
    return evaluated;
  }
  const clean = evaluated.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?%?$/.test(clean)) {
    return evaluated;
  }
  let num = parseFloat(clean.replace('%', ''));
  if (!Number.isFinite(num)) return evaluated;
  const hadPercent = clean.endsWith('%');
  if (hadPercent && format !== 'percent') {
    num = num / 100;
  }

  const d =
    decimals !== undefined
      ? Math.max(0, Math.min(6, decimals))
      : format === 'currency'
        ? 2
        : format === 'percent'
          ? 1
          : 2;

  if (format === 'currency') {
    return num.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }
  if (format === 'percent') {
    const pctVal = hadPercent ? num : num * 100;
    return `${pctVal.toFixed(d)}%`;
  }
  if (format === 'number' || decimals !== undefined) {
    return num.toFixed(d);
  }
  return evaluated;
}

export function shiftFormulaOnStructureChange(
  rawValue: string,
  kind: 'row' | 'col',
  op: 'insert' | 'delete',
  atIndex: number
): string {
  if (!rawValue || !rawValue.startsWith('=')) return rawValue;

  const transformIndex = (idx: number): number | null => {
    if (op === 'insert') {
      return idx >= atIndex ? idx + 1 : idx;
    }
    if (idx === atIndex) return null;
    return idx > atIndex ? idx - 1 : idx;
  };

  // Preserve string literals while rewriting cell references and ranges
  const parts = rawValue.split(/("[^"]*")/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part; // inside quotes

      // 1. Handle ranges A1:B5
      let updated = part.replace(
        /(\$?)([A-Z]+)(\$?)(\d+):(\$?)([A-Z]+)(\$?)(\d+)/gi,
        (full, dc1, c1, dr1, r1, dc2, c2, dr2, r2) => {
          const ci1 = letterToColIndex(c1);
          const ri1 = parseInt(r1, 10) - 1;
          const ci2 = letterToColIndex(c2);
          const ri2 = parseInt(r2, 10) - 1;

          if (kind === 'row') {
            if (op === 'insert') {
              const nr1 = ri1 >= atIndex ? ri1 + 1 : ri1;
              const nr2 = ri2 >= atIndex ? ri2 + 1 : ri2;
              return `${dc1}${c1}${dr1}${nr1 + 1}:${dc2}${c2}${dr2}${nr2 + 1}`;
            }
            // delete row
            if (ri1 === atIndex && ri2 === atIndex) return '#REF!';
            const nr1 = ri1 > atIndex ? ri1 - 1 : ri1;
            const nr2 = ri2 >= atIndex ? Math.max(nr1, ri2 - 1) : ri2;
            return `${dc1}${c1}${dr1}${nr1 + 1}:${dc2}${c2}${dr2}${nr2 + 1}`;
          }

          if (op === 'insert') {
            const nc1 = ci1 >= atIndex ? ci1 + 1 : ci1;
            const nc2 = ci2 >= atIndex ? ci2 + 1 : ci2;
            return `${dc1}${colIndexToLetter(nc1)}${dr1}${r1}:${dc2}${colIndexToLetter(nc2)}${dr2}${r2}`;
          }
          if (ci1 === atIndex && ci2 === atIndex) return '#REF!';
          const nc1 = ci1 > atIndex ? ci1 - 1 : ci1;
          const nc2 = ci2 >= atIndex ? Math.max(nc1, ci2 - 1) : ci2;
          return `${dc1}${colIndexToLetter(nc1)}${dr1}${r1}:${dc2}${colIndexToLetter(nc2)}${dr2}${r2}`;
        }
      );

      // 2. Handle standalone cell refs
      updated = updated.replace(/(\$?)([A-Z]+)(\$?)(\d+)/gi, (_full, dc, col, dr, row) => {
        const ci = letterToColIndex(col);
        const ri = parseInt(row, 10) - 1;
        if (kind === 'row') {
          const nextRi = transformIndex(ri);
          if (nextRi === null) return '#REF!';
          return `${dc}${col}${dr}${nextRi + 1}`;
        }
        const nextCi = transformIndex(ci);
        if (nextCi === null) return '#REF!';
        return `${dc}${colIndexToLetter(nextCi)}${dr}${row}`;
      });

      return updated;
    })
    .join('');
}

export function shiftFormulaRelative(rawValue: string, dCol: number, dRow: number): string {
  if (!rawValue || !rawValue.startsWith('=') || (dCol === 0 && dRow === 0)) return rawValue;
  const parts = rawValue.split(/("[^"]*")/g);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part.replace(/(\$?)([A-Z]+)(\$?)(\d+)/gi, (_full, dc, col, dr, row) => {
        const ci = letterToColIndex(col);
        const ri = parseInt(row, 10) - 1;
        const nextCi = dc === '$' ? ci : Math.max(0, ci + dCol);
        const nextRi = dr === '$' ? ri : Math.max(0, ri + dRow);
        return `${dc}${colIndexToLetter(nextCi)}${dr}${nextRi + 1}`;
      });
    })
    .join('');
}

export function parseTsvGrid(text: string): string[][] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.endsWith('\n') ? normalized.slice(0, -1).split('\n') : normalized.split('\n');
  return lines.map((line) => line.split('\t'));
}

export function computeSelectionStats(values: string[]): {
  count: number;
  numericCount: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
} {
  let count = 0;
  const nums: number[] = [];
  for (const v of values) {
    const t = String(v ?? '').trim();
    if (t !== '') count++;
    if (isNumericText(t)) {
      nums.push(toNumber(t));
    }
  }
  if (nums.length === 0) {
    return { count, numericCount: 0, sum: 0, avg: 0, min: 0, max: 0 };
  }
  const sum = nums.reduce((a, b) => a + b, 0);
  return {
    count,
    numericCount: nums.length,
    sum,
    avg: sum / nums.length,
    min: Math.min(...nums),
    max: Math.max(...nums),
  };
}
