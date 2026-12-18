import { useNavigate, useParams } from 'react-router-dom';
import { Box, Button, Stack } from '@mui/material';
import ArchiveRounded from '@mui/icons-material/ArchiveRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { ROADMAP_KIND_LABEL } from '@levelup/shared';
import { useDeleteRoadmapMutation, useRoadmapQuery } from '../api/endpoints';
import { ErrorState, LoadingList, PageHeader, useConfirm, useToast } from '../components/ui';
import { RoadmapWorkspace } from '../components/RoadmapWorkspace';
import { RoadmapHeader } from '../components/RoadmapHeader';

export default function RoadmapPage() {
  const { id = '' } = useParams();
  const q = useRoadmapQuery({ id });
  const [remove] = useDeleteRoadmapMutation();
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  if (q.isLoading) return <LoadingList rows={8} />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const rm = q.data;
  return (
    <Box>
      <PageHeader
        eyebrow={ROADMAP_KIND_LABEL[rm.kind]}
        title={rm.title}
        actions={
          <Stack direction="row" spacing={1}>
            <Button
              startIcon={<ArchiveRounded />}
              onClick={async () => {
                if (await confirm({ title: 'Archive roadmap?', description: 'It will be hidden from lists and dashboards. Restore it any time from Roadmaps → Archived.', confirmLabel: 'Archive' })) {
                  await remove({ id: rm.id });
                  toast('Roadmap archived');
                  navigate('/learn');
                }
              }}
            >
              Archive
            </Button>
            <Button
              color="error"
              startIcon={<DeleteOutlineRounded />}
              onClick={async () => {
                if (await confirm({ title: `Delete "${rm.title}" permanently?`, description: 'All subjects, topics, notes on topics, revisions and plan days will be deleted. Export a backup first if unsure.', danger: true, confirmLabel: 'Delete forever', typeToConfirm: 'DELETE' })) {
                  await remove({ id: rm.id, hard: true });
                  toast('Roadmap deleted');
                  navigate('/learn');
                }
              }}
            >
              Delete
            </Button>
          </Stack>
        }
      />
      <RoadmapHeader rm={rm} />
      <RoadmapWorkspace roadmapId={rm.id} />
    </Box>
  );
}
