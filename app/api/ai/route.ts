import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { PROVIDERS } from '@/lib/providers';

export const runtime = 'nodejs';

// User-facing error copy, mirroring meeting-ai's wording.
function friendlyError(status: number): string {
  if (status === 401 || status === 403) {
    return 'Your API key was rejected. Check it in the ✨ AI tab.';
  }
  if (status === 429) {
    return "You've hit your provider's rate limit. Wait a few seconds and try again.";
  }
  if (status === 402) {
    return 'Your provider account is out of credits. Add billing on the provider, then try again.';
  }
  return 'The AI provider is having issues right now. Please try again shortly.';
}

export async function POST(req: Request) {
  let body: {
    provider?: string;
    apiKey?: string;
    system?: string;
    prompt?: string;
    maxTokens?: number;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const provider = PROVIDERS.find((p) => p.id === body.provider);
  const apiKey = body.apiKey?.trim();
  const prompt = body.prompt;
  const maxTokens = Math.min(Math.max(body.maxTokens ?? 1024, 16), 4096);

  if (!provider || !apiKey || typeof prompt !== 'string' || !prompt.trim()) {
    return NextResponse.json(
      { error: 'Missing provider, API key, or prompt' },
      { status: 400 },
    );
  }

  // The key is used for this one request and never stored or logged.
  try {
    if (provider.id === 'anthropic') {
      const client = new Anthropic({ apiKey });
      const message = await client.messages.create({
        model: provider.model,
        max_tokens: maxTokens,
        system: body.system,
        messages: [{ role: 'user', content: prompt }],
      });
      const text = message.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n');
      return NextResponse.json({ text });
    }

    const res = await fetch(`${provider.baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          ...(body.system ? [{ role: 'system', content: body.system }] : []),
          { role: 'user', content: prompt },
        ],
        [provider.maxTokensParam ?? 'max_tokens']: maxTokens,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: friendlyError(res.status) },
        { status: res.status },
      );
    }
    const data = await res.json();
    return NextResponse.json({ text: data.choices?.[0]?.message?.content ?? '' });
  } catch (e) {
    if (e instanceof Anthropic.APIError) {
      const status = e.status ?? 502;
      return NextResponse.json({ error: friendlyError(status) }, { status });
    }
    return NextResponse.json({ error: friendlyError(502) }, { status: 502 });
  }
}
