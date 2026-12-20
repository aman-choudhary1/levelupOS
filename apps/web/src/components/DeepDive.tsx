import { useState } from 'react';
import { Stack, Typography, Button, TextField, Alert, Divider } from '@mui/material';
import { guides, ticketData } from '../lib/deepStudy';
import type { CourseLesson } from '../api/types';
import { Markdown } from './Markdown';

export function DeepDive({
  lesson,
  body,
  save,
  previous,
  busy,
}: {
  lesson: CourseLesson;
  body: string;
  save: (tags: string[], text: string) => Promise<void>;
  previous?: () => void;
  busy: boolean;
}) {
  const phase = Number(lesson.key.split('/')[0]);
  const guide = guides[phase] ?? guides[0]!;
  const [work, setWork] = useState('');
  const [answer, setAnswer] = useState('');
  const [reveal, setReveal] = useState(false);
  const sections = body.split(/^## /m).slice(1);
  const objectives = sections.find((s) => /^learning objectives/i.test(s));
  const exercise = sections.find((s) => /^(exercises|practice|hands.on|challenges)/i.test(s));
  const reading = sections.find((s) => /^(further reading|references|resources)/i.test(s));
  const prerequisite = body.match(/^.*?prerequisites?\b.*$/im)?.[0];
  const record = (pass: boolean) =>
    save([pass ? 'recall-pass' : 'recall-retry'], lesson.title + ' · ' + guide.interview + '\n\n' + answer)
      .then(() => {
        setReveal(false);
        setAnswer('');
      })
      .catch(() => undefined);
  return (
    <Stack gap={2} alignItems="flex-start">
      <Typography variant="overline" color="primary">
        {guide.title} · Phase workshop
      </Typography>
      <Typography variant="h6">Recall · {lesson.title}</Typography>
      <Typography>
        Close your notes. Explain this concept in your own words, give a product example and describe one failure. {guide.interview}
      </Typography>
      <TextField fullWidth multiline minRows={2} label="My recall answer" value={answer} onChange={(e) => setAnswer(e.target.value)} />
      {!reveal ? (
        <Button variant="outlined" disabled={!answer.trim()} onClick={() => setReveal(true)}>
          Check my recall
        </Button>
      ) : (
        <>
          <Alert severity="info">{guide.hindi}</Alert>
          {objectives && <Markdown>{objectives}</Markdown>}
          <Typography>Compare your explanation with the lesson. Did you cover the mechanism, example and failure without hints?</Typography>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button disabled={busy} variant="contained" onClick={() => record(true)}>
              Recalled it
            </Button>
            <Button disabled={busy} onClick={() => record(false)}>
              Need more practice
            </Button>
          </Stack>
        </>
      )}
      <Typography variant="caption">
        {lesson.evidence.due
          ? 'Next recall · ' + lesson.evidence.due
          : 'Self-rate to schedule a review. Retry tomorrow or revisit after 3, 7, 14 and 30 days.'}
      </Typography>
      <Divider flexItem />
      <Typography variant="h6">1 · Understand the intuition</Typography>
      {prerequisite && <Markdown>{prerequisite}</Markdown>}
      {previous && <Button onClick={previous}>← Previous lesson</Button>}
      <Typography>{guide.hindi}</Typography>
      <Alert severity="info">{guide.math}</Alert>
      <Typography variant="h6">2 · Build and measure</Typography>
      <Typography>
        {guide.build} Show where you used {lesson.title} and compare against a simpler baseline.
      </Typography>
      {phase === 2 && (
        <>
          <Typography>
            Use days 1–4 for training, day 5 for validation and day 6 for testing. Start with errors ≥ 3 as your urgency rule. Report false
            negatives and explain why two test rows are insufficient for deployment.
          </Typography>
          <Button download="support-tickets.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(ticketData)}>
            Download 12 synthetic tickets · CSV
          </Button>
        </>
      )}
      {exercise && (
        <details>
          <summary>Lesson exercises</summary>
          <Markdown>{exercise}</Markdown>
        </details>
      )}
      <Typography variant="h6">3 · Defend your design</Typography>
      <Typography>
        Sketch the API, data flow and fallback. Include a latency budget, one regression test and a rollback condition. Link your code or demo.
      </Typography>
      <TextField
        fullWidth
        multiline
        minRows={4}
        label="Assignment notes or repository link"
        value={work}
        onChange={(e) => setWork(e.target.value)}
      />
      <Button
        variant="contained"
        disabled={busy || !work.trim()}
        onClick={() =>
          save(['assignment'], work)
            .then(() => setWork(''))
            .catch(() => undefined)
        }
      >
        Save assignment
      </Button>
      {lesson.evidence.assignment && <Typography>Assignment saved · See History</Typography>}
      {reading && (
        <>
          <Typography variant="h6">Study further</Typography>
          <Markdown>{reading}</Markdown>
        </>
      )}
    </Stack>
  );
}
