import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Alert, Box, Button, Card, CardActionArea, Checkbox, Chip, FormControlLabel, Grid, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import CalendarMonthRounded from '@mui/icons-material/CalendarMonthRounded';
import QuizRounded from '@mui/icons-material/QuizRounded';
import LightbulbRounded from '@mui/icons-material/LightbulbRounded';
import RecordVoiceOverRounded from '@mui/icons-material/RecordVoiceOverRounded';
import TrendingDownRounded from '@mui/icons-material/TrendingDownRounded';
import SummarizeRounded from '@mui/icons-material/SummarizeRounded';
import LowPriorityRounded from '@mui/icons-material/LowPriorityRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import SendRounded from '@mui/icons-material/SendRounded';
import { useAiPreviewMutation, useAiRunMutation, useAiSaveQuizMutation, useAiStatusQuery, useCreateNoteMutation } from '../api/endpoints';
import { errorMessage } from '../api/base';
import { PageHeader, SectionCard, useToast } from '../components/ui';
import { Markdown } from '../components/Markdown';
import { TopicPicker } from '../components/TopicPicker';

const FEATURES = [
  { id: 'study_plan', label: 'Study plan', icon: <CalendarMonthRounded />, hint: '7-day plan from your progress, weak topics and budget', placeholder: 'e.g. I have 3 hours on weekdays and 6 on weekends' },
  { id: 'quiz', label: 'Quiz generator', icon: <QuizRounded />, hint: 'Draft MCQs for a topic (saved as unreviewed drafts)', placeholder: 'e.g. 8 questions, medium difficulty', topic: true },
  { id: 'explain', label: 'Explain a concept', icon: <LightbulbRounded />, hint: 'Intuition, example, traps, self-check', placeholder: 'e.g. Explain 3NF vs BCNF with an example', topic: true },
  { id: 'interview', label: 'Interview practice', icon: <RecordVoiceOverRounded />, hint: 'Questions with model answer outlines', placeholder: 'e.g. Backend engineer (Node.js, PostgreSQL) at a product startup' },
  { id: 'weakness', label: 'Weakness analysis', icon: <TrendingDownRounded />, hint: 'From test accuracy, mistakes and progress', placeholder: 'Anything specific to look at?' },
  { id: 'weekly_summary', label: 'Weekly summary', icon: <SummarizeRounded />, hint: 'Wins, gaps and next week’s priorities', placeholder: 'Optional extra context' },
  { id: 'prioritize', label: 'Prioritise tasks', icon: <LowPriorityRounded />, hint: 'Rank open tasks by urgency and impact', placeholder: 'e.g. I only have 2 hours today' },
] as const;

