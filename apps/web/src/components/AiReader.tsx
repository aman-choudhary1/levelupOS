import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Card, Chip, Divider, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { developerPath, type StudyQuestion } from '@levelup/shared';
import type { CourseLesson } from '../api/types';
import {
  useAiReadingQuery,
  useCreateNoteMutation,
  useLaunchAiProjectMutation,
  useNotesQuery,
  useStartSessionMutation,
  useUpdateTopicMutation,
} from '../api/endpoints';
import { errorMessage } from '../api/base';
import { ErrorState, LoadingList, useToast } from './ui';
import { Markdown } from './Markdown';
import { Lab, Experiment } from './AiExperiments';

export function LaunchProject({ lesson, brief, title }: { lesson: CourseLesson; brief: string; title?: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [launch, state] = useLaunchAiProjectMutation();
  async function create() {
    try {
      const id = lesson.evidence.projectId ?? (await launch({ id: lesson.id, title: (title ?? lesson.title).slice(0, 200), brief }).unwrap()).id;
      navigate('/projects/' + id);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }
  return (
    <Button variant="outlined" disabled={state.isLoading} onClick={create}>
      {lesson.evidence.projectId ? 'Open project' : 'Create project with 5 milestones'}
    </Button>
  );
}

export function Quiz({ questions, save }: { questions: StudyQuestion[]; save: (score: number, report: string) => Promise<void> }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [review, setReview] = useState(false);
  const correct = questions.filter((q, i) => answers[i] === q.correct).length;
  const score = Math.round((100 * correct) / questions.length);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  async function grade() {
    setReview(true);
    setBusy(true);
    const report = questions
      .map((q, i) => [q.question, 'Your choice · ' + q.options[answers[i]!], 'Answer · ' + q.options[q.correct], q.explanation].join('\n'))
      .join('\n\n');
    try {
      await save(score, report);
      setSaved(true);
    } catch {
      setSaved(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack spacing={2}>
      <Typography variant="body2">
        Course repository practice questions · unreviewed locally. Your attempt is saved to Knowledge when graded.
      </Typography>
      {questions.map((q, i) => (
        <Box key={i} data-testid="quiz-question">
          <Typography fontWeight={700}>
            {i + 1}. {q.question}
          </Typography>
          <Stack gap={1} mt={1}>
            {q.options.map((option, j) => (
              <Button
                key={j}
                aria-pressed={answers[i] === j}
                sx={{ textAlign: 'left', justifyContent: 'flex-start' }}
                variant={answers[i] === j ? 'contained' : 'outlined'}
                onClick={() => {
                  if (!review) setAnswers({ ...answers, [i]: j });
                }}
              >
                {option}
              </Button>
            ))}
          </Stack>
          {review && (
            <Alert sx={{ mt: 1 }} severity={answers[i] === q.correct ? 'success' : 'warning'}>
              {q.options[q.correct]} · {q.explanation || 'Check this point against the lesson.'}
            </Alert>
          )}
        </Box>
      ))}
      {review && (
        <Typography role="status" variant="h6">
          {correct}/{questions.length} correct · {score}% {saved ? '· Saved' : ''}
        </Typography>
      )}
      {!saved && (
        <Button variant="contained" disabled={busy || Object.keys(answers).length !== questions.length} onClick={grade}>
          {review ? 'Retry save' : 'Grade quiz'}
        </Button>
      )}
      {review && (
        <Button
          disabled={busy}
          onClick={() => {
            setReview(false);
            setSaved(false);
            setAnswers({});
          }}
        >
          Try again
        </Button>
      )}
    </Stack>
  );
}

import { DeepDive } from './DeepDive';
export function AiReader({
  lesson,
  back,
  after,
  notes,
  previous,
}: {
  previous?: () => void;
  lesson: CourseLesson;
  back: () => void;
  after?: () => void;
  notes: () => void;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const query = useAiReadingQuery(lesson.id);
  const [update, updating] = useUpdateTopicMutation();
  const [record, writing] = useCreateNoteMutation();
  const [start, starting] = useStartSessionMutation();
  const history = useNotesQuery({ category: 'AI studio', topicId: lesson.id });
  const [tab, setTab] = useState(0);
  const [answer, setAnswer] = useState('');
  const [doubt, setDoubt] = useState('');
  const stage = developerPath.findIndex((u) => u.lessons.includes(lesson.key));
  const unit = developerPath[stage];
  const prompt = unit?.interview ?? 'Explain ' + lesson.title + ' with a real product example, a failure case and a test.';
  const evidence = lesson.evidence;
  async function save(tags: string[], markdown: string) {
    try {
      await record({
        title: (lesson.title + ' · ' + tags[0]).slice(0, 200),
        category: 'AI studio',
        topicId: lesson.id,
        markdown,
        tags,
      }).unwrap();
      toast('Saved to Knowledge');
    } catch (e) {
      toast(errorMessage(e), 'error');
      throw e;
    }
  }
  async function complete() {
    try {
      if (!lesson.done) await update({ id: lesson.id, status: 'COMPLETED' }).unwrap();
      (after ?? back)();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }
  if (query.error) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!query.data) return <LoadingList rows={6} />;
  const { body, questions, source, license } = query.data;
  const qScore = evidence.score;
  const proof = [
    ...(questions.length ? [typeof qScore === 'number' && qScore >= 80] : []),
    ...(unit ? [!!evidence.lab] : []),
    !!evidence.explain,
  ];
  const tutor = (request: string) =>
    navigate('/assistant', {
      state: {
        feature: 'explain',
        input: ('Teach ' + lesson.title + ' to a full-stack developer. ' + request + '\nCourse excerpt:\n' + body.slice(0, 2450)).slice(0, 4000),
      },
    });
  return (
    <Stack spacing={2} maxWidth={980} mx="auto">
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Button onClick={back}>← Course</Button>
        <Button onClick={notes}>My notes</Button>
        <Button
          disabled={starting.isLoading}
          onClick={() =>
            start({ kind: 'FOCUS', topicId: lesson.id, label: lesson.title.slice(0, 160), category: 'STUDY' })
              .unwrap()
              .then(() => toast('Focus started. Finish the timer in Focus.'))
              .catch((e) => toast(errorMessage(e), 'error'))
          }
        >
          Start focus
        </Button>
        {lesson.url && (
          <Button href={lesson.url} target="_blank" rel="noreferrer">
            Original lesson ↗
          </Button>
        )}
      </Stack>
      <Card sx={{ p: { xs: 2, sm: 3 }, borderTop: 4, borderTopColor: 'primary.main' }}>
        <Typography variant="overline">
          {unit?.name ?? lesson.kind} · {lesson.minutes} min
        </Typography>
        <Typography variant="h4" component="h1">
          {lesson.title}
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1} mt={2}>
          <Chip label={lesson.done ? 'Completed' : 'In progress'} />
          {questions.length > 0 && (
            <Chip
              label={qScore === undefined ? 'Quiz pending' : 'Latest quiz ' + qScore + '%'}
              color={(qScore ?? 0) >= 80 ? 'success' : 'default'}
            />
          )}
          <Chip
            label={proof.filter(Boolean).length + '/' + proof.length + ' practice checks'}
            color={proof.every(Boolean) ? 'success' : 'default'}
          />
        </Stack>
        {unit && (
          <Box mt={2}>
            <Typography>{unit.intro}</Typography>
            <Typography mt={1} variant="body2" color="text.secondary">
              {unit.hindi}
            </Typography>
          </Box>
        )}
      </Card>
      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        aria-label="Lesson tools"
      >
        {['Read', 'Deep dive', 'Visual lab', 'Python', 'Quiz', 'Interview', 'Mentor', 'History'].map((t, i) => (
          <Tab key={t} value={i === 1 ? 7 : i > 1 ? i - 1 : 0} label={t} />
        ))}
      </Tabs>
      <Card sx={{ p: { xs: 2, md: 4 }, overflowWrap: 'anywhere' }}>
        <Box hidden={tab !== 7}>
          <DeepDive lesson={lesson} body={body} previous={previous} save={save} busy={writing.isLoading} />
        </Box>
        <Box hidden={tab !== 0}>
          {lesson.key === '2/what-is-machine-learning' && (
            <Stack spacing={1.5} sx={{ mb: 3, p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
              <Typography variant="overline" color="primary">
                Your first 45 minutes · Full-stack lab
              </Typography>
              <Typography variant="h5">Which support ticket needs a human now?</Typography>
              <Typography>
                Imagine your React queue receives 1,000 tickets daily. Only 20 need immediate attention. A service that always returns “routine”
                scores 98% accuracy and misses all 20. Choose recall as a safety check and precision to control reviewer workload.
              </Typography>
              <Typography fontWeight={700}>1 · Define the API contract (10 min)</Typography>
              <Typography>
                POST /tickets/triage receives text and recent error counts. Return an urgency score, a routing decision and a model version.
                Train on past tickets with human priority labels. Keep the newest week for testing. Resolution time arrives later and would leak
                the outcome.
              </Typography>
              <Typography fontWeight={700}>2 · Choose the threshold (10 min)</Typography>
              <Typography>
                In the eight-ticket demo, try 75% and 40%. Count missed urgent tickets and unnecessary escalations. Choose the threshold you
                would deploy if a missed ticket cost ten times as much as a false alarm.
              </Typography>
              <Button onClick={() => setTab(1)}>Try the classifier</Button>
              <Typography fontWeight={700}>3 · Implement the metric (15 min)</Typography>
              <Typography>
                Precision = correctly flagged tickets / all flagged tickets. In Python, handle the empty queue as zero. Run the tests and save
                your passing solution.
              </Typography>
              <Button onClick={() => setTab(2)}>Write precision in Python</Button>
              <Typography fontWeight={700}>4 · Explain the trade-off (10 min)</Typography>
              <Typography>
                Take the quiz and record an interview answer. Explain why a threshold is a product decision, and what you would monitor after
                release.
              </Typography>
              <Button onClick={() => setTab(3)}>Check your understanding</Button>
            </Stack>
          )}
          <Typography variant="caption">
            Rohit Ghumare and contributors · MIT ·{' '}
            <a href={source} target="_blank" rel="noreferrer">
              Source & code
            </a>
          </Typography>
          <Markdown>
            {body
              .replace(/^# [^\n]+\n/, '')
              .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '[$1 · open figure]($2)')
              .replace(/\]\((\.\.?\/[^)]+)\)/g, (_, rel: string) => '](' + new URL(rel, source + 'docs/').href + ')')}
          </Markdown>
          <details>
            <summary>Course licence</summary>
            <pre style={{ whiteSpace: 'pre-wrap' }}>{license}</pre>
          </details>
        </Box>
        <Box hidden={tab !== 1}>
          <Experiment index={stage} />
        </Box>
        <Box hidden={tab !== 2}>
          <Lab
            unit={unit}
            body={body}
            save={(code, pass) => save([pass ? 'python-pass' : 'python-draft'], '```python\n' + code + '\n```').catch(() => undefined)}
          />
        </Box>
        <Box hidden={tab !== 3}>
          {questions.length ? (
            <Quiz questions={questions} save={(score, report) => save(['quiz-' + score], report)} />
          ) : (
            <Alert severity="info" action={<Button onClick={() => setTab(4)}>Practise</Button>}>
              This lesson has no source quiz. Use the interview exercise to check your understanding.
            </Alert>
          )}
        </Box>
        <Stack spacing={2} sx={{ display: tab === 4 ? 'flex' : 'none' }}>
          <Typography variant="overline">LevelUp practice · self-reviewed</Typography>
          <Typography variant="h6">{prompt}</Typography>
          <Typography>Use this lesson to explain a decision, a trade-off and a test. Include your own example.</Typography>
          <TextField multiline minRows={5} label="Explain without notes" value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <Button
            variant="contained"
            disabled={answer.trim().length < 30 || writing.isLoading}
            onClick={() =>
              save(['explained'], prompt + '\n\n' + answer)
                .then(() => setAnswer(''))
                .catch(() => undefined)
            }
          >
            Save explanation (30+ characters)
          </Button>
          <Button
            disabled={!answer.trim()}
            onClick={() => tutor('Review this answer for correctness and ask a follow-up. ' + prompt + ' ' + answer)}
          >
            Preview AI feedback
          </Button>
        </Stack>
        <Stack spacing={2} sx={{ display: tab === 5 ? 'flex' : 'none' }}>
          <Typography>Choose an editable request. Review the excerpt before sending to your configured provider.</Typography>
          {[
            'Explain in simple Hinglish with a REST API analogy.',
            'Derive the math step by step with small numbers.',
            'Give me a practical assignment, hints and acceptance tests.',
            'Interview me one question at a time.',
          ].map((t) => (
            <Button key={t} variant="outlined" onClick={() => tutor(t)}>
              {t}
            </Button>
          ))}
          <TextField multiline label="Ask about this lesson" value={doubt} onChange={(e) => setDoubt(e.target.value)} />
          <Button disabled={!doubt.trim()} onClick={() => tutor(doubt)}>
            Preview request
          </Button>
        </Stack>
        {tab === 6 && (
          <Stack spacing={1}>
            {history.isLoading ? (
              <LoadingList rows={2} />
            ) : history.error ? (
              <ErrorState error={history.error} onRetry={history.refetch} />
            ) : !history.data?.length ? (
              <Typography>Save a quiz, solution or explanation to build your history.</Typography>
            ) : (
              history.data.map((n) => (
                <details key={n.id}>
                  <summary>
                    {n.tags.join(' · ')} · {new Date(n.createdAt).toLocaleString()}
                  </summary>
                  <Markdown>{n.markdown}</Markdown>
                </details>
              ))
            )}
          </Stack>
        )}
      </Card>
      {unit && <Alert severity="info">Stage project · {unit.build}</Alert>}
      {lesson.kind === 'Capstone' && <LaunchProject lesson={lesson} brief={lesson.title + '\n' + lesson.url} />}
      <Divider />
      <Typography variant="caption">
        Practice checks use a quiz score of at least 80% where available, a saved stage lab for guided lessons and a written explanation.
        Completion is tracked separately.
      </Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">
        {tab !== 6 && (
          <Button
            onClick={() => {
              setTab(tab === 0 ? 7 : tab === 7 ? 1 : tab + 1);
              window.scrollTo(0, 0);
            }}
          >
            Next activity
          </Button>
        )}
        <Button disabled={updating.isLoading} variant="contained" onClick={complete}>
          {lesson.done ? 'Continue' : after ? 'Complete & continue' : 'Complete lesson'}
        </Button>
      </Stack>
    </Stack>
  );
}
