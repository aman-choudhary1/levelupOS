import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Card, Chip, Grid, Link, List, ListItem, ListItemText, Stack, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import { useExamOverviewQuery, useMeQuery, useResourcesQuery, useRoadmapQuery, useWeakTopicsQuery } from '../api/endpoints';
import type { Progress, Subject } from '../api/types';
import { EmptyState, ErrorState, LabeledProgress, LoadingCards, PageHeader, SectionCard, StatCard } from '../components/ui';
import { RoadmapWorkspace } from '../components/RoadmapWorkspace';
import { ChecklistPanel } from '../components/ChecklistPanel';
import { PlanPanel } from '../components/exam/PlanPanel';
import { TutorWorkspace } from '../components/exam/TutorWorkspace';
import { QuestionBank } from '../components/exam/QuestionBank';
import { TestsPanel } from '../components/exam/TestsPanel';
import { MistakesPanel } from '../components/exam/MistakesPanel';
import { SubjectPerformanceCard } from '../components/exam/SubjectPerformance';
import { Chart } from '../components/Chart';
import { fmtDate, todayIso } from '../lib/format';

interface Overview {
  roadmap: { id: string; title: string; startDate: string; targetDate: string; meta: { facts?: Record<string, string>; targetNet?: number; examRules?: Record<string, number>; officialSyllabusVerified?: boolean; planNote?: string; diagnostic?: { questionCount: number; purpose: string } } };
  progress: Progress;
  sections: { technical: Progress; general: Progress };
  subjects: { id: string; title: string; section: string; priority: string | null; progress: Progress; recommendedTopics: number }[];
  plan: { totalDays: number; doneDays: number; dueDays: number; behindBy: number; today: { dayNumber: number; title: string; status: string } | null; planEnd: string | null };
  countdown: { examDate: string | null; daysToExam: number | null; daysToPlanEnd: number | null };
  mocks: { count: number; best: number | null; average: number | null; last: number | null; history: { id: string; date: string; score: number; maxScore: number }[] };
}

const FACT_LABELS: Record<string, string> = {
  notice: 'Notice',
  vacancies: 'Vacancies',
  pay: 'Pay',
  pattern: 'Exam pattern',
  marking: 'Marking',
  qualifying: 'Qualifying marks',
  selection: 'Selection',
  eligibility: 'Eligibility',
  examDate: 'Exam date',
};

