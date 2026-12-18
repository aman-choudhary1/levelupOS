import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, Chip, Dialog,
  DialogActions, DialogContent, DialogTitle, Divider, LinearProgress, Link, MenuItem, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import { tutorModes, tutorReportSchema, type TutorOptions, type TutorReport, type TutorUnit } from '@levelup/shared';
import {
  useActiveSessionQuery, useFinishSessionMutation, useImportTutorReportMutation, useMoveExamDayMutation, usePauseSessionMutation,
  useResumeSessionMutation, useStartSessionMutation, useTutorAuditQuery, useTutorPromptMutation,
  useTutorWorkspaceQuery, useUpdatePlanDayMutation,
} from '../../api/endpoints';
import { errorMessage } from '../../api/base';
import type { TutorImportPreview, TutorWorkspace as WorkspaceData } from '../../api/types';
import { fmtDate, minutesLabel } from '../../lib/format';
import { ErrorState, LoadingList, StatCard, useToast } from '../ui';
import { MasteryChip } from './Mastery';

function StudyTimer({ day }: { day: number }) {
  const active = useActiveSessionQuery();
  const [start, starts] = useStartSessionMutation();
  const [pause, pauses] = usePauseSessionMutation();
  const [resume, resumes] = useResumeSessionMutation();
  const [finish, finishes] = useFinishSessionMutation();
  const [now, setNow] = useState(Date.now);
  const toast = useToast();
  const session = active.data;
  const label = `CSPDCL preparation · Day ${day}`;
  useEffect(() => {
    if (session?.status !== 'ACTIVE') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [session?.status]);
  const busy = starts.isLoading || pauses.isLoading || resumes.isLoading || finishes.isLoading;
  if (active.isLoading) return <Typography variant="body2">Loading study timer…</Typography>;
  if (active.isError) return <ErrorState error={active.error} onRetry={active.refetch} />;
  if (session && session.label !== label) return <Button component={RouterLink} to="/focus">Manage your active focus session</Button>;
  const seconds = session ? Math.min(57600, session.activeSeconds +
    (session.status === 'ACTIVE' && session.lastResumedAt ? Math.max(0, Math.floor((now - Date.parse(session.lastResumedAt)) / 1000)) : 0)) : 0;
  const reportError = (error: unknown) => toast(errorMessage(error), 'error');
  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      <Typography variant="body2" aria-label="Study timer" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </Typography>
      {!session ? <Button size="small" disabled={busy} onClick={() => void start({ label, category: 'STUDY' }).unwrap().catch(reportError)}>Start timer</Button> : <>
        <Button size="small" disabled={busy} onClick={() => void (session.status === 'ACTIVE' ? pause(session.id) : resume(session.id)).unwrap().catch(reportError)}>
          {session.status === 'ACTIVE' ? 'Pause timer' : 'Resume timer'}
        </Button>
        <Button size="small" disabled={busy} onClick={() => void finish({ id: session.id }).unwrap().catch(reportError)}>Save study time</Button>
      </>}
    </Stack>
  );
}

