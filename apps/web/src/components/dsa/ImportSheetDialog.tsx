import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, MenuItem, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';
import { parseCsv, parseDsaSheet, type DsaSheetImportResult, type SheetCell, type SheetParseResult } from '@levelup/shared';
import { useImportDsaSheetMutation } from '../../api/endpoints';
import { errorMessage } from '../../api/base';
import { useToast } from '../ui';

type Sheet = { name: string; rows: SheetCell[][] };

/** exceljs cell value → plain text, or text + hyperlink target. */
function toCell(v: unknown): SheetCell {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v !== 'object') return v as SheetCell;
  const o = v as Record<string, unknown>;
  const text = (x: unknown): string => {
    if (x === null || x === undefined) return '';
    if (typeof x !== 'object') return String(x);
    const r = x as Record<string, unknown>;
    if (Array.isArray(r.richText)) return (r.richText as { text: string }[]).map((p) => p.text).join('');
    if ('result' in r) return text(r.result);
    if ('text' in r) return text(r.text);
    return '';
  };
  if (typeof o.hyperlink === 'string') return { text: text(o.text), url: o.hyperlink };
  return text(o);
}

async function readWorkbook(file: File): Promise<Sheet[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) return [{ name: file.name, rows: parseCsv(await file.text()) }];
  if (!name.endsWith('.xlsx') && !name.endsWith('.xlsm')) throw new Error('Use an .xlsx or .csv file (old .xls: open it in Excel and “Save as” .xlsx).');
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheets: Sheet[] = [];
  wb.eachSheet((ws) => {
    const rows: SheetCell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: SheetCell[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cells[col - 1] = toCell(cell.value);
      });
      rows[n - 1] = Array.from(cells, (c) => c ?? '');
    });
    sheets.push({ name: ws.name, rows: Array.from(rows, (r) => r ?? []) });
  });
  return sheets;
}

