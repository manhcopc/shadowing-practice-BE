import '../../database/mock';
import '../../cache/mock';
import { API_KEY } from '../../auth/apikey/mock';
import supertest from 'supertest';
import app from '../../../src/app';
import Passage from '../../../src/database/model/Passage';
import { SEED_PASSAGES } from '../../../src/database/seedData';

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'test-only';
});
afterEach(() => jest.restoreAllMocks());

const legacy = SEED_PASSAGES[0];
const withAudio: Passage = {
  ...legacy,
  id: 'audio_sample',
  audio_url: 'https://example.test/full.wav',
  duration_sec: 7.25,
  focus_skill: 'Chunking',
  sentences: [
    {
      ...legacy.sentences[0],
      audio_url: 'https://example.test/first.wav',
      duration_sec: 3.5,
    },
  ],
};

describe.each([legacy, withAudio])(
  'Passage audio contract for $id',
  (passage) => {
    it('serves stored metadata in both the list and detail responses', async () => {
      const read = jest
        .spyOn(global, 'fetch')
        .mockImplementation(async () => Response.json([passage]));

      const request = supertest(app);
      const list = await request
        .get('/v1/shadowing/passages')
        .set('x-api-key', API_KEY)
        .expect(200);
      const detail = await request
        .get('/v1/shadowing/passages/' + passage.id)
        .set('x-api-key', API_KEY)
        .expect(200);

      expect(list.body.data).toEqual([
        { ...passage, sentence_count: passage.sentences.length },
      ]);
      expect(detail.body.data).toEqual(passage);
      for (const [url] of read.mock.calls) {
        const params = new URL(String(url)).searchParams;
        expect(params.get('is_published')).toBe('eq.true');
        expect(params.get('sentences.order')).toBe('order.asc');
      }
      expect(
        new URL(String(read.mock.calls[1][0])).searchParams.get('id'),
      ).toBe('eq.' + passage.id);
    });
  },
);

it('counts published passages and retains active topics with no passages', async () => {
  const topic = { id: 'daily_vibes', is_active: true, order: 1 };
  const read = jest.spyOn(global, 'fetch').mockResolvedValue(
    Response.json([
      { ...topic, passages: [{ count: 1 }] },
      { ...topic, id: 'empty', passages: [] },
    ]),
  );
  const response = await supertest(app)
    .get('/v1/shadowing/topics')
    .set('x-api-key', API_KEY)
    .expect(200);
  expect(
    response.body.data.map(
      (row: { passage_count: number }) => row.passage_count,
    ),
  ).toEqual([1, 0]);
  const params = new URL(String(read.mock.calls[0][0])).searchParams;
  expect(params.get('is_active')).toBe('eq.true');
  expect(params.get('passages.is_published')).toBe('eq.true');
});

it('returns an empty filtered list and 404 for missing passages without serving seed data', async () => {
  const read = jest
    .spyOn(global, 'fetch')
    .mockImplementation(async () => Response.json([]));
  const request = supertest(app);
  const list = await request
    .get('/v1/shadowing/passages?topic_id=daily_vibes&level=A2')
    .set('x-api-key', API_KEY)
    .expect(200);
  expect(list.body.data).toEqual([]);
  const params = new URL(String(read.mock.calls[0][0])).searchParams;
  expect(params.get('topic_id')).toBe('eq.daily_vibes');
  expect(params.get('level')).toBe('eq.A2');
  await request
    .get('/v1/shadowing/passages/pas_coffee_01')
    .set('x-api-key', API_KEY)
    .expect(404);
});

it('surfaces an upstream error instead of a successful empty catalog', async () => {
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(null, { status: 503 }));
  await supertest(app)
    .get('/v1/shadowing/topics')
    .set('x-api-key', API_KEY)
    .expect(500);
});