export default function AssistantPage() {
  const theme = useTheme();
  const status = useAiStatusQuery();
  const draft = useLocation().state as {feature?:string;input?:string} | null;
  const [feature, setFeature] = useState<(typeof FEATURES)[number]['id']>(FEATURES.find(f=>f.id===draft?.feature)?.id ?? 'study_plan');
  const [input, setInput] = useState(draft?.input?.slice(0,4000) ?? '');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [includeContext, setIncludeContext] = useState(true);
  const [preview, p] = useAiPreviewMutation();
  const [run, r] = useAiRunMutation();
  const [saveQuiz, sq] = useAiSaveQuizMutation();
  const [createNote] = useCreateNoteMutation();
  const toast = useToast();
  const navigate = useNavigate();
  const [shown, setShown] = useState<{ system: string; user: string; characters: number } | null>(null);
  const [output, setOutput] = useState<{ text: string; quiz?: { stem: string; options: string[]; correctIndex: number; explanation?: string }[] } | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const f = FEATURES.find((x) => x.id === feature)!;
  const configured = status.data?.configured;
  const body = { feature, input, includeContext, topicId };

  const doPreview = async () => {
    setOutput(null);
    try {
      setShown(await preview(body).unwrap());
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const doRun = async () => {
    try {
      const res = await run({ ...body, confirmed: true }).unwrap();
      setOutput(res);
      setPicked(res.quiz?.map((_, i) => i) ?? []);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Box>
      <PageHeader eyebrow="Optional" title="AI assistant" subtitle="Disabled by default. You see exactly what will be sent before anything leaves your server, and results are drafts — nothing in your data changes automatically." />
      {status.data && !configured && (
        <Alert severity="info" sx={{ mb: 2 }}>
          <strong>AI is not configured</strong> — LevelUp OS works fully without it. To enable, set <code>AI_PROVIDER</code> (openai or anthropic), <code>AI_API_KEY</code> and <code>AI_MODEL</code> in <code>.env</code> and restart the API. Provider usage is billed separately. You can still preview the context below.
        </Alert>
      )}
      {configured && status.data && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Connected to {status.data.provider} · {status.data.model}. Used {status.data.usedToday}/{status.data.dailyLimit} requests today · max {status.data.maxOutputTokens} output tokens per request.
        </Alert>
      )}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={1}>
            {FEATURES.map((x) => (
              <Card key={x.id} sx={{ borderColor: feature === x.id ? 'primary.main' : undefined, bgcolor: feature === x.id ? alpha(theme.palette.primary.main, 0.08) : undefined }}>
                <CardActionArea onClick={() => (setFeature(x.id), setShown(null), setOutput(null))} sx={{ p: 1.5, display: 'flex', justifyContent: 'flex-start', gap: 1.5 }}>
                  <Box sx={{ color: 'primary.main', display: 'flex' }}>{x.icon}</Box>
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>{x.label}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {x.hint}
                    </Typography>
                  </Box>
                </CardActionArea>
              </Card>
            ))}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <SectionCard title={f.label}>
            <Stack spacing={2}>
              {'topic' in f && f.topic && <TopicPicker value={topicId} onChange={(id) => (setTopicId(id), setShown(null))} label="Topic" />}
              <TextField label="Your request" multiline minRows={3} value={input} onChange={(e) => (setInput(e.target.value), setShown(null))} placeholder={f.placeholder} />
              <FormControlLabel control={<Switch checked={includeContext} onChange={(e) => (setIncludeContext(e.target.checked), setShown(null))} />} label="Include relevant app data (progress, scores, tasks) — shown in preview" />
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" startIcon={<VisibilityRounded />} onClick={() => void doPreview()} disabled={p.isLoading || ('topic' in f && f.topic && !topicId && feature === 'quiz')}>
                  Preview what will be sent
                </Button>
                <Button variant="contained" startIcon={<SendRounded />} disabled={!shown || !configured || r.isLoading} onClick={() => void doRun()}>
                  {r.isLoading ? 'Thinking…' : 'Send'}
                </Button>
              </Stack>
              {!configured && shown && (
                <Typography variant="caption" color="text.secondary">
                  Sending is disabled until an AI provider is configured. No response is ever simulated.
                </Typography>
              )}
              {shown && (
                <Paper sx={{ p: 2, bgcolor: 'action.hover' }}>
                  <Typography variant="overline" color="text.secondary">
                    Data preview · {shown.characters.toLocaleString()} characters
                  </Typography>
                  <Typography variant="body2" component="pre" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, monospace', fontSize: 12.5, m: 0, maxHeight: 280, overflow: 'auto' }}>
                    {shown.user}
                  </Typography>
                </Paper>
              )}
              {output && (
                <Paper sx={{ p: 2 }}>
                  <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                    <AutoAwesomeRounded color="primary" fontSize="small" />
                    <Typography variant="overline">AI draft — verify before relying on it</Typography>
                  </Stack>
                  {output.quiz && output.quiz.length > 0 ? (
                    <Stack spacing={1.5}>
                      {output.quiz.map((qz, i) => (
                        <Paper key={i} variant="outlined" sx={{ p: 1.5 }}>
                          <FormControlLabel control={<Checkbox checked={picked.includes(i)} onChange={(e) => setPicked(e.target.checked ? [...picked, i] : picked.filter((x) => x !== i))} />} label={<strong>{qz.stem}</strong>} />
                          <Box component="ol" type="A" sx={{ m: 0, pl: 5 }}>
                            {qz.options.map((o, j) => (
                              <li key={j} style={{ fontWeight: j === qz.correctIndex ? 700 : 400 }}>
                                {o} {j === qz.correctIndex && <Chip size="small" color="success" label="answer" sx={{ height: 18 }} />}
                              </li>
                            ))}
                          </Box>
                          {qz.explanation && (
                            <Typography variant="body2" color="text.secondary" sx={{ pl: 4 }}>
                              {qz.explanation}
                            </Typography>
                          )}
                        </Paper>
                      ))}
                      <Button
                        variant="contained"
                        disabled={!picked.length || sq.isLoading}
                        onClick={() =>
                          saveQuiz({ topicId, section: 'TECHNICAL', questions: picked.map((i) => output.quiz![i]) })
                            .unwrap()
                            .then((x) => toast(`${x.created} draft questions saved — review them in the question bank`))
                            .catch((e) => toast(errorMessage(e), 'error'))
                        }
                      >
                        Save {picked.length} as draft questions
                      </Button>
                    </Stack>
                  ) : (
                    <>
                      <Markdown>{output.text}</Markdown>
                      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                        <Button size="small" onClick={() => void navigator.clipboard?.writeText(output.text).then(() => toast('Copied'))}>
                          Copy
                        </Button>
                        <Button size="small" onClick={() => createNote({ title: `${f.label} — ${new Date().toLocaleDateString('en-IN')}`, markdown: output.text, tags: ['ai-draft'], topicId }).unwrap().then((n) => navigate(`/notes?open=${n.id}`))}>
                          Save as note
                        </Button>
                      </Stack>
                    </>
                  )}
                </Paper>
              )}
            </Stack>
          </SectionCard>
        </Grid>
      </Grid>
    </Box>
  );
}