export function ImportSheetDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [fileName, setFileName] = useState('');
  const [pasted, setPasted] = useState('');
  const [parsed, setParsed] = useState<SheetParseResult | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [archiveMissing, setArchiveMissing] = useState(true);
  const [preview, setPreview] = useState<DsaSheetImportResult | null>(null);
  const [run, r] = useImportDsaSheetMutation();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setSheets([]);
      setParsed(null);
      setPreview(null);
      setError('');
      setFileName('');
      setPasted('');
    }
  }, [open]);

  // Parse whenever the source changes.
  useEffect(() => {
    const rows = mode === 'paste' ? (pasted.trim() ? parseCsv(pasted) : null) : (sheets[sheetIdx]?.rows ?? null);
    if (!rows) return setParsed(null);
    setParsed(parseDsaSheet(rows));
  }, [mode, pasted, sheets, sheetIdx]);

  // Ask the server what would change (nothing is written).
  const payload = (apply: boolean) => ({ problems: parsed!.problems.map(({ row: _r, ...p }) => p), archiveMissing, apply });
  useEffect(() => {
    setPreview(null);
    if (!parsed?.problems.length) return;
    const t = setTimeout(() => {
      run(payload(false))
        .unwrap()
        .then(setPreview)
        .catch((e) => setError(errorMessage(e)));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, archiveMissing]);

  const pick = async (file?: File | null) => {
    if (!file) return;
    setError('');
    setReading(true);
    setFileName(file.name);
    try {
      const s = await readWorkbook(file);
      setSheets(s);
      // Pick the first sheet that actually has questions.
      setSheetIdx(Math.max(0, s.findIndex((x) => parseDsaSheet(x.rows).problems.length > 0)));
    } catch (e) {
      setSheets([]);
      setError(e instanceof Error ? e.message : 'Could not read this file');
    } finally {
      setReading(false);
    }
  };

  const doImport = () =>
    run(payload(true))
      .unwrap()
      .then((res) => {
        toast(`Imported: ${res.created} new, ${res.updated} updated${res.archived ? `, ${res.archived} archived` : ''}`);
        onClose();
      })
      .catch((e) => toast(errorMessage(e), 'error'));

  const total = parsed?.problems.length ?? 0;
  const done = parsed?.problems.filter((p) => p.progress === 'done').length ?? 0;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Import your DSA sheet</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Columns like <b>Pattern/Status · Question · Link 1 · Link 2 · Link 3</b>. Rows such as “1. Pattern: Two Pointers” become sections, “(easy)” sets difficulty, “Done” marks the problem solved. Re-importing an updated sheet is safe: your attempts, code, notes and reviews are kept and progress never goes backwards.
        </Typography>
        <Tabs value={mode} onChange={(_, v) => setMode(v)} sx={{ mb: 2 }}>
          <Tab value="file" label="Upload file" />
          <Tab value="paste" label="Paste from Excel" />
        </Tabs>
        {mode === 'file' ? (
          <Box
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void pick(e.dataTransfer.files[0]);
            }}
            onClick={() => input.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
            aria-label="Choose an Excel or CSV file"
            sx={{ border: '2px dashed', borderColor: 'divider', borderRadius: 2, p: 3, textAlign: 'center', cursor: 'pointer', '&:hover': { borderColor: 'primary.main', bgcolor: 'action.hover' } }}
          >
            <UploadFileRounded color="primary" sx={{ fontSize: 40 }} />
            <Typography sx={{ fontWeight: 600 }}>{fileName || 'Drop your .xlsx / .csv here, or click to choose'}</Typography>
            <Typography variant="caption" color="text.secondary">
              The file is read in your browser; only the questions are saved.
            </Typography>
            <input ref={input} type="file" hidden accept=".xlsx,.xlsm,.csv,.tsv,.txt" data-testid="sheet-file" onChange={(e) => void pick(e.target.files?.[0])} />
          </Box>
        ) : (
          <TextField multiline minRows={6} maxRows={14} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Select the rows in Excel (with the header row), copy, and paste here" slotProps={{ htmlInput: { 'aria-label': 'Pasted sheet rows' } }} />
        )}
        {reading && <LinearProgress sx={{ mt: 2 }} />}
        {sheets.length > 1 && mode === 'file' && (
          <TextField select label="Worksheet" value={sheetIdx} onChange={(e) => setSheetIdx(Number(e.target.value))} sx={{ mt: 2, maxWidth: 320 }}>
            {sheets.map((s, i) => (
              <MenuItem key={s.name} value={i}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
        {parsed && total === 0 && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            No questions found. Make sure there is a “Question” column (or the question is in the 2nd column).
          </Alert>
        )}
        {parsed && total > 0 && (
          <Box sx={{ mt: 2 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
              <Chip color="primary" label={`${total} questions`} />
              <Chip label={`${parsed.sections.length} patterns`} />
              <Chip color="success" variant="outlined" label={`${done} marked done`} />
              {(['EASY', 'MEDIUM', 'HARD'] as const).map((d) => {
                const n = parsed.problems.filter((p) => p.difficulty === d).length;
                return n ? <Chip key={d} size="small" variant="outlined" label={`${d.toLowerCase()} ${n}`} /> : null;
              })}
            </Stack>
            <Box sx={{ maxHeight: 220, overflowY: 'auto', border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
              {parsed.sections.map((s, i) => (
                <Stack key={s.name} direction="row" justifyContent="space-between" sx={{ px: 1.5, py: 0.75, borderBottom: 1, borderColor: 'divider', '&:last-child': { borderBottom: 0 } }}>
                  <Typography variant="body2">
                    {i + 1}. {s.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {s.done}/{s.total}
                  </Typography>
                </Stack>
              ))}
            </Box>
            {parsed.warnings.length > 0 && (
              <Alert severity="info" sx={{ mt: 1.5 }}>
                {parsed.warnings.slice(0, 4).join(' ')}
                {parsed.warnings.length > 4 && ` …and ${parsed.warnings.length - 4} more.`}
              </Alert>
            )}
            <FormControlLabel
              sx={{ mt: 1.5 }}
              control={<Switch checked={archiveMissing} onChange={(e) => setArchiveMissing(e.target.checked)} />}
              label="Keep only the questions from this sheet (others are archived, not deleted)"
            />
            {preview ? (
              <Alert severity={preview.archived ? 'warning' : 'success'} sx={{ mt: 1 }}>
                {preview.created} new · {preview.updated} updated · {preview.unchanged} unchanged
                {preview.restored ? ` · ${preview.restored} restored from archive` : ''}
                {preview.archived ? ` · ${preview.archived} not in the sheet will be archived: ${preview.archivedTitles.slice(0, 5).join(', ')}${preview.archived > 5 ? '…' : ''}` : ''}
              </Alert>
            ) : (
              <LinearProgress sx={{ mt: 1 }} />
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!preview || r.isLoading || total === 0} onClick={() => void doImport()}>
          Import {total || ''} questions
        </Button>
      </DialogActions>
    </Dialog>
  );
}
