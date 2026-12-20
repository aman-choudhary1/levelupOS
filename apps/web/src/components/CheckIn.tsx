import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { addDays, capacity, growthSchema, modes, toLocalDate, type Growth } from '@levelup/shared';
import { useSessionsInRangeQuery, useUpdateSettingsMutation } from '../api/endpoints';
import type { SettingsData } from '../api/types';
import { errorMessage } from '../api/base';

export function CheckIn({ settings, today, preview }: { settings: SettingsData; today: string; preview: () => void }) {
  const navigate = useNavigate();
  const profile = settings.preferences.growth ?? growthSchema.parse({});
  const check = profile.check?.date === today ? profile.check : undefined;
  const [mode, setMode] = useState(profile.mode);
  const [energy, setEnergy] = useState<NonNullable<Growth['check']>['energy']>(check?.energy ?? 'Normal');
  const [minutes, setMinutes] = useState(String(check?.minutes ?? settings.user.dailyMinutes));
  const [outcome, setOutcome] = useState(check?.outcome ?? '');
  const [open, setOpen] = useState(!check);
  const [save, state] = useUpdateSettingsMutation();
  const history = useSessionsInRangeQuery({ from: addDays(today, -14), to: today });
  const last = history.data
    ?.filter((s) => s.status === 'FINISHED' && s.activeSeconds > 0)
    .map((s) => toLocalDate(new Date(s.startedAt), settings.user.timezone))
    .sort()
    .pop();
  const draft = { ...profile, mode, check: { date: today, energy, minutes: Number(minutes), outcome } };
  const limit = capacity(draft, today, settings.user.dailyMinutes);
  async function submit() {
    const result = await save({ preferences: { growth: draft } });
    if ('error' in result) return;
    setOpen(false);
    if (limit) preview();
  }
  return (
    <Card sx={{ p: 2, mb: 2 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
          <Typography variant="h6" sx={{ flex: 1 }}>
            {check?.outcome || profile.goal || 'Set your direction'}
          </Typography>
          <Button onClick={() => navigate('/growth')}>Growth lab</Button>
          <Button onClick={() => setOpen(!open)}>{open ? 'Collapse' : 'Check in'}</Button>
        </Stack>
        {!check && last && last <= addDays(today, -3) && (
          <Alert
            severity="info"
            action={
              <Button
                onClick={() => {
                  setEnergy('Minimum');
                  setMinutes('25');
                  setOutcome('Revisit one mistake and solve a familiar example');
                  setOpen(true);
                }}
              >
                Restart
              </Button>
            }
          >
            Last recorded focus on {last}. Try a 25-minute restart.
          </Alert>
        )}
        {open ? (
          <>
            <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
              <TextField select fullWidth label="Priority" value={mode} onChange={(e) => setMode(e.target.value as Growth['mode'])}>
                {modes.map((x) => (
                  <MenuItem key={x} value={x}>
                    {x}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select fullWidth label="Energy" value={energy} onChange={(e) => setEnergy(e.target.value as typeof energy)}>
                {['Minimum', 'Normal', 'High', 'Rest'].map((x) => (
                  <MenuItem key={x} value={x}>
                    {x}
                  </MenuItem>
                ))}
              </TextField>
              <TextField fullWidth type="number" label="Available minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </Stack>
            <TextField
              label="One outcome for today"
              placeholder="Explain indexing without notes"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value.slice(0, 160))}
            />
            {state.error && <Alert severity="error">{errorMessage(state.error)}</Alert>}
            <Button variant="contained" disabled={state.isLoading || !minutes || !growthSchema.safeParse(draft).success} onClick={submit}>
              {limit ? 'Preview my day · ' + limit + ' min' : 'Save rest day · keep existing commitments'}
            </Button>
          </>
        ) : (
          <Typography color="text.secondary">
            {profile.mode} · {capacity(profile, today, settings.user.dailyMinutes)} min limit · {check?.energy ?? 'Default day'}
          </Typography>
        )}
      </Stack>
    </Card>
  );
}