function OverviewTab({ o, onTab }: { o: Overview; onTab: (t: string) => void }) {
  const weak = useWeakTopicsQuery();
  const target = o.roadmap.meta.targetNet ?? 85;
  const option = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: o.mocks.history.map((h) => new Date(h.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })) },
      yAxis: { type: 'value', min: -25, max: 100 },
      series: [
        { type: 'line', name: 'Net score', smooth: true, symbolSize: 8, data: o.mocks.history.map((h) => h.score), markLine: { symbol: 'none', data: [{ yAxis: target, name: 'Target' }], lineStyle: { type: 'dashed' }, label: { formatter: `target ${target}` } } },
      ],
    }),
    [o.mocks.history, target],
  );
  const facts = o.roadmap.meta.facts ?? {};
  return (
    <Grid container spacing={2}>
      <Grid size={12}>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' } }}>
          <StatCard label={o.countdown.daysToExam !== null ? 'Days to exam' : 'Days left in plan'} value={o.countdown.daysToExam ?? o.countdown.daysToPlanEnd ?? '—'} hint={o.countdown.examDate ? fmtDate(o.countdown.examDate) : 'set exam date in Settings'} />
          <StatCard label="Syllabus" value={`${Math.round(o.progress.percent)}%`} hint={`${o.progress.completed}/${o.progress.total} topics`} progress={o.progress.percent} color="success" />
          <StatCard label="Plan" value={`${o.plan.doneDays}/${o.plan.totalDays}`} hint={o.plan.behindBy ? `${o.plan.behindBy} day${o.plan.behindBy === 1 ? '' : 's'} behind` : 'on schedule'} color={o.plan.behindBy ? 'warning' : 'success'} onClick={() => onTab('plan')} />
          <StatCard label="Best full mock" value={o.mocks.best ?? '—'} hint={o.mocks.count ? `avg ${o.mocks.average} · ${o.mocks.count} taken · target ${target}` : `target ${target} (aspirational)`} color="info" onClick={() => onTab('mocks')} />
        </Box>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Section readiness" subtitle="80 technical + 20 general in the CBT">
          <Stack spacing={2}>
            <LabeledProgress label={`Technical (professional) · ${o.sections.technical.completed}/${o.sections.technical.total}`} value={o.sections.technical.percent} />
            <LabeledProgress label={`General · ${o.sections.general.completed}/${o.sections.general.total}`} value={o.sections.general.percent} color="success" />
          </Stack>
          <Typography variant="subtitle2" sx={{ mt: 3, mb: 1 }}>
            By subject
          </Typography>
          <Stack spacing={1.25}>
            {o.subjects.map((s) => (
              <Box key={s.id}>
                <LabeledProgress label={s.title} value={s.progress.percent} color={s.section === 'GENERAL' ? 'success' : 'primary'} />
              </Box>
            ))}
          </Stack>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <Stack spacing={2}>
          <SectionCard title="Mock score trend">
            {o.mocks.history.length ? (
              <Chart option={option} height={200} summary={`Full mock scores: ${o.mocks.history.map((h) => h.score).join(', ')}`} />
            ) : (
              <EmptyState compact title="No full mocks yet" description="Review at least 80 technical + 20 general questions, then take your first full mock." action={<Button variant="outlined" onClick={() => onTab('mocks')}>Go to mocks</Button>} />
            )}
          </SectionCard>
          <SectionCard title="Topic accuracy" subtitle="Weakest first · red = weak (≥3 answered, accuracy < 60%)">
            {weak.data?.filter((w) => w.answered > 0).length ? (
              <List dense disablePadding>
                {weak.data
                  .filter((w) => w.answered > 0)
                  .slice(0, 6)
                  .map((w) => (
                    <ListItem key={w.key} disableGutters>
                      <ListItemText primary={w.title} secondary={`${w.correct} correct · ${w.wrong} wrong · ${w.skipped} skipped`} />
                      <Chip size="small" color={w.weak ? 'error' : (w.accuracy ?? 0) >= 75 ? 'success' : 'warning'} label={w.accuracy === null ? '—' : `${w.accuracy}%`} />
                    </ListItem>
                  ))}
              </List>
            ) : (
              <Typography variant="body2" color="text.secondary">
                Take tests to discover weak topics.
              </Typography>
            )}
          </SectionCard>
        </Stack>
      </Grid>
      <Grid size={12}>
        <SubjectPerformanceCard />
      </Grid>
      <Grid size={{ xs: 12, md: 7 }}>
        <SectionCard title="Exam facts" subtitle="From the supplied recruitment notice (05 Nov 2026)">
          <Stack spacing={1}>
            {Object.entries(facts)
              .filter(([k]) => FACT_LABELS[k])
              .map(([k, v]) => (
                <Stack key={k} direction={{ xs: 'column', sm: 'row' }} spacing={{ sm: 2 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ width: { sm: 150 }, flexShrink: 0 }}>
                    {FACT_LABELS[k]}
                  </Typography>
                  <Typography variant="body2">{v}</Typography>
                </Stack>
              ))}
          </Stack>
          {o.roadmap.meta.diagnostic && (
            <Alert severity="info" sx={{ mt: 2 }}>
              Start with a {o.roadmap.meta.diagnostic.questionCount}-question diagnostic: {o.roadmap.meta.diagnostic.purpose}{' '}
              <Button size="small" onClick={() => onTab('mocks')}>
                Create diagnostic
              </Button>
            </Alert>
          )}
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 5 }}>
        <ChecklistPanel scope="exam-verification" emptyTitle="No verification checklist" createTitle="Official verification" />
      </Grid>
    </Grid>
  );
}

function SyllabusTab({ roadmapId }: { roadmapId: string }) {
  const [params, setParams] = useSearchParams();
  const section = (params.get('section') as 'TECHNICAL' | 'GENERAL' | null) ?? undefined;
  return (
    <Box>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={section ?? 'ALL'}
        onChange={(_, v) => {
          if (!v) return;
          const p = new URLSearchParams(params);
          if (v === 'ALL') p.delete('section');
          else p.set('section', v);
          setParams(p, { replace: true });
        }}
        sx={{ mb: 2 }}
        aria-label="Section"
      >
        <ToggleButton value="ALL">All</ToggleButton>
        <ToggleButton value="TECHNICAL">Technical</ToggleButton>
        <ToggleButton value="GENERAL">General</ToggleButton>
      </ToggleButtonGroup>
      <RoadmapWorkspace roadmapId={roadmapId} sectionFilter={section} showProvenanceNote />
    </Box>
  );
}

