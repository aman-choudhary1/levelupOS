import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { MistakeReview } from '../components/MistakeReview';
import { Box, Button, ButtonGroup, Chip, Link, List, ListItem, ListItemText, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import SnoozeRounded from '@mui/icons-material/SnoozeRounded';
import { addDays, REVISION_INTERVALS } from '@levelup/shared';
import { useCompleteRevisionMutation, useMeQuery, useMistakeReviewQuery, useRevisionsQuery, useSnoozeRevisionMutation } from '../api/endpoints';
import type { Revision } from '../api/types';
import { EmptyState, PageHeader, QueryState, SectionCard, useToast } from '../components/ui';
import { fmtDate, fmtDateTime, relativeDay, todayIso } from '../lib/format';
import { errorMessage } from '../api/base';

const RATINGS = [
  { v: 'AGAIN', label: 'Again', tip: 'Forgot — restart at 1 day', color: 'error' as const },
  { v: 'HARD', label: 'Hard', tip: 'Shaky — repeat this interval', color: 'warning' as const },
  { v: 'GOOD', label: 'Good', tip: 'Recalled — next interval', color: 'primary' as const },
  { v: 'EASY', label: 'Easy', tip: 'Effortless — skip an interval', color: 'success' as const },
];

function RevisionRow({ r, today }: { r: Revision; today: string }) {
  const [complete, c] = useCompleteRevisionMutation();
  const [snooze] = useSnoozeRevisionMutation();
  const toast = useToast();
  const overdue = r.dueDate < today;
  const href = r.topic ? (r.topic.subject.roadmap.kind === 'EXAM' ? `/exam?tab=syllabus&topic=${r.topic.id}` : `/learn/${r.topic.subject.roadmap.id}?topic=${r.topic.id}`) : `/dsa?open=${r.dsaProblem?.id}`;
  return (
    <ListItem divider sx={{ flexWrap: 'wrap', gap: 1, py: 1.5 }}>
      <ListItemText
        sx={{ minWidth: 220 }}
        primary={
          <Link component={RouterLink} to={href} underline="hover" color="inherit" sx={{ fontWeight: 600 }}>
            {r.topic?.title ?? r.dsaProblem?.title}
          </Link>
        }
        secondary={
          <Stack direction="row" spacing={1} alignItems="center" component="span" flexWrap="wrap">
            <span>{r.topic ? `${r.topic.subject.roadmap.title} › ${r.topic.subject.title}` : 'DSA problem'}</span>
            <Chip size="small" label={`Review ${r.intervalIndex + 1}/${REVISION_INTERVALS.length}`} variant="outlined" sx={{ height: 20 }} />
            <Chip size="small" color={overdue ? 'error' : 'default'} label={relativeDay(r.dueDate, today)} sx={{ height: 20 }} />
          </Stack>
        }
        slotProps={{ secondary: { component: 'div' } }}
      />
      <Stack direction="row" spacing={1} alignItems="center">
        <ButtonGroup size="small" disabled={c.isLoading}>
          {RATINGS.map((x) => (
            <Tooltip key={x.v} title={x.tip}>
              <Button
                color={x.color}
                variant={x.v === 'GOOD' ? 'contained' : 'outlined'}
                onClick={() =>
                  complete({ id: r.id, rating: x.v })
                    .unwrap()
                    .then(() => toast(`Reviewed: ${x.label}`))
                    .catch((e) => toast(errorMessage(e), 'error'))
                }
              >
                {x.label}
              </Button>
            </Tooltip>
          ))}
        </ButtonGroup>
        <Tooltip title="Snooze 1 day">
          <Button size="small" color="inherit" onClick={() => snooze({ id: r.id, days: 1 })} aria-label="Snooze one day">
            <SnoozeRounded fontSize="small" />
          </Button>
        </Tooltip>
      </Stack>
    </ListItem>
  );
}

export default function RevisionsPage() {
  const me = useMeQuery();
  const today = todayIso(me.data?.user.timezone);
  const [params, setParams] = useSearchParams();
  const TABS = ['due', 'upcoming', 'history', 'mistakes'];
  const tab = Math.max(0, TABS.indexOf(params.get('tab') ?? 'due'));
  const setTab = (i: number) => setParams(i ? { tab: TABS[i]! } : {});
  const mistakes = useMistakeReviewQuery({ scope: 'due' });
  const due = useRevisionsQuery({ dueBefore: today });
  const upcoming = useRevisionsQuery({ dueBefore: addDays(today, 30) });
  const done = useRevisionsQuery({ status: 'done' }, { skip: tab !== 2 });
  return (
    <Box>
      <PageHeader
        eyebrow="Retention"
        title="Revisions"
        subtitle={`Completing a topic or solving a problem schedules reviews at ${REVISION_INTERVALS.join(', ')} days. Rate your recall to adapt the next interval.`}
      />
      <Tabs value={tab} onChange={(_, v: number) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        <Tab label={`Due now${due.data ? ` (${due.data.length})` : ''}`} />
        <Tab label="Upcoming 30 days" />
        <Tab label="History" />
        <Tab label={`Mistakes${mistakes.data?.total ? ` (${mistakes.data.total})` : ''}`} />
      </Tabs>
      {tab === 3 ? (
        <MistakeReview />
      ) : (
      <SectionCard>
        {tab === 0 && (
          <QueryState q={due} empty={<EmptyState icon={<ReplayRounded />} title="No reviews due" description="Mark topics complete in any roadmap, or solve DSA problems — reviews will appear here on the right day." />}>
            {(list) => (
              <List disablePadding>
                {list.map((r) => (
                  <RevisionRow key={r.id} r={r} today={today} />
                ))}
              </List>
            )}
          </QueryState>
        )}
        {tab === 1 && (
          <QueryState q={upcoming} isEmpty={(l) => l.filter((r) => r.dueDate > today).length === 0} empty={<EmptyState title="Nothing scheduled ahead" />}>
            {(list) => (
              <List disablePadding>
                {list
                  .filter((r) => r.dueDate > today)
                  .map((r) => (
                    <ListItem key={r.id} divider>
                      <ListItemText primary={r.topic?.title ?? r.dsaProblem?.title} secondary={r.topic?.subject.roadmap.title ?? 'DSA'} />
                      <Typography variant="body2" color="text.secondary">
                        {fmtDate(r.dueDate)} · {relativeDay(r.dueDate, today)}
                      </Typography>
                    </ListItem>
                  ))}
              </List>
            )}
          </QueryState>
        )}
        {tab === 2 && (
          <QueryState q={done} empty={<EmptyState title="No completed reviews yet" />}>
            {(list) => (
              <List disablePadding>
                {list.map((r) => (
                  <ListItem key={r.id} divider>
                    <ListItemText primary={r.topic?.title ?? r.dsaProblem?.title} secondary={`Rated ${r.rating?.toLowerCase()} · review ${r.intervalIndex + 1}`} />
                    <Typography variant="body2" color="text.secondary">
                      {fmtDateTime(r.completedAt)}
                    </Typography>
                  </ListItem>
                ))}
              </List>
            )}
          </QueryState>
        )}
      </SectionCard>
      )}
    </Box>
  );
}
