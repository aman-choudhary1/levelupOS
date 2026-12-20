import { useState } from 'react';
import { Box, Button, Chip, Slider, Stack, TextField, Typography, Alert, MenuItem } from '@mui/material';
import { developerPath } from '@levelup/shared';
import { runPython } from '../lib/pythonLab';

export function Lab({
  unit,
  body,
  save,
}: {
  unit: (typeof developerPath)[number] | undefined;
  body: string;
  save: (code: string, pass: boolean) => Promise<void>;
}) {
  const snippets = [...body.matchAll(/```(?:python|py)\s*\n([\s\S]*?)```/gi)].map((m) => m[1]!.trim());
  const [code, setCode] = useState(unit?.starter ?? snippets[0] ?? 'print(sum([1,2,3]))');
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState('');
  const [passed, setPassed] = useState(false);
  const [failed, setFailed] = useState(false);
  function change(s: string) {
    setCode(s);
    setPassed(false);
    setOutput('');
    setFailed(false);
  }
  async function run(check: boolean) {
    setBusy(true);
    setPassed(false);
    setOutput('');
    setFailed(false);
    try {
      const result = await runPython(code, check && unit ? unit.tests : '');
      setOutput(result.output + (result.passed ? 'All checks passed.' : result.output ? '' : 'Finished. Use print() to inspect values.'));
      setPassed(result.passed);
    } catch (e) {
      setFailed(true);
      setOutput((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack spacing={2}>
      <Typography variant="h6">Python lab</Typography>
      <Typography variant="body2">
        MicroPython runs locally in an isolated browser worker. Use basic Python here. For PyTorch, pandas or large models, open the source in
        your development environment.
      </Typography>
      {unit && <Alert severity="info">Stage exercise · {unit.exercise}</Alert>}
      <Stack direction="row" gap={1} flexWrap="wrap">
        {unit && (
          <Button disabled={busy} onClick={() => change(unit.starter)}>
            Reset stage exercise
          </Button>
        )}
        {snippets.length > 0 && (
          <TextField
            select
            size="small"
            value=""
            label="Load lesson code"
            disabled={busy}
            sx={{ minWidth: 230 }}
            onChange={(e) => change(snippets[Number(e.target.value)]!)}
          >
            {snippets.map((s, i) => (
              <MenuItem key={i} value={i}>
                {i + 1} · {s.split('\n')[0]?.slice(0, 38)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Stack>
      <TextField
        multiline
        minRows={7}
        maxRows={20}
        label="Python code"
        disabled={busy}
        value={code}
        onChange={(e) => change(e.target.value)}
        sx={{ '& textarea': { fontFamily: 'monospace', fontSize: 14 } }}
      />
      {unit && (
        <details>
          <summary>Test cases</summary>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{unit.tests}</pre>
        </details>
      )}
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button variant="outlined" disabled={busy || !code.trim()} onClick={() => run(false)}>
          Run code
        </Button>
        {unit && (
          <Button variant="contained" disabled={busy || !code.trim()} onClick={() => run(true)}>
            Run tests
          </Button>
        )}
        <Button disabled={busy || !code.trim()} onClick={() => save(code, passed)}>
          Save {passed ? 'passing solution' : 'draft'} to Knowledge
        </Button>
      </Stack>
      {busy && <Typography role="status">Running…</Typography>}
      {output && (
        <Alert severity={failed ? 'error' : passed ? 'success' : 'info'} sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {output}
        </Alert>
      )}
    </Stack>
  );
}

export function Experiment({ index }: { index: number }) {
  const [mode, setMode] = useState([0, 1, 2, 3, 2, 0, 4, 4, 4, 0][index] ?? 0);
  const [value, setValue] = useState(50);
  const scores = [0.94, 0.86, 0.76, 0.65, 0.55, 0.43, 0.31, 0.17];
  const labels = [1, 1, 0, 1, 1, 0, 1, 0];
  const predicted = scores.filter((s) => s >= value / 100).length;
  const hits = labels.slice(0, predicted).reduce((s, x) => s + x, 0);
  const weight = [0];
  for (let i = 0; i < 9; i++) weight.push(weight[i]! - (value / 100) * 2 * (weight[i]! - 4));
  const results = ['Auth FAQ', 'Session guide', 'UI styling', 'Cookie setup', 'API pricing'];
  const k = 1 + Math.floor(value / 25);
  const logits = [2, 1, 0, -1].map((x) => Math.exp(x / (0.2 + value / 40)));
  const probs = logits.map((x) => x / logits.reduce((s, n) => s + n, 0));
  const steps = Math.floor(value / 20);
  const modes = ['Classifier', 'Gradient descent', 'Retrieval', 'Decoding', 'Agent budget'];
  const bars = [
    scores.map((s, i) => ({ title: 'Ticket ' + (i + 1) + (labels[i] ? ' · urgent' : ' · routine'), n: s, ok: i < predicted })),
    weight.map((w, i) => ({ title: 'Step ' + i + ' · w = ' + w.toFixed(2), n: w / 8, ok: true })),
    results.map((title, i) => ({ title: title + ([0, 1, 3].includes(i) ? ' · relevant' : ''), n: 1 - i * 0.18, ok: i < k })),
    probs.map((n, i) => ({ title: 'Token ' + (i + 1) + ' · ' + (100 * n).toFixed(1) + '%', n, ok: true })),
    ['Plan', 'Retrieve', 'Call tool', 'Verify', 'Answer'].map((title, i) => ({ title, n: 1, ok: i < steps })),
  ][mode]!;
  const caption = [
    'Threshold ' +
      value +
      '% · precision ' +
      (predicted ? Math.round((100 * hits) / predicted) + '%' : 'undefined') +
      ' · recall ' +
      20 * hits +
      '% · ' +
      (5 - hits) +
      ' urgent tickets missed',
    'Learning rate ' + (value / 100).toFixed(2) + ' · target weight 4 · loss ' + Math.pow(weight[9]! - 4, 2).toFixed(3) + '. Try 50% and 100%.',
    'Top ' +
      k +
      ' for “login issue” · ' +
      [0, 1, 3].filter((i) => i < k).length +
      ' of 3 relevant documents retrieved. Extra context costs tokens.',
    'Temperature ' + (0.2 + value / 40).toFixed(2) + ' · softmax of fixed logits [2,1,0,-1]. Watch the distribution flatten.',
    steps + ' of 5 steps affordable at 20 credits each · ' + (steps === 5 ? 'complete' : 'stop before ' + bars[steps]?.title),
  ][mode];
  return (
    <Stack gap={2}>
      <Typography variant="h6">Change one variable</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">
        {modes.map((name, i) => (
          <Chip key={name} label={name} color={i === mode ? 'primary' : 'default'} onClick={() => setMode(i)} />
        ))}
      </Stack>
      <Typography variant="body2">Illustrative data · {caption}</Typography>
      <Box px={2}>
        <Slider aria-label={modes[mode]} value={value} onChange={(_, x) => setValue(Number(x))} />
      </Box>
      {bars.map((b) => (
        <Box key={b.title}>
          <Typography variant="body2">
            {b.title} {b.ok ? '✓' : ''}
          </Typography>
          <Box sx={{ height: 10, mt: 0.5, borderRadius: 2, bgcolor: 'action.hover' }}>
            <Box sx={{ height: '100%', width: 100 * b.n + '%', borderRadius: 2, bgcolor: b.ok ? 'primary.main' : 'text.disabled' }} />
          </Box>
        </Box>
      ))}
    </Stack>
  );
}
