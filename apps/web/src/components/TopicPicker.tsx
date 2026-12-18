import { useMemo } from 'react';
import { Autocomplete, TextField } from '@mui/material';
import { useAllTopics } from '../lib/useQueries';

/** Searchable picker across every roadmap's topics (grouped by roadmap › subject). */
export function TopicPicker({ value, onChange, label = 'Topic', roadmapId }: { value: string | null; onChange: (id: string | null) => void; label?: string; roadmapId?: string }) {
  const { topics, isLoading } = useAllTopics(roadmapId);
  const selected = useMemo(() => topics.find((t) => t.id === value) ?? null, [topics, value]);
  return (
    <Autocomplete
      options={topics}
      loading={isLoading}
      groupBy={(o) => o.group}
      getOptionLabel={(o) => o.title}
      value={selected}
      onChange={(_, v) => onChange(v?.id ?? null)}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      renderInput={(p) => <TextField {...p} label={label} />}
    />
  );
}
