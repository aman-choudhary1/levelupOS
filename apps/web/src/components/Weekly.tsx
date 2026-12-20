import { useState } from 'react';
import { Stack, Typography, Button, Card } from '@mui/material';
import type { StudyQuestion } from '@levelup/shared';
import type { CourseLesson } from '../api/types';
import { useLazyAiReadingQuery, useNotesQuery, useCreateNoteMutation } from '../api/endpoints';
import { errorMessage } from '../api/base';
import { useToast } from './ui';
import { Quiz } from './AiReader';
import { Markdown } from './Markdown';

export function Weekly({
  lessons,
  today,
  open,
  weak,
  due,
  path,
}: {
  lessons: CourseLesson[];
  today: string;
  open: (l: CourseLesson) => void;
  weak: (l: CourseLesson) => boolean;
  due: (l: CourseLesson) => boolean;
  path: string;
}) {
  const [read] = useLazyAiReadingQuery();
  const [record] = useCreateNoteMutation();
  const history = useNotesQuery({ category: 'AI weekly' });
  const toast = useToast();
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const priority = lessons.filter((l) => weak(l) || due(l));
  const pool = lessons.filter((l) => l.quizCount > 0);
  const studied = pool.filter((l) => weak(l) || due(l) || l.done || l.status === 'LEARNING');
  const week = Math.floor((Date.parse(today) / 86400000 + 3) / 7);
  const selected = (studied.length ? studied : pool.slice(0, 5)).sort((a, b) => Number(priority.includes(b)) - Number(priority.includes(a)));
  async function start() {
    setLoading(true);
    try {
      const items = await Promise.all(
        selected.slice(0, 5).map(async (l) => {
          const qs = (await read(l.id, true).unwrap()).questions;
          const q = qs[week % qs.length]!;
          return { ...q, question: l.title + ' · ' + q.question };
        }),
      );
      setQuestions(items);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setLoading(false);
    }
  }
  return (
    <Stack gap={2}>
      <Card sx={{ p: 2.5 }}>
        <Stack gap={1.5} alignItems="flex-start">
          <Typography variant="h5">Weekly check · {path}</Typography>
          <Typography>
            {studied.length
              ? 'Practice from lessons you opened or completed. Weak and due topics come first.'
              : 'Start with a diagnostic from the first lessons.'}{' '}
            Questions rotate weekly. Scores are saved separately from lesson quizzes.
          </Typography>
          {!questions.length ? (
            <Button variant="contained" onClick={start} disabled={loading || !selected.length}>
              Start weekly quiz · {Math.min(5, selected.length)} questions
            </Button>
          ) : (
            <Quiz
              questions={questions}
              save={async (score, markdown) => {
                try {
                  await record({
                    category: 'AI weekly',
                    title: path + ' · ' + today + ' · ' + score + '%',
                    tags: ['weekly'],
                    markdown,
                  }).unwrap();
                } catch (e) {
                  toast(errorMessage(e), 'error');
                  throw e;
                }
              }}
            />
          )}
        </Stack>
      </Card>
      <Card sx={{ p: 2.5 }}>
        <Typography variant="h6">Practice queue · {priority.length}</Typography>
        <Typography variant="body2" color="text.secondary">
          Latest lesson quiz below 80%, failed recall or due today. Use Deep dive to practise recall.
        </Typography>
        {priority.map((l) => (
          <Button key={l.id} sx={{ display: 'block', textAlign: 'left' }} onClick={() => open(l)}>
            {l.title} · {due(l) ? 'Due' : l.evidence.reviews === 0 ? 'Retry recall' : l.evidence.score + '%'}
          </Button>
        ))}
      </Card>
      <Card sx={{ p: 2.5 }}>
        <Typography variant="h6">Weekly history</Typography>
        {history.data?.map((n) => (
          <details key={n.id}>
            <summary>{n.title}</summary>
            <Markdown>{n.markdown}</Markdown>
          </details>
        ))}
        {!history.data?.length && <Typography>No weekly attempts yet.</Typography>}
      </Card>
    </Stack>
  );
}
