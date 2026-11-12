import got from 'got';
import * as cheerio from 'cheerio';

interface FinVizTable {
    release: string;
    actual: string;
    date: string;
    expected: string;
    for: string;
    impact: number;
    prior: string;
    time: string;
}

// Finviz moved the events table off the homepage. The economic calendar page embeds the
// whole week as JSON (same source scripts/scrapeCalendar.py uses). Its location has changed:
//   until ~2026-10-29: <script id="route-init-data">  -> data.entries
//   since ~2026-10-30: <script type="application/json" data-ssr-props="ssr-island-N">  (nesting unconfirmed)
// So we check every candidate script and search each one for the "entries" array instead of a fixed path.
const CALENDAR_URL = 'https://finviz.com/calendar/economic';
const DATA_SCRIPTS = 'script#route-init-data, script[data-ssr-props]';

// Depth-first search for an array named "entries" whose items look like calendar events.
const findEntries = (node: any): any[] | null => {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node.entries) && node.entries.some((e: any) => e && typeof e.event === 'string')) {
    return node.entries;
  }
  const children = Array.isArray(node) ? node : Object.values(node);
  for (const child of children) {
    const found = findEntries(child);
    if (found) return found;
  }
  return null;
};

const display = (v: unknown): string => (v === null || v === undefined || v === '' ? '-' : String(v));

// "2026-10-13T08:30:00" -> "8:30AM". Parsed from the string so the server timezone can't shift it.
const formatTime = (iso: string): string => {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return '-';
  const hour = parseInt(m[1], 10);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${m[2]}${suffix}`;
};

const localDateKey = (d: Date): string => {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

export const getFinvizEventsTable = async (
): Promise<FinVizTable[]> => {
  // Finviz rejects got's default User-Agent; same header the screener uses.
  const result = await got(CALENDAR_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; discord-stock-bot/1.0)' },
  });
  const $ = cheerio.load(result.body);
  const scripts = $(DATA_SCRIPTS).toArray();
  if (scripts.length === 0) {
    throw new Error(`!events: no route-init-data or data-ssr-props script tag found at ${CALENDAR_URL}`);
  }

  let entries: any[] | null = null;
  for (const el of scripts) {
    const raw = $(el).html();
    if (!raw) continue;
    try {
      entries = findEntries(JSON.parse(raw));
    } catch {
      continue; // not JSON; try the next script
    }
    if (entries) break;
  }
  if (!entries) {
    throw new Error(`!events: found ${scripts.length} data script(s) but no "entries" array at ${CALENDAR_URL}`);
  }

  const today = localDateKey(new Date());

  return entries
    .filter((entry) => typeof entry.date === 'string' && entry.date.startsWith(today))
    .map((entry) => ({
      release: display(entry.event),
      actual: display(entry.actual),
      date: entry.date.substring(5, 10),
      expected: display(entry.forecast),
      for: display(entry.reference),
      impact: Number(entry.importance) || 0,
      prior: display(entry.previous),
      time: formatTime(entry.date),
    }));
};
