import { useState, type ClipboardEvent as ReactClipboardEvent } from 'react';
import {
  ArrowLeft,
  Columns3,
  FileCode,
  FileDown,
  FileSpreadsheet,
  LoaderCircle,
  Plus,
  Rows3,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import { friendlyToolError, stripExt } from '../../lib/files';
import { columnName, rowsToJson, toDelimited, toXLSXBlob, type Grid } from '../../lib/spreadsheet';
import { useJobStore } from '../../store/useJobStore';
import { useToastStore } from '../../store/useToastStore';
import type { DocModel } from './docTypes';

function normalizeRows(rows: Grid): Grid {
  const cols = Math.max(1, ...rows.map((row) => row.length));
  const base = rows.length > 0 ? rows : [['']];
  return base.map((row) => Array.from({ length: cols }, (_, index) => row[index] ?? ''));
}

function trimGrid(rows: Grid): Grid {
  const cols = Math.max(1, ...rows.map((row) => row.length));
  const copy = rows.map((row) => Array.from({ length: cols }, (_, index) => row[index] ?? ''));
  while (copy.length > 1 && copy[copy.length - 1].every((cell) => cell.trim() === '')) copy.pop();
  return copy;
}

type ExportKind = 'xlsx' | 'csv' | 'json';

export function SpreadsheetEditor({ model, onClose }: { model: DocModel; onClose: () => void }) {
  const sheet = model.spreadsheet ?? { rows: [['']], sheetName: 'Sheet1' };
  const [rows, setRows] = useState<Grid>(() => normalizeRows(sheet.rows));
  const [exporting, setExporting] = useState<ExportKind | null>(null);

  const addJob = useJobStore((state) => state.addJob);
  const updateJob = useJobStore((state) => state.updateJob);
  const completeJob = useJobStore((state) => state.completeJob);
  const failJob = useJobStore((state) => state.failJob);
  const pushToast = useToastStore((state) => state.push);

  const cols = rows[0]?.length ?? 1;
  const base = stripExt(model.sourceName) || 'spreadsheet';
  const filledCells = rows.reduce((sum, row) => sum + row.filter((cell) => cell.trim() !== '').length, 0);

  const setCell = (r: number, c: number, value: string) => {
    setRows((prev) => prev.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row)));
  };

  const addRow = () => {
    setRows((prev) => {
      const width = Math.max(1, ...prev.map((row) => row.length));
      return [...prev, Array.from({ length: width }, () => '')];
    });
  };

  const addColumn = () => {
    setRows((prev) => prev.map((row) => [...row, '']));
  };

  const handlePaste = (event: ReactClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = event.clipboardData.getData('text/plain');
    if (!text.includes('\n') && !text.includes('\t')) return;
    event.preventDefault();
    const pasted = text
      .replace(/\r\n?/g, '\n')
      .replace(/\n$/, '')
      .split('\n')
      .map((line) => line.split('\t'));
    setRows((prev) => {
      const width = Math.max(prev[0]?.length ?? 1, c + Math.max(1, ...pasted.map((line) => line.length)));
      const next = prev.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ''));
      while (next.length < r + pasted.length) next.push(Array.from({ length: width }, () => ''));
      pasted.forEach((cells, ri) => {
        cells.forEach((value, ci) => {
          if (next[r + ri] && c + ci < width) next[r + ri][c + ci] = value;
        });
      });
      return next.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ''));
    });
  };

  const runExport = async (kind: ExportKind) => {
    if (exporting) return;
    setExporting(kind);
    const meta: Record<ExportKind, { ext: string; label: string; toolId: string; mime: string }> = {
      xlsx: { ext: 'xlsx', label: 'Export Excel', toolId: 'docforge-export-xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      csv: { ext: 'csv', label: 'Export CSV', toolId: 'docforge-export-csv', mime: 'text/csv' },
      json: { ext: 'json', label: 'Export JSON', toolId: 'docforge-export-json', mime: 'application/json' },
    };
    const info = meta[kind];
    const clean = trimGrid(rows);
    if (clean.every((row) => row.every((cell) => cell.trim() === ''))) {
      pushToast('Add some data before exporting.', 'info');
      setExporting(null);
      return;
    }
    const outputName = `${base}-edited.${info.ext}`;
    const jobId = addJob({
      inputName: model.sourceName,
      inputSize: 0,
      module: 'docforge',
      toolId: info.toolId,
      toolLabel: info.label,
    });
    updateJob(jobId, { status: 'processing', progress: 45 });
    try {
      let blob: Blob;
      if (kind === 'xlsx') {
        blob = await toXLSXBlob(clean, sheet.sheetName || 'Sheet1');
      } else if (kind === 'csv') {
        blob = new Blob(['\uFEFF', toDelimited(clean, ',')], { type: 'text/csv;charset=utf-8' });
      } else {
        blob = new Blob([rowsToJson(clean)], { type: info.mime });
      }
      completeJob(jobId, { name: outputName, mime: info.mime, blob });
      pushToast(`${outputName} is ready. Save it from the queue or Recent exports.`, 'success');
    } catch (error) {
      const message = friendlyToolError(error, 'The sheet could not be exported.');
      failJob(jobId, message);
      pushToast(message, 'error');
    } finally {
      setExporting(null);
    }
  };

  const exportButtons: { kind: ExportKind; label: string; short: string; Icon: typeof FileDown }[] = [
    { kind: 'xlsx', label: 'Excel (.xlsx)', short: 'Excel', Icon: FileSpreadsheet },
    { kind: 'csv', label: 'CSV', short: 'CSV', Icon: FileDown },
    { kind: 'json', label: 'JSON', short: 'JSON', Icon: FileCode },
  ];

  return (
    <div className="animate-page-in space-y-4" style={{ ['--accent' as string]: '#a99bff' }}>
      <div className="glass rounded-[24px] p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onClose} className="icon-btn h-9 w-9 shrink-0 rounded-xl" aria-label="Back to DocForge start" title="Open another document" disabled={exporting !== null}>
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0 flex-1 basis-[170px]">
            <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-mist">{model.sourceName}</p>
            <p className="mt-0.5 truncate text-[10.5px] text-fog/60">
              CSV grid editor · {rows.length} {rows.length === 1 ? 'row' : 'rows'} × {cols} {cols === 1 ? 'column' : 'columns'} · {filledCells} filled {filledCells === 1 ? 'cell' : 'cells'}
            </p>
          </div>
          <span className="chip hidden border-aqua/25 text-aqua lg:inline-flex">
            <ShieldCheck size={12} /> Stays in this tab
          </span>
          {exportButtons.map(({ kind, label, short, Icon }) => (
            <button
              key={kind}
              type="button"
              className={`btn btn-sm min-h-[36px] ${kind === 'xlsx' ? 'btn-accent' : 'btn-soft'}`}
              title={label}
              onClick={() => void runExport(kind)}
              disabled={exporting !== null}
            >
              {exporting === kind ? <LoaderCircle size={14} className="animate-spin" /> : <Icon size={14} />}
              <span className="hidden sm:inline">{exporting === kind ? 'Building…' : label}</span>
              <span className="sm:hidden">{short}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="glass overflow-hidden rounded-[26px]">
        <div className="flex flex-col gap-3 border-b border-white/[0.07] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#a99bff]/25 bg-[#a99bff]/10 text-[#c7bcff]">
              <Table2 size={16} />
            </span>
            <div>
              <p className="text-[12.5px] font-semibold text-mist">Edit cells like a spreadsheet</p>
              <p className="mt-0.5 text-[11px] text-fog/60">
                First row becomes the field names for JSON. Paste tab-separated cells to fill a block.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-soft btn-sm min-h-[34px]" onClick={addRow}>
              <Rows3 size={13} /> Add row
            </button>
            <button type="button" className="btn btn-soft btn-sm min-h-[34px]" onClick={addColumn}>
              <Columns3 size={13} /> Add column
            </button>
          </div>
        </div>

        <div className="scroll-slim max-h-[calc(100vh-280px)] min-h-[300px] overflow-auto">
          <table className="w-max min-w-full border-separate border-spacing-0 text-[12.5px]">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 h-9 w-11 min-w-[44px] border-b border-r border-white/[0.09] bg-[#0a1614] px-2 text-center text-[10px] font-bold text-fog/50">
                  #
                </th>
                {Array.from({ length: cols }, (_, c) => (
                  <th
                    key={c}
                    className="sticky top-0 z-20 h-9 min-w-[132px] border-b border-r border-white/[0.08] bg-[#0b1815] px-3 text-left text-[10.5px] font-bold uppercase tracking-[0.12em] text-fog/55"
                  >
                    {columnName(c)}
                  </th>
                ))}
                <th className="sticky top-0 z-20 h-9 w-10 border-b border-white/[0.08] bg-[#0b1815]" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className="group">
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 h-9 border-b border-r border-white/[0.08] px-2 text-center text-[10.5px] font-semibold tabular-nums ${
                      r === 0 ? 'bg-[#12201c] text-[#c7bcff]/80' : 'bg-[#0c1916] text-fog/45'
                    }`}
                  >
                    {r + 1}
                  </th>
                  {Array.from({ length: cols }, (_, c) => (
                    <td
                      key={c}
                      className={`h-9 border-b border-r border-white/[0.06] p-0 ${
                        r === 0 ? 'bg-[#a99bff]/[0.055]' : 'bg-transparent focus-within:bg-[#a99bff]/[0.05]'
                      }`}
                    >
                      <input
                        type="text"
                        value={row[c] ?? ''}
                        onChange={(event) => setCell(r, c, event.target.value)}
                        onPaste={(event) => handlePaste(event, r, c)}
                        aria-label={`Cell ${columnName(c)}${r + 1}`}
                        spellCheck={false}
                        autoComplete="off"
                        placeholder={r === 0 ? `Field ${c + 1}` : ''}
                        className={`h-9 w-full min-w-[132px] bg-transparent px-3 text-[12.5px] text-mist outline-none placeholder:text-fog/30 focus:bg-[#a99bff]/[0.08] focus:ring-1 focus:ring-inset focus:ring-[#a99bff]/70 ${
                          r === 0 ? 'font-bold text-[#e6e0ff]' : ''
                        }`}
                      />
                    </td>
                  ))}
                  <td className="h-9 w-10 border-b border-white/[0.04] bg-transparent" aria-hidden="true" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/[0.07] px-4 py-3 text-[11px] text-fog/55">
          <button type="button" className="btn btn-soft btn-sm !min-h-[30px] !px-2.5 !text-[11px]" onClick={addRow}>
            <Plus size={12} /> Row
          </button>
          <button type="button" className="btn btn-soft btn-sm !min-h-[30px] !px-2.5 !text-[11px]" onClick={addColumn}>
            <Plus size={12} /> Column
          </button>
          <span className="ml-auto hidden items-center gap-1.5 sm:inline-flex">
            <ShieldCheck size={12} className="text-aqua" /> Exports are built in this tab
          </span>
        </div>
      </div>
    </div>
  );
}
