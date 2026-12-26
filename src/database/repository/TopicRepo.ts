import Topic from '../model/Topic';
import { readCatalog } from '../supabase';

type TopicRow = Omit<Topic, 'passage_count'> & {
  passages: { count: number }[];
};

async function findAllActive(): Promise<Topic[]> {
  const rows = await readCatalog<TopicRow>('topics', {
    select:
      'id,title,title_vi,description,icon,order,is_active,passages(count)',
    is_active: 'eq.true',
    'passages.is_published': 'eq.true',
    order: 'order.asc,id.asc',
  });
  return rows.map(({ passages, ...topic }) => ({
    ...topic,
    passage_count: passages[0]?.count ?? 0,
  }));
}

export default { findAllActive };
