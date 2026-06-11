import { NextResponse } from 'next/server';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { splitSentences } from '@/lib/summarize';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  let url: string;
  try {
    ({ url } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  if (typeof url !== 'string') {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 });
  }
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: 'Invalid URL' }, { status: 400 });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return NextResponse.json({ error: 'Only http(s) URLs are supported' }, { status: 400 });
  }

  let html: string;
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: `Site responded with ${res.status} ${res.statusText}` },
        { status: 502 },
      );
    }
    html = await res.text();
  } catch {
    return NextResponse.json(
      { error: 'Could not fetch that site. Check the link and try again.' },
      { status: 502 },
    );
  }

  // Suppress jsdom CSS-parsing noise from real-world pages.
  const virtualConsole = new VirtualConsole();
  const dom = new JSDOM(html, { url: parsed.toString(), virtualConsole });
  const article = new Readability(dom.window.document).parse();

  const text = article?.textContent?.trim();
  if (!text) {
    return NextResponse.json(
      { error: 'Could not extract readable text from that page.' },
      { status: 422 },
    );
  }

  // Paragraphs first, then sentences, so speech pauses land naturally.
  const lines = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => splitSentences(p));

  return NextResponse.json({
    title: article?.title || parsed.hostname,
    lines,
  });
}
