// Minimal EPUB text extraction: an EPUB is a zip with an OPF manifest and
// XHTML chapters. We walk the spine in reading order and pull plain text.

import JSZip from 'jszip';

export interface EpubChapter {
  title: string;
  text: string;
}

export interface EpubBook {
  title: string;
  chapters: EpubChapter[];
}

function firstByTag(doc: Document | Element, tag: string): Element | undefined {
  return doc.getElementsByTagNameNS('*', tag)[0];
}

export async function parseEpub(data: ArrayBuffer): Promise<EpubBook> {
  const zip = await JSZip.loadAsync(data);
  const parser = new DOMParser();

  const containerXml = await zip.file('META-INF/container.xml')?.async('string');
  if (!containerXml) throw new Error('Not a valid EPUB (missing container.xml).');
  const container = parser.parseFromString(containerXml, 'application/xml');
  const opfPath = firstByTag(container, 'rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error('Not a valid EPUB (missing rootfile).');

  const opfXml = await zip.file(opfPath)?.async('string');
  if (!opfXml) throw new Error('Not a valid EPUB (missing package file).');
  const opf = parser.parseFromString(opfXml, 'application/xml');
  const baseDir = opfPath.includes('/')
    ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1)
    : '';

  const bookTitle = firstByTag(opf, 'title')?.textContent?.trim() || 'EPUB book';

  const manifest = new Map<string, string>();
  for (const item of Array.from(opf.getElementsByTagNameNS('*', 'item'))) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) manifest.set(id, href);
  }

  const chapters: EpubChapter[] = [];
  for (const itemref of Array.from(opf.getElementsByTagNameNS('*', 'itemref'))) {
    const href = manifest.get(itemref.getAttribute('idref') ?? '');
    if (!href) continue;
    const path = decodeURIComponent(baseDir + href).replace(/#.*$/, '');
    const html = await zip.file(path)?.async('string');
    if (!html) continue;

    // text/html parsing is tolerant of the XHTML quirks real EPUBs have.
    const doc = parser.parseFromString(html, 'text/html');
    const parts: string[] = [];
    doc.body
      ?.querySelectorAll('p, h1, h2, h3, h4, h5, li, blockquote, td')
      .forEach((el) => {
        const t = el.textContent?.replace(/\s+/g, ' ').trim();
        if (t) parts.push(t);
      });
    const text = parts.length
      ? parts.join('\n')
      : (doc.body?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length < 20) continue; // skip covers/blank pages

    const heading =
      doc.body?.querySelector('h1, h2, h3')?.textContent?.replace(/\s+/g, ' ').trim() ||
      doc.title?.trim() ||
      `Chapter ${chapters.length + 1}`;
    chapters.push({ title: heading, text });
  }

  return { title: bookTitle, chapters };
}
