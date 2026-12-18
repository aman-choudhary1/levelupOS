import { useState } from 'react';
import { Box, Button, Checkbox, IconButton, LinearProgress, List, ListItem, ListItemText, Stack, TextField, Typography } from '@mui/material';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { useChecklistsQuery, useCreateChecklistItemMutation, useCreateChecklistMutation, useDeleteChecklistItemMutation, useUpdateChecklistItemMutation } from '../api/endpoints';
import { EmptyState, QueryState, SectionCard } from './ui';

/** Editable checklist(s) for a scope, e.g. exam interview prep or recruitment documents. */
export function ChecklistPanel({ scope, emptyTitle = 'No checklist yet', createTitle }: { scope: string; emptyTitle?: string; createTitle?: string }) {
  const q = useChecklistsQuery(scope);
  const [createList] = useCreateChecklistMutation();
  const [createItem] = useCreateChecklistItemMutation();
  const [updateItem] = useUpdateChecklistItemMutation();
  const [deleteItem] = useDeleteChecklistItemMutation();
  const [draft, setDraft] = useState<Record<string, string>>({});
  return (
    <QueryState
      q={q}
      empty={
        <EmptyState
          compact
          title={emptyTitle}
          action={createTitle ? <Button variant="outlined" onClick={() => createList({ scope, title: createTitle })}>Create checklist</Button> : undefined}
        />
      }
    >
      {(lists) => (
        <Stack spacing={2}>
          {lists.map((l) => {
            const done = l.items.filter((i) => i.done).length;
            return (
              <SectionCard key={l.id} title={l.title} subtitle={`${done}/${l.items.length} done`}>
                <LinearProgress variant="determinate" value={l.items.length ? (done / l.items.length) * 100 : 0} sx={{ mb: 1.5, height: 6 }} aria-label={`${l.title} progress`} />
                <List dense disablePadding>
                  {l.items.map((i) => (
                    <ListItem
                      key={i.id}
                      disableGutters
                      alignItems="flex-start"
                      secondaryAction={
                        <IconButton size="small" aria-label={`Delete ${i.title}`} onClick={() => deleteItem({ id: i.id })}>
                          <DeleteOutlineRounded fontSize="small" />
                        </IconButton>
                      }
                    >
                      <Checkbox edge="start" checked={i.done} onChange={(e) => updateItem({ id: i.id, done: e.target.checked })} inputProps={{ 'aria-label': i.title }} sx={{ mt: -0.5 }} />
                      <ListItemText
                        primary={<Typography sx={{ fontWeight: 600, textDecoration: i.done ? 'line-through' : 'none', opacity: i.done ? 0.6 : 1 }}>{i.title}</Typography>}
                        secondary={i.details}
                      />
                    </ListItem>
                  ))}
                </List>
                <Box component="form" onSubmit={(e) => e.preventDefault()} sx={{ display: 'flex', gap: 1, mt: 1 }}>
                  <TextField placeholder="Add item…" value={draft[l.id] ?? ''} onChange={(e) => setDraft({ ...draft, [l.id]: e.target.value })} slotProps={{ htmlInput: { 'aria-label': `Add item to ${l.title}` } }} />
                  <Button
                    type="submit"
                    variant="outlined"
                    disabled={!draft[l.id]?.trim()}
                    onClick={() => createItem({ checklistId: l.id, title: draft[l.id] }).then(() => setDraft({ ...draft, [l.id]: '' }))}
                  >
                    Add
                  </Button>
                </Box>
              </SectionCard>
            );
          })}
        </Stack>
      )}
    </QueryState>
  );
}
