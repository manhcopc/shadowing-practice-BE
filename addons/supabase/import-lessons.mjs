import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const source = resolve('../tts-service');
execFileSync('python3', ['-B', join(source, 'check_passages.py')], {
  stdio: 'inherit',
});
const url = new URL(process.env.SUPABASE_URL);
const key = process.env.SUPABASE_SECRET_KEY;
assert(
  key && url.protocol === 'https:',
  'Configure Supabase backend credentials',
);
const storage = new URL('/storage/v1/object/', url);
const headers = { apikey: key };
const topics = {
  daily_vibes: [
    'Daily Vibes & Coffee Culture',
    'Nhịp sống và văn hóa cà phê',
    'Chunking',
    'coffee',
    1,
  ],
  habits_productivity: [
    'Habits & Productivity',
    'Thói quen và năng suất',
    'Weak forms',
    'schedule',
    2,
  ],
  city_life: [
    'City Life & Moments',
    'Khoảnh khắc thành thị',
    'Storytelling intonation',
    'location_city',
    3,
  ],
  tech_modern_life: [
    'Tech & Modern Life',
    'Công nghệ và đời sống',
    'Compound noun stress',
    'devices',
    4,
  ],
};

async function ensureAudio(directory, name) {
  assert.equal(name, basename(name));
  const bytes = await readFile(join(directory, name));
  const path = 'lesson-audio/' + encodeURIComponent(name);
  const publicUrl = new URL('public/' + path, storage);
  let response = await fetch(publicUrl);
  if (!response.ok) {
    // Storage can return HTTP 400 for a missing object. Only create, never overwrite.
    const upload = await fetch(new URL(path, storage), {
      method: 'POST',
      headers: { ...headers, 'content-type': 'audio/wav', 'x-upsert': 'false' },
      body: bytes,
    });
    if (!upload.ok && ![400, 409].includes(upload.status)) {
      throw Error('Upload ' + name + ': HTTP ' + upload.status);
    }
    response = await fetch(publicUrl.href + '?verify=' + Date.now());
  }
  assert(response.ok, 'Missing public WAV: ' + name);
  assert(
    bytes.equals(Buffer.from(await response.arrayBuffer())),
    'WAV differs: ' + name,
  );
  return publicUrl.href;
}

for (const folder of (await readdir(join(source, 'passages'))).sort()) {
  if (!folder.startsWith('topic_')) continue;
  const dir = join(source, 'output', folder);
  for (const file of (await readdir(dir))
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const lesson = JSON.parse(await readFile(join(dir, file), 'utf8'));
    const [title, title_vi, focus, icon, order] = topics[lesson.topic_id];
    const topic = {
      id: lesson.topic_id,
      title,
      title_vi,
      description: focus,
      icon,
      order,
    };
    lesson.focus_skill = focus;
    lesson.duration_sec = lesson.full_audio_duration_sec;
    lesson.audio_url = await ensureAudio(dir, lesson.full_audio_file);
    await Promise.all(
      lesson.sentences.map(async (s) => {
        s.audio_url = await ensureAudio(dir, s.audio_file);
      }),
    );
    const response = await fetch(
      new URL('/rest/v1/rpc/publish_shadowing_lesson', url),
      {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ topic, lesson }),
      },
    );
    assert(
      response.ok,
      'Publish ' +
        lesson.id +
        ': HTTP ' +
        response.status +
        ' ' +
        (await response.text()),
    );
    console.log('Verified and published', lesson.id);
  }
}
