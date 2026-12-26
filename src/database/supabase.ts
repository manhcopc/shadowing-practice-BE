import { InternalError } from '../core/ApiError';
import Logger from '../core/Logger';

// Only the backend calls the Data API. The mobile API key is never forwarded.
export async function readCatalog<T>(
  table: 'topics' | 'passages',
  query: Record<string, string>,
): Promise<T[]> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!base || !key) throw new InternalError('Missing Supabase configuration');

  const url = new URL('/rest/v1/' + table, base);
  url.search = new URLSearchParams(query).toString();
  try {
    const response = await fetch(url, {
      headers: { apikey: key },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Expected a row list');
    return rows;
  } catch (error) {
    Logger.error(
      'Supabase catalog read failed for ' + table + ': ' + String(error),
    );
    throw new InternalError('Unable to load lesson catalog');
  }
}
