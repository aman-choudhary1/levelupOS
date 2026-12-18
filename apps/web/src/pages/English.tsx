import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Tab, Tabs } from '@mui/material';
import { useEnglishOverviewQuery } from '../api/endpoints';
import { ErrorState, LoadingList, PageHeader, StatCard } from '../components/ui';
import { PracticeTab, type PromptQ } from '../components/english/Practice';
import { MockTab } from '../components/english/Mock';
import { BankTab } from '../components/english/Bank';
import { PhrasesTab } from '../components/english/Phrases';
import { ProgressTab } from '../components/english/Progress';

export default function EnglishPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'practice';
  const o = useEnglishOverviewQuery();
  const [practiceQ, setPracticeQ] = useState<PromptQ | null>(null);
  const d = o.data;
  const trend = d?.averages.score !== null && d?.averages.scoreBefore !== null && d ? Math.round((d.averages.score! - d.averages.scoreBefore!) * 10) / 10 : null;
  return (
    <Box>
      <PageHeader
        eyebrow="Interview English & confidence"
        title="Speak with confidence"
        subtitle="Answer interview questions out loud, hear yourself, fix fillers and pace, prepare strong STAR answers and practise full mock interviews. A few minutes every day builds real confidence."
      />
      {o.isError ? (
        <ErrorState error={o.error} onRetry={o.refetch} />
      ) : !d ? (
        <LoadingList />
      ) : (
        <>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' }, mb: 2 }}>
            <StatCard label="Practice streak" value={`${d.streak} 🔥`} hint={d.practicedToday ? `${d.todayMinutes} min today` : 'not practised today yet'} color={d.practicedToday ? 'success' : 'warning'} />
            <StatCard label="Avg score (last 10)" value={d.averages.score ?? '—'} hint={trend !== null ? `${trend >= 0 ? '▲' : '▼'} ${Math.abs(trend)} vs previous 10` : 'after a few answers'} color="primary" />
            <StatCard label="Words / min" value={d.averages.wpm ?? '—'} hint="aim 110–160" color="info" />
            <StatCard label="Answers ready" value={`${d.questions.ready}/${d.questions.total}`} progress={d.questions.total ? (d.questions.ready / d.questions.total) * 100 : 0} color="success" onClick={() => setParams({ tab: 'bank' })} />
            <StatCard label="Phrases due" value={d.phrases.due} hint={`${d.phrases.total} in notebook`} color={d.phrases.due ? 'warning' : 'info'} onClick={() => setParams({ tab: 'phrases' })} />
          </Box>
          <Tabs value={tab} onChange={(_, v) => setParams({ tab: v })} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
            <Tab value="practice" label="Practice" />
            <Tab value="mock" label="Mock interview" />
            <Tab value="bank" label="Answer bank" />
            <Tab value="phrases" label={`Phrases${d.phrases.due ? ` (${d.phrases.due})` : ''}`} />
            <Tab value="progress" label="Progress" />
          </Tabs>
          {tab === 'practice' && <PracticeTab initial={practiceQ ?? d.prompt} fromBank={Boolean(practiceQ)} />}
          {tab === 'mock' && <MockTab />}
          {tab === 'bank' && (
            <BankTab
              onPractice={(q) => {
                setPracticeQ(q);
                setParams({ tab: 'practice' });
              }}
            />
          )}
          {tab === 'phrases' && <PhrasesTab />}
          {tab === 'progress' && <ProgressTab overview={d} />}
        </>
      )}
    </Box>
  );
}
