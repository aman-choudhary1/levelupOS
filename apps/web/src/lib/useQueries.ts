import { useMemo } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';
import { useRoadmapQuery, useRoadmapsQuery } from '../api/endpoints';
import type { RoadmapKind } from '../api/types';

/** The first roadmap of a kind (seeded DSA / System Design / AI roadmaps) with its detail. */
export function useRoadmapByKind(kind: RoadmapKind) {
  const list = useRoadmapsQuery({ kind });
  const id = list.data?.[0]?.id;
  const detail = useRoadmapQuery(id ? { id } : skipToken);
  return { list, detail, id };
}

/** Every topic across up to 6 roadmaps, grouped "Roadmap › Subject" for pickers. */
export function useAllTopics(roadmapId?: string) {
  const list = useRoadmapsQuery();
  const ids = (list.data ?? []).filter((r) => !roadmapId || r.id === roadmapId).map((r) => r.id);
  const r0 = useRoadmapQuery(ids[0] ? { id: ids[0] } : skipToken);
  const r1 = useRoadmapQuery(ids[1] ? { id: ids[1] } : skipToken);
  const r2 = useRoadmapQuery(ids[2] ? { id: ids[2] } : skipToken);
  const r3 = useRoadmapQuery(ids[3] ? { id: ids[3] } : skipToken);
  const r4 = useRoadmapQuery(ids[4] ? { id: ids[4] } : skipToken);
  const r5 = useRoadmapQuery(ids[5] ? { id: ids[5] } : skipToken);
  const d = [r0.data, r1.data, r2.data, r3.data, r4.data, r5.data];
  const topics = useMemo(
    () =>
      d.flatMap((r) =>
        r ? r.subjects.flatMap((s) => s.topics.map((t) => ({ id: t.id, title: t.title, status: t.status, group: `${r.title} › ${s.title}`, roadmapId: r.id }))) : [],
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r0.data, r1.data, r2.data, r3.data, r4.data, r5.data],
  );
  return { topics, isLoading: list.isLoading || r0.isLoading };
}
