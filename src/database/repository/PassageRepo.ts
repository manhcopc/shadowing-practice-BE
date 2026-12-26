import Passage, { PassageSummary } from '../model/Passage';
import { readCatalog } from '../supabase';

export interface PassageFilter {
  topicId?: string;
  level?: string;
}

const passageQuery = {
  select:
    'id,topic_id,title,level,default_wpm,description,total_words,focus_skill,audio_url,duration_sec,is_published,created_at,sentences(order,text,translation,word_count,audio_url,duration_sec)',
  is_published: 'eq.true',
  'sentences.order': 'order.asc',
};

async function findSummaries(
  filter: PassageFilter = {},
): Promise<PassageSummary[]> {
  const query: Record<string, string> = {
    ...passageQuery,
    order: 'title.asc,id.asc',
  };
  if (filter.topicId) query.topic_id = 'eq.' + filter.topicId;
  if (filter.level) query.level = 'eq.' + filter.level;
  const rows = await readCatalog<Passage>('passages', query);
  return rows.map((passage) => ({
    ...passage,
    sentence_count: passage.sentences.length,
  }));
}

async function findById(id: string): Promise<Passage | null> {
  const [passage] = await readCatalog<Passage>('passages', {
    ...passageQuery,
    id: 'eq.' + id,
    limit: '1',
  });
  return passage ?? null;
}

export default { findSummaries, findById };