function SourcesTab({ roadmapId }: { roadmapId: string }) {
  const res = useResourcesQuery({ roadmapId });
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Source documents">
          <Stack spacing={1.5}>
            <Alert severity="warning" icon={<WarningAmberRounded />}>
              The detailed topic list is user-prepared plus recommended additions. It is <strong>not</strong> an officially verified syllabus. Re-check the official site before relying on topic coverage.
            </Alert>
            <Typography variant="body2">
              <strong>recruitment-notice.pdf</strong> — notice dated 05 Nov 2026 (exam format, eligibility, vacancies, pay). Stored privately in <code>sources/</code>.
            </Typography>
            <Typography variant="body2">
              <strong>user-prepared-syllabus.pdf</strong> — your detailed subject/topic list (imported as “From your syllabus”).
            </Typography>
            <Link href="https://cspc.co.in/" target="_blank" rel="noopener noreferrer">
              Official CSPC website <OpenInNewRounded sx={{ fontSize: 14 }} />
            </Link>
          </Stack>
        </SectionCard>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <SectionCard title="Preparation resources">
          {res.isError ? (
            <ErrorState error={res.error} onRetry={res.refetch} />
          ) : (
            <List dense disablePadding>
              {(res.data ?? []).map((r) => (
                <ListItem key={r.id} disableGutters>
                  <ListItemText
                    primary={
                      r.url ? (
                        <Link href={r.url} target="_blank" rel="noopener noreferrer">
                          {r.title} <OpenInNewRounded sx={{ fontSize: 12 }} />
                        </Link>
                      ) : (
                        r.title
                      )
                    }
                    secondary={r.topic?.title ?? r.category}
                  />
                  <Chip size="small" label={r.type.toLowerCase()} />
                </ListItem>
              ))}
            </List>
          )}
        </SectionCard>
      </Grid>
    </Grid>
  );
}

const TABS = [
  ['tutor', 'Study workspace'],
  ['overview', 'Overview'],
  ['syllabus', 'Syllabus'],
  ['plan', '60-day plan'],
  ['bank', 'Question bank'],
  ['mocks', 'Tests & mocks'],
  ['mistakes', 'Mistakes'],
  ['interview', 'Interview'],
  ['documents', 'Documents'],
  ['sources', 'Sources'],
] as const;

export default function ExamPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'tutor';
  const me = useMeQuery();
  const today = todayIso(me.data?.user.timezone);
  const q = useExamOverviewQuery();
  const o = q.data as Overview | null | undefined;
  const rm = useRoadmapQuery({ id: o?.roadmap.id ?? '' }, { skip: !o?.roadmap.id });
  const subjects: Subject[] = rm.data?.subjects ?? [];
  const setTab = (t: string) => setParams({ tab: t });

  if (q.isLoading) return <LoadingCards count={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!o)
    return (
      <Box>
        <PageHeader eyebrow="Exam" title="CSPDCL Programmer" />
        <EmptyState title="Exam roadmap not imported" description="Run `npm run db:seed` or Settings → Data → Re-import starter content. Your progress is never reset by re-importing." />
      </Box>
    );

  return (
    <Box>
      <PageHeader
        eyebrow="CSPDCL Programmer · Post code 23"
        title="Exam preparation"
        subtitle={
          <>
            100 MCQs · 120 minutes · 80 technical + 20 general · +1 / −0.25 / 0.{' '}
            <Chip size="small" color="warning" variant="outlined" label="Syllabus not officially verified" sx={{ ml: 0.5 }} />
          </>
        }
      />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2 }}>
        {TABS.map(([v, l]) => (
          <Tab key={v} value={v} label={l} />
        ))}
      </Tabs>
      {tab === 'tutor' && <TutorWorkspace />}
      {tab === 'overview' && <OverviewTab o={o} onTab={setTab} />}
      {tab === 'syllabus' && <SyllabusTab roadmapId={o.roadmap.id} />}
      {tab === 'plan' && <PlanPanel roadmapId={o.roadmap.id} today={today} />}
      {tab === 'bank' && <QuestionBank subjects={subjects} />}
      {tab === 'mocks' && <TestsPanel subjects={subjects} roadmapId={o.roadmap.id} />}
      {tab === 'mistakes' && <MistakesPanel source="EXAM" />}
      {tab === 'interview' && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 7 }}>
            <ChecklistPanel scope="exam-interview" createTitle="Interview preparation" />
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <Card sx={{ p: 2.5 }}>
              <Typography variant="h4" sx={{ mb: 1 }}>
                How the interview works
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Per the notice, shortlisted candidates face document verification followed by a 10-mark interview. Prepare a crisp introduction, project walkthrough and rapid-fire fundamentals. Use the Assistant’s interview practice if you enable AI.
              </Typography>
            </Card>
          </Grid>
        </Grid>
      )}
      {tab === 'documents' && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 6 }}>
            <ChecklistPanel scope="exam-documents" createTitle="Recruitment documents" />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <ChecklistPanel scope="exam-verification" createTitle="Official verification" />
          </Grid>
        </Grid>
      )}
      {tab === 'sources' && <SourcesTab roadmapId={o.roadmap.id} />}
    </Box>
  );
}