function ImportDialog({ close }: { close: () => void }) {
  const [raw, setRaw] = useState('');
  const [preview, setPreview] = useState<{ report: TutorReport; changes: TutorImportPreview }>();
  const [error, setError] = useState('');
  const [importReport, mutation] = useImportTutorReportMutation();
  const toast = useToast();
  async function review() {
    setError('');
    try {
      const input: unknown = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''));
      const parsed = tutorReportSchema.safeParse(input);
      if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).slice(0, 5).join('\n'));
      const changes = await importReport({ report: parsed.data }).unwrap();
      setPreview({ report: parsed.data, changes });
    } catch (err) {
      setError(err instanceof Error ? err.message : errorMessage(err));
    }
  }
  async function confirm() {
    if (!preview) return;
    try {
      await importReport({ report: preview.report, confirmation: preview.changes.digest }).unwrap();
      toast('Tutor report imported', 'success');
      close();
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  return (
    <Dialog open onClose={mutation.isLoading ? undefined : close} fullWidth maxWidth="md">
      <DialogTitle>Import Tutor Report</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Tutor report JSON" value={raw} onChange={(e) => { setRaw(e.target.value); setPreview(undefined); setError(''); }}
            multiline minRows={6} maxRows={12} disabled={mutation.isLoading} fullWidth />
          {error && <Alert severity="error" sx={{ whiteSpace: 'pre-line' }}>{error}</Alert>}
          {preview && <Box>
            <Typography variant="subtitle1">Proposed updates for Day {preview.report.dayNumber}</Typography>
            <Typography variant="body2">{preview.changes.completed.length} newly complete · {preview.changes.partial.length} in progress · {preview.changes.correct}/{preview.changes.attempted} correct · {preview.changes.net} net practice marks</Typography>
            {preview.changes.observedMinutes !== null && <Typography variant="body2">{preview.changes.observedMinutes} minutes reported by tutor</Typography>}
            {preview.changes.completed.length > 0 && <Typography variant="body2">Complete · {preview.changes.completed.join(', ')}</Typography>}
            {preview.changes.partial.length > 0 && <Typography variant="body2">In progress · {preview.changes.partial.join(', ')}</Typography>}
            {preview.changes.notes.map((note, i) => <Typography key={i} variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{note}</Typography>)}
            {preview.changes.mistakes.map((note, i) => <Typography key={i} variant="body2">Mistake · {note}</Typography>)}
          </Box>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={mutation.isLoading}>Cancel</Button>
        <Button variant={preview ? 'outlined' : 'contained'} onClick={() => void review()} disabled={!raw.trim() || mutation.isLoading}>Preview changes</Button>
        {preview && <Button variant="contained" onClick={() => void confirm()} disabled={mutation.isLoading}>Confirm import</Button>}
      </DialogActions>
    </Dialog>
  );
}

function TutorCard({ workspace }: { workspace: WorkspaceData }) {
  const { day, lesson } = workspace;
  const initial = day.kind === 'mock' ? 'mock' : day.kind === 'checkpoint' ? 'weekly' : day.kind === 'revision' ? 'revision' : 'complete';
  const [options, setOptions] = useState<TutorOptions>({ mode: initial, difficulty: 'Adaptive', language: 'Hinglish' });
  const [prompt, setPrompt] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const [generate, request] = useTutorPromptMutation();
  const toast = useToast();
  const change = (next: TutorOptions) => { generation.current += 1; setOptions(next); setPrompt(''); setExpanded(false); setError(''); };
  const create = async (next = options) => {
    const current = ++generation.current;
    setError('');
    try {
      const response = await generate({ day: day.number, options: next }).unwrap();
      if (current === generation.current) { setPrompt(response.prompt); setExpanded(true); }
    } catch (err) {
      if (current === generation.current) setError(errorMessage(err));
    }
  };
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast('Copied to clipboard', 'success');
    } catch {
      setExpanded(true);
      setError('Clipboard access is unavailable. Select the prompt text and copy it manually.');
    }
  }
  return (
    <Card sx={{ p: { xs: 2, md: 3 }, borderColor: 'primary.main' }}>
      <Stack spacing={2}>
        <Typography variant="h5" component="h2">Your Personal ChatGPT Tutor</Typography>
        <Typography variant="body2" color="text.secondary">Generate the prompt, copy it into ChatGPT, then bring your tutor report back here.</Typography>
        {!workspace.diagnosticDone && <Alert severity="info" action={<Button color="inherit" size="small" disabled={request.isLoading} onClick={() => {
          const next = { ...options, mode: 'diagnostic' as const };
          change(next);
          void create(next);
        }}>Generate assessment</Button>}>Start with the 50-question diagnostic to calibrate your plan.</Alert>}
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField select fullWidth size="small" label="Prompt type" value={options.mode} onChange={(e) => change({ ...options, mode: e.target.value as TutorOptions['mode'] })}>
            {Object.entries(tutorModes).map(([mode, label]) => <MenuItem key={mode} value={mode}>{label}</MenuItem>)}
          </TextField>
          <TextField select fullWidth size="small" label="Difficulty" value={options.difficulty} onChange={(e) => change({ ...options, difficulty: e.target.value as TutorOptions['difficulty'] })}>
            {['Adaptive', 'Foundation', 'Exam level', 'Challenging'].map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
          </TextField>
          <TextField select fullWidth size="small" label="Teaching language" value={options.language} onChange={(e) => change({ ...options, language: e.target.value as TutorOptions['language'] })}>
            {['Hinglish', 'English', 'Hindi'].map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
          </TextField>
        </Stack>
        {options.mode === 'deep' && <TextField label="Selected subtopic" select size="small" fullWidth value={options.unitId ?? ''} onChange={(e) => change({ ...options, unitId: e.target.value })}>
          {lesson.map((u) => <MenuItem key={u.id} value={u.id}>{u.title}</MenuItem>)}
        </TextField>}
        {error && <Alert severity="error">{error}</Alert>}
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button variant="contained" disabled={request.isLoading || (options.mode === 'deep' && !options.unitId)} onClick={() => void create()}>
            {request.isLoading ? 'Preparing prompt…' : 'Start Learning'}
          </Button>
          <Button variant="outlined" disabled={!prompt} onClick={() => void copy(prompt)}>Copy Full Tutor Prompt</Button>
          <Button href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewRounded />}>Open ChatGPT</Button>
          <Button disabled={request.isLoading || !lesson.some((u) => u.status !== 'complete')} onClick={() => {
            const next = { ...options, mode: 'continue' as const };
            change(next);
            void create(next);
          }}>Continue Learning Prompt</Button>
          <Button disabled={!prompt} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Collapse prompt' : 'Preview Prompt'}</Button>
          <Button variant="outlined" onClick={() => setImporting(true)}>Import Tutor Report</Button>
          {prompt && options.mode === 'diagnostic' && <Button onClick={() => void copy(prompt.slice(prompt.lastIndexOf('\n\n{') + 2))}>Copy diagnostic JSON for manual entry</Button>}
        </Stack>
        {expanded && prompt && <TextField label="Full tutor prompt" value={prompt} multiline fullWidth minRows={8} maxRows={18} slotProps={{ input: { readOnly: true } }} />}
      </Stack>
      {importing && <ImportDialog close={() => setImporting(false)} />}
    </Card>
  );
}

function UnitList({ title, units }: { title: string; units: TutorUnit[] }) {
  const groups = [...new Set(units.map((u) => u.topicId))];
  if (!groups.length) return null;
  return <Box>
    <Typography component="h3" variant="subtitle1" sx={{ mb: 1 }}>{title}</Typography>
    {groups.map((id) => {
      const items = units.filter((u) => u.topicId === id);
      const topic = items[0];
      return <Accordion key={id} disableGutters>
        <AccordionSummary expandIcon={<ExpandMoreRounded />}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2">{topic.topic}</Typography>
            <Chip size="small" variant="outlined" label={`${items.filter((u) => u.status === 'complete').length}/${items.length}`} />
            <MasteryChip state={topic.mastery} />
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <Typography variant="caption" color="text.secondary">{topic.subject} · {topic.provenance} · {topic.depth}</Typography>
            {topic.prerequisiteTitles.length > 0 && <Typography variant="body2">Prerequisites · {topic.prerequisiteTitles.join(', ')}</Typography>}
            {items.map((u) => <Stack key={u.id} direction="row" spacing={1} alignItems="center" justifyContent="space-between">
              <Typography variant="body2">{u.title}</Typography>
              <Chip size="small" color={u.status === 'complete' ? 'success' : u.status === 'partial' ? 'warning' : 'default'} label={`${u.status === 'complete' ? 'Complete' : u.status === 'partial' ? 'In progress' : 'To study'} · ${u.minutes}m`} />
            </Stack>)}
            {topic.resources.map((r, i) => r.url ? <Link key={i} href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</Link> :
              <Typography key={i} variant="caption">Reference · {r.title}</Typography>)}
          </Stack>
        </AccordionDetails>
      </Accordion>;
    })}
  </Box>;
}

function CoverageAudit() {
  const q = useTutorAuditQuery();
  if (q.isLoading) return <LoadingList rows={4} />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return <Stack spacing={1}>
    <Typography variant="body2">{q.data.rows.length} mapped units · {q.data.missing.length} missing · {q.data.overloads.length} workload conflicts at {q.data.budget} minutes</Typography>
    {q.data.overloads.length > 0 && <Alert severity="warning">Estimated extra time · {q.data.overloads.map((d) => `Day ${d.day} +${d.excess}m`).join(', ')}</Alert>}
    <TableContainer sx={{ maxHeight: 420 }}>
      <Table size="small" stickyHeader aria-label="Syllabus coverage audit">
        <TableHead><TableRow>{['Subject', 'Syllabus topic', 'Subtopic', 'Day', 'Minutes', 'Status'].map((title) => <TableCell key={title}>{title}</TableCell>)}</TableRow></TableHead>
        <TableBody>{q.data.rows.map((r) => <TableRow key={r.id}>
          <TableCell>{r.subject}</TableCell><TableCell>{r.topic}</TableCell><TableCell>{r.subtopic}</TableCell><TableCell>{r.day}</TableCell><TableCell>{r.minutes}</TableCell><TableCell>{r.status}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </TableContainer>
  </Stack>;
}

function DayNotes({ day }: { day: WorkspaceData['day'] }) {
  const [notes, setNotes] = useState(day.notes ?? '');
  const [save, state] = useUpdatePlanDayMutation();
  const toast = useToast();
  return <Stack spacing={1}>
    <TextField label="My study notes" value={notes} multiline minRows={3} onChange={(e) => setNotes(e.target.value)} fullWidth />
    <Button sx={{ alignSelf: 'start' }} disabled={state.isLoading || notes === (day.notes ?? '')} onClick={() =>
      void save({ id: day.id, notes }).unwrap().then(() => toast('Study notes saved', 'success')).catch((e) => toast(errorMessage(e), 'error'))}>Save notes</Button>
  </Stack>;
}

function MoveStudyDay({ day, today }: { day: WorkspaceData['day']; today: string }) {
  const [date, setDate] = useState(day.date);
  const [move, state] = useMoveExamDayMutation();
  const toast = useToast();
  return <Accordion disableGutters>
    <AccordionSummary expandIcon={<ExpandMoreRounded />}>Day schedule history</AccordionSummary>
    <AccordionDetails>
      <Stack spacing={1}>
        {day.scheduleHistory.length === 0 && <Typography variant="body2">This day has kept its original date.</Typography>}
        {day.scheduleHistory.map((event, i) => <Typography key={i} variant="body2">
          {event.intoDay ? `Carried into Day ${event.intoDay}` : `${fmtDate(event.from)} → ${fmtDate(event.to)}`} · {event.reason}
        </Typography>)}
        {day.status === 'PENDING' && <Stack direction="row" spacing={1}>
          <TextField type="date" size="small" label="New study date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: today } }} />
          <Button disabled={!date || date < today || date === day.date || state.isLoading} onClick={() =>
            void move({ id: day.id, date }).unwrap().then(() => toast('Study day moved', 'success')).catch((error) => toast(errorMessage(error), 'error'))}>Move day</Button>
        </Stack>}
      </Stack>
    </AccordionDetails>
  </Accordion>;
}

export function TutorWorkspace() {
  const [params, setParams] = useSearchParams();
  const selected = Number(params.get('day'));
  const q = useTutorWorkspaceQuery(selected >= 1 && selected <= 60 && Number.isInteger(selected) ? selected : undefined);
  const [showAudit, setShowAudit] = useState(false);
  if (!q.currentData && q.isFetching) return <LoadingList rows={6} />;
  if (q.isError || !q.currentData) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const data = q.currentData;
  const { day, lesson, analytics: a } = data;
  const complete = lesson.filter((u) => u.status === 'complete').length;
  return <Stack spacing={2}>
    {data.restToday && <Alert severity="info">Today is a scheduled rest day. This workspace shows the next available preparation day.</Alert>}
    <Card sx={{ p: { xs: 2, md: 3 } }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
        <Box>
          <Typography variant="overline" color="primary">Day {day.number} · {fmtDate(day.date, true)}</Typography>
          <Typography variant="h4" component="h2">{day.title}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>{day.objective}</Typography>
          <Typography variant="body2">{new Set(lesson.map((u) => u.topicId)).size} topics · {lesson.length} subtopics · {data.breakdown.mcqTarget} target MCQs</Typography>
          <StudyTimer day={day.number} />
        </Box>
        <Stack spacing={1} sx={{ minWidth: { md: 250 } }}>
          <TextField select size="small" label="Preparation day" value={day.number} fullWidth sx={{ maxWidth: 420 }} onChange={(e) => setParams({ tab: 'tutor', day: e.target.value })}>
            {data.days.map((d) => <MenuItem key={d.number} value={d.number}>Day {d.number} · {d.title}</MenuItem>)}
          </TextField>
          <Button component={RouterLink} to="/exam?tab=plan">Plan settings and rescheduling</Button>
        </Stack>
      </Stack>
      {lesson.length > 0 && <Box sx={{ mt: 1 }}>
        <Typography variant="caption">{complete}/{lesson.length} subtopics complete</Typography>
        <LinearProgress variant="determinate" value={100 * complete / lesson.length} aria-label="Study day subtopic completion" />
      </Box>}
    </Card>
    <TutorCard key={day.id} workspace={data} />
    <MoveStudyDay key={day.id + day.date} day={day} today={data.today} />
    {data.breakdown.overflowMinutes > 0 && <Alert severity="warning">Estimated workload exceeds available time by {data.breakdown.overflowMinutes} minutes. Add study time or extend the target to finish the remaining units.</Alert>}
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' } }}>
      <StatCard label="Today’s study time" value={minutesLabel(data.actualMinutes)} hint={`${data.breakdown.totalMinutes} min planned`} />
      <StatCard label="Plan days complete" value={a.completedDays} hint={`${a.remainingDays} pending`} />
      <StatCard label="Subtopics covered" value={`${a.coveredUnits}/${a.totalUnits}`} hint="Imported lesson evidence" />
      <StatCard label="Topics mastered" value={`${a.masteredTopics}/${a.totalTopics}`} hint="Scored portal assessments" />
    </Box>
    <Card sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Typography component="h2" variant="h6">Study checklist</Typography>
        <UnitList title="Technical section" units={lesson.filter((u) => u.section === 'technical')} />
        <UnitList title="General section" units={lesson.filter((u) => u.section === 'general')} />
        {lesson.length === 0 && <Typography variant="body2">Use the assessment prompt to work through the cumulative curriculum.</Typography>}
        <Divider />
        {data.breakdown.sessions.map((s, i) => <Typography key={i} variant="body2">{s.minutes}m · {s.title}</Typography>)}
        <Typography variant="body2" color="text.secondary">Completion requires teaching and an assessment result for each unit. Record mistakes and review unfamiliar concepts.</Typography>
        <Typography variant="subtitle1">Due reviews · {data.pendingReviews} pending</Typography>
        {data.due.length ? data.due.map((r) => <Typography variant="body2" key={r.id}>{r.title} · {fmtDate(r.date)}</Typography>) :
          <Typography variant="body2" color="text.secondary">No reviews allocated to this session.</Typography>}
        <Button component={RouterLink} to="/revisions" sx={{ alignSelf: 'start' }}>Open revision queue</Button>
      </Stack>
    </Card>
    <Card sx={{ p: 2 }}>
      <Stack spacing={1.5}>
        <Typography component="h2" variant="h6">Notes and mistakes</Typography>
        <DayNotes key={day.id} day={day} />
        {data.dayReports.map((r) => <Box key={r.id}>
          <Typography variant="subtitle2">Tutor practice · {r.date ? fmtDate(r.date) : 'Saved'} · {r.correct}/{r.attempted} correct</Typography>
          {r.notes.map((note, i) => <Typography key={i} variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{note}</Typography>)}
          {r.mistakes.map((mistake, i) => <Typography key={i} variant="body2">Mistake · {mistake.note}</Typography>)}
        </Box>)}
        <Button component={RouterLink} to="/exam?tab=mistakes" sx={{ alignSelf: 'start' }}>Open mistake notebook</Button>
      </Stack>
    </Card>
    <Accordion disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreRounded />}>Preparation analytics</AccordionSummary>
      <AccordionDetails>
        <Stack spacing={1}>
          <Typography variant="body2">{minutesLabel(a.totalMinutes)} timed study · {a.weekStudyDays}/7 days active this week · {a.backlog} unfinished past-due subtopics</Typography>
          <Typography variant="body2">Tutor practice · {a.practiced} attempted · {a.practiced ? Math.round(100 * a.correct / a.practiced) + '% accuracy' : 'No scored answers yet'}</Typography>
          {a.weekAttempted > 0 && <Typography variant="body2">Last seven days · {a.weekCorrect}/{a.weekAttempted} tutor practice answers correct</Typography>}
          {a.weakTopics.length > 0 && <Typography variant="body2">Topics to revisit · {a.weakTopics.join(' · ')}</Typography>}
          {a.diagnosticSkills.map((s) => <Typography key={s.skill} variant="body2">Diagnostic {s.skill} · {s.correct}/{s.attempted} correct</Typography>)}
          {a.diagnosticSubjects.map((s) => <Typography key={s.subject} variant="body2">Diagnostic {s.subject} · {s.correct}/{s.attempted} correct</Typography>)}
          <Typography variant="body2">Scored portal mocks · {a.mockScores.length ? a.mockScores.map((m) => m.score).join(', ') + ' net · target 85+' : 'No submitted mocks'}</Typography>
          <Typography variant="body2">Imported practice mocks · {a.practiceMockScores.length ? a.practiceMockScores.join(', ') + ' net' : 'No full reports'}</Typography>
          {a.subjectCoverage.map((s) => <Typography key={s.subject} variant="body2">{s.subject} · {s.completed}/{s.total} subtopics</Typography>)}
        </Stack>
      </AccordionDetails>
    </Accordion>
    <Accordion expanded={showAudit} onChange={(_, open) => setShowAudit(open)} disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreRounded />}>Syllabus coverage audit</AccordionSummary>
      <AccordionDetails>{showAudit && <CoverageAudit />}</AccordionDetails>
    </Accordion>
  </Stack>;
}
