import { CorpusSource } from './corpus';

function extractBrowserCitedDois(text: string): string[] {
  const matches = text.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g) || [];
  return Array.from(
    new Set(matches.map((m) => m.replace(/[.,;)\]]+$/, '')))
  ).slice(0, 24);
}

const BROWSER_STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'into', 'over', 'such', 'than', 'then', 'they', 'their',
  'there', 'these', 'those', 'which', 'while', 'using', 'used', 'between',
  'study', 'paper', 'research', 'analysis', 'results', 'based', 'method', 'system',
  'yang', 'dan', 'untuk', 'dari', 'dengan', 'pada', 'dalam', 'adalah', 'sebagai',
  'bahwa', 'oleh', 'atau', 'juga', 'dapat', 'akan', 'tidak', 'telah', 'lebih',
  'seperti', 'tersebut', 'terhadap', 'melalui', 'karena', 'antara', 'sehingga',
  'secara', 'serta', 'yaitu', 'yakni', 'maupun', 'namun', 'tetapi', 'bahkan',
  'masih', 'sudah', 'harus', 'perlu', 'bisa', 'satu', 'dua', 'tiga', 'empat',
  'lima', 'penelitian', 'hasil', 'data', 'merupakan', 'dilakukan', 'digunakan',
  'menunjukkan', 'berdasarkan', 'bagian', 'bab', 'tabel', 'gambar', 'halaman',
]);

function findBrowserBibliographyOffset(text: string): number {
  const re =
    /^\s*(?:\d+(?:\.\d+)*\.?\s+)?(daftar\s+pustaka|daftar\s+referensi|references|bibliography|bibliografi|works\s+cited)\s*:?\s*$/gim;
  let lastOffset = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const after = text.slice(m.index, m.index + 240);
    if (/\.\.\.\.\s*\d+|hal\.\s*\d+/i.test(after)) continue;
    lastOffset = m.index;
  }
  return lastOffset >= 0 ? lastOffset : text.length;
}

function extractBrowserBibliographyQueries(text: string): string[] {
  const bibStart = findBrowserBibliographyOffset(text);
  if (bibStart >= text.length - 30) return [];
  const bibText = text.slice(bibStart);
  const lines = bibText
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 24 && !/^(daftar\s+pustaka|references|bibliography)/i.test(l));

  const out: string[] = [];
  for (const ln of lines) {
    const quotedTitle = ln.match(/["“]([^"”]{15,120})["”]/)?.[1];
    const afterYear = ln.match(/\(\d{4}\)[.,:\s]+([^.]{15,120})/)?.[1];
    const rawCandidate = quotedTitle || afterYear || ln;
    const words = rawCandidate
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/10\.\d{4,9}\/\S+/g, ' ')
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !BROWSER_STOP_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w))
      .slice(0, 6)
      .join(' ');
    if (words.length >= 12) out.push(words);
    if (out.length >= 14) break;
  }
  return Array.from(new Set(out));
}

function extractBrowserDistributedBodyQueries(text: string): string[] {
  const bibStart = findBrowserBibliographyOffset(text);
  const fullBody = text.slice(0, bibStart).trim() || text;
  const startOffset =
    fullBody.length > 2600 ? Math.min(1800, Math.floor(fullBody.length * 0.08)) : 0;
  const body = fullBody.slice(startOffset).trim() || fullBody;

  const sentences = body
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => {
      if (/\.{4,}\s*\d+$/.test(s)) return false;
      const wc = (s.match(/[\p{L}\p{N}]+/gu) || []).length;
      if (wc < 8 || wc > 60) return false;
      if (s === s.toUpperCase() && /[A-Z]/.test(s)) return false;
      return true;
    });

  if (sentences.length === 0) {
    const fallback = body
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !BROWSER_STOP_WORDS.has(w.toLowerCase()))
      .slice(0, 5)
      .join(' ');
    return fallback ? [fallback] : [];
  }

  const picked: string[] = [];
  const sampleFractions = [
    0.04, 0.1, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.58, 0.64, 0.7, 0.76, 0.82, 0.88, 0.94,
  ];
  for (const frac of sampleFractions) {
    const idx = Math.min(sentences.length - 1, Math.floor(sentences.length * frac));
    const kw = sentences[idx]
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !BROWSER_STOP_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w))
      .slice(0, 5)
      .join(' ');
    if (kw.length >= 12) picked.push(kw);
  }
  return Array.from(new Set(picked)).slice(0, 16);
}

/**
 * Extracts concise 2-to-3 word domain/encyclopedic concepts from title, headings, and frequent bigrams
 * so Wikipedia EN/ID and Wikibooks EN/ID match encyclopedic definitions instead of noisy long sentences.
 */
function extractBrowserConceptQueries(text: string): string[] {
  const bibStart = findBrowserBibliographyOffset(text);
  const body = text.slice(0, bibStart).trim() || text;
  const concepts: string[] = [];
  const seen = new Set<string>();

  const pushConcept = (raw: string) => {
    const clean = raw
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !BROWSER_STOP_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w))
      .slice(0, 3)
      .join(' ')
      .trim();
    const key = clean.toLowerCase();
    if (clean.length >= 6 && !seen.has(key)) {
      seen.add(key);
      concepts.push(clean);
    }
  };

  // 1. Title & ALL-CAPS / Section Headings in front-matter & chapters
  const lines = body.split(/\r?\n+/).slice(0, 140);
  for (const ln of lines) {
    const t = ln.trim();
    if (t.length < 10 || t.length > 95) continue;
    if (/^(?:BAB\s+[IVX0-9]+|\d+(?:\.\d+)*\s+[A-Z]|PENERAPAN|ANALISIS|IMPLEMENTASI|SISTEM)/i.test(t) || t === t.toUpperCase()) {
      pushConcept(t);
    }
    if (concepts.length >= 4) break;
  }

  // 2. High-frequency non-stopword 2-word concepts across body prose
  const words = body.slice(0, 45000).match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9-]{2,}/g) || [];
  const bigramFreq = new Map<string, { display: string; count: number }>();
  for (let i = 0; i < words.length - 1; i++) {
    const w0 = words[i];
    const w1 = words[i + 1];
    const l0 = w0.toLowerCase();
    const l1 = w1.toLowerCase();
    if (w0.length < 4 || w1.length < 4) continue;
    if (BROWSER_STOP_WORDS.has(l0) || BROWSER_STOP_WORDS.has(l1)) continue;
    const key = `${l0} ${l1}`;
    const existing = bigramFreq.get(key);
    if (existing) existing.count++;
    else bigramFreq.set(key, { display: `${w0} ${w1}`, count: 1 });
  }

  const topBigrams = Array.from(bigramFreq.values())
    .filter((b) => b.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  for (const bg of topBigrams) {
    pushConcept(bg.display);
    if (concepts.length >= 10) break;
  }

  return concepts.slice(0, 10);
}

export interface BrowserParsedDocument {
  fileName: string;
  fileType: 'pdf' | 'docx' | 'odt' | 'rtf' | 'txt' | 'md' | 'tex' | 'html' | 'unknown';
  byteSize: number;
  extractedTitle: string;
  text: string;
  wordCount: number;
  estimatedPages: number;
  warnings: string[];
  parsedLocally: boolean;
}

async function inflateBytesBrowser(
  bytes: Uint8Array,
  format: 'deflate' | 'deflate-raw'
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream(format);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function bytesToLatin1(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const step = 32768;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + step));
    let s = '';
    for (let j = 0; j < slice.length; j++) s += String.fromCharCode(slice[j]);
    chunks.push(s);
  }
  return chunks.join('');
}

async function extractZipEntriesBrowser(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return files;

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let n = 0; n < totalEntries && cdOffset + 46 <= bytes.length; n++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compression = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!/^(word\/document\.xml|content\.xml)$/i.test(fileName)) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) continue;

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    if (compression === 0) {
      files.set(fileName, rawSlice);
    } else if (compression === 8) {
      const inflated = await inflateBytesBrowser(rawSlice, 'deflate-raw');
      if (inflated) files.set(fileName, inflated);
    }
  }
  return files;
}

function decodePdfLiteralBrowser(raw: string): string {
  const bytes: number[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || next;
        bytes.push(parseInt(oct, 8) & 0xff);
        i += 1 + oct.length;
        continue;
      }
      if (next === 'n') bytes.push(10);
      else if (next === 'r') bytes.push(13);
      else if (next === 't') bytes.push(9);
      else if (next === '(') bytes.push(40);
      else if (next === ')') bytes.push(41);
      else if (next === '\\') bytes.push(92);
      else bytes.push(next.charCodeAt(0) & 0xff);
      i += 2;
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff);
      i++;
    }
  }
  return bytes
    .map((b) =>
      b === 0x91 || b === 0x92
        ? "'"
        : b === 0x93 || b === 0x94
          ? '"'
          : b === 0x96 || b === 0x97
            ? '-'
            : String.fromCharCode(b)
    )
    .join('');
}

function decodeUtf16BeHex(dstHex: string): string {
  const clean = dstHex.replace(/\s+/g, '');
  if (clean.length <= 2) {
    const cp = parseInt(clean, 16);
    return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : '';
  }
  let s = '';
  for (let i = 0; i < clean.length; i += 4) {
    const cp = parseInt(clean.slice(i, i + 4), 16);
    if (Number.isFinite(cp) && cp > 0) s += String.fromCodePoint(cp);
  }
  return s;
}

async function extractPdfBrowser(bytes: Uint8Array): Promise<{
  text: string;
  pageCount: number;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const rawLatin1 = bytesToLatin1(bytes);
  const isEncrypted = /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(rawLatin1);
  const pageMatches = rawLatin1.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);

  const cmap1 = new Map<number, string>();
  const cmap2 = new Map<number, string>();
  const decodedStreams: string[] = [];
  let imageStreams = 0;
  let streamCount = 0;

  let pos = 0;
  while (pos < rawLatin1.length) {
    const sIdx = rawLatin1.indexOf('stream', pos);
    if (sIdx === -1) break;
    if (sIdx >= 3 && rawLatin1.slice(sIdx - 3, sIdx) === 'end') {
      pos = sIdx + 6;
      continue;
    }
    let dataStart = sIdx + 6;
    if (rawLatin1[dataStart] === '\r' && rawLatin1[dataStart + 1] === '\n') dataStart += 2;
    else if (rawLatin1[dataStart] === '\n' || rawLatin1[dataStart] === '\r') dataStart += 1;
    else {
      pos = sIdx + 6;
      continue;
    }
    const eIdx = rawLatin1.indexOf('endstream', dataStart);
    if (eIdx === -1) break;
    if (++streamCount % 8 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
    let dataEnd = eIdx;
    if (rawLatin1[dataEnd - 2] === '\r' && rawLatin1[dataEnd - 1] === '\n') dataEnd -= 2;
    else if (rawLatin1[dataEnd - 1] === '\n' || rawLatin1[dataEnd - 1] === '\r') dataEnd -= 1;

    const hdr = rawLatin1.slice(Math.max(0, sIdx - 1024), sIdx);
    const isImage = /\/Subtype\s*\/Image\b/.test(hdr);
    if (isImage) imageStreams++;

    if (!isImage && dataEnd > dataStart) {
      const slice = bytes.subarray(dataStart, dataEnd);
      const hasZlib =
        slice.length >= 2 &&
        slice[0] === 0x78 &&
        (slice[1] === 0x9c || slice[1] === 0x01 || slice[1] === 0xda || slice[1] === 0x5e);
      const isFlate = /\/FlateDecode\b/.test(hdr) || hasZlib;

      let streamStr = '';
      if (isFlate) {
        const inflated =
          (await inflateBytesBrowser(slice, 'deflate')) ||
          (await inflateBytesBrowser(slice, 'deflate-raw'));
        if (inflated) streamStr = bytesToLatin1(inflated);
      } else {
        streamStr = bytesToLatin1(slice);
      }

      if (streamStr) {
        if (streamStr.includes('beginbfchar') || streamStr.includes('beginbfrange')) {
          const bfchar = /beginbfchar([\s\S]*?)endbfchar/g;
          let m: RegExpExecArray | null;
          while ((m = bfchar.exec(streamStr)) !== null) {
            const pr = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
            let p: RegExpExecArray | null;
            while ((p = pr.exec(m[1])) !== null) {
              const code = parseInt(p[1], 16);
              const val = decodeUtf16BeHex(p[2]);
              if (val) {
                if (p[1].length >= 4) {
                  if (!cmap2.has(code)) cmap2.set(code, val);
                } else if (!cmap1.has(code)) {
                  cmap1.set(code, val);
                }
              }
            }
          }
          const bfrange = /beginbfrange([\s\S]*?)endbfrange/g;
          while ((m = bfrange.exec(streamStr)) !== null) {
            const dr = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
            let r: RegExpExecArray | null;
            while ((r = dr.exec(m[1])) !== null) {
              const sc = parseInt(r[1], 16);
              const ec = parseInt(r[2], 16);
              let cp = parseInt(r[3], 16);
              const tgt = r[1].length >= 4 ? cmap2 : cmap1;
              if (ec >= sc && ec - sc <= 2048) {
                for (let c = sc; c <= ec; c++) {
                  if (!tgt.has(c) && cp > 0 && cp <= 0x10ffff) tgt.set(c, String.fromCodePoint(cp));
                  cp++;
                }
              }
            }
            const ar = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]+)\]/g;
            let a: RegExpExecArray | null;
            while ((a = ar.exec(m[1])) !== null) {
              const sc = parseInt(a[1], 16);
              const ec = parseInt(a[2], 16);
              const tgt = a[1].length >= 4 ? cmap2 : cmap1;
              const hexList = a[3].match(/<([0-9a-fA-F]+)>/g) || [];
              for (let idx = 0; idx < hexList.length && sc + idx <= ec; idx++) {
                const val = decodeUtf16BeHex(hexList[idx].slice(1, -1));
                if (val && !tgt.has(sc + idx)) tgt.set(sc + idx, val);
              }
            }
          }
        } else if (
          streamStr.includes('BT') ||
          streamStr.includes('Tj') ||
          streamStr.includes('TJ')
        ) {
          decodedStreams.push(streamStr);
        }
      }
    }
    pos = eIdx + 9;
  }

  const decodeHex = (hex: string): string => {
    const clean = hex.replace(/\s+/g, '');
    if (!clean) return '';
    if (clean.length % 4 === 0 && clean.toUpperCase().startsWith('FEFF')) {
      let s = '';
      for (let i = 4; i < clean.length; i += 4) {
        const cp = parseInt(clean.slice(i, i + 4), 16);
        if (cp > 0) s += String.fromCharCode(cp);
      }
      return s;
    }
    const use2 = clean.length % 4 === 0 && cmap2.size > 0;
    const step = use2 ? 4 : 2;
    const active = use2 ? cmap2 : cmap1;
    let out = '';
    for (let i = 0; i < clean.length; i += step) {
      const code = parseInt(clean.slice(i, i + step), 16);
      if (active.has(code)) out += active.get(code)!;
      else if (!use2 && cmap2.has(code)) out += cmap2.get(code)!;
      else if (code >= 32 && code <= 126) out += String.fromCharCode(code);
    }
    return out;
  };

  const rawLineEvents: Array<{ text: string; gapY: number }> = [];
  // Deterministic non-backtracking PDF operator tokenizer (LL(1) branches prevent ReDoS on large thesis PDFs)
  const tokenRegex =
    /(\[(?:\((?:\\.|[^\\()])*\)|<[^>]*>|[^\[\](<])*\]\s*TJ|\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|<[0-9a-fA-F\s]+>\s*(?:Tj|'|")|-?\d+(?:\.\d+)?\s+(-?\d+(?:\.\d+)?)\s+T[dD]|(-?\d+(?:\.\d+)?)\s+Tm\b|\bT\*\b|\bET\b)/g;

  for (let sIdx = 0; sIdx < decodedStreams.length; sIdx++) {
    const content = decodedStreams[sIdx];
    if (sIdx > 0 && sIdx % 8 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
    let cur = '';
    let lastY: number | null = null;
    let pendingGapY = 0;

    const pushCur = (nextGapY: number) => {
      const cleaned = cur.trim();
      if (cleaned) {
        rawLineEvents.push({ text: cleaned, gapY: pendingGapY });
      }
      cur = '';
      pendingGapY = nextGapY;
    };

    tokenRegex.lastIndex = 0;
    let tok: RegExpExecArray | null;
    while ((tok = tokenRegex.exec(content)) !== null) {
      const full = tok[1];
      if (full === 'T*' || full === 'ET') {
        pushCur(0);
        continue;
      }
      if (tok[3] !== undefined && full.endsWith('Tm')) {
        const y = parseFloat(tok[3]);
        const gap = lastY !== null ? Math.abs(y - lastY) : 0;
        if (lastY !== null && gap > 2.0) {
          pushCur(gap);
        } else if (cur && !cur.endsWith(' ')) {
          cur += ' ';
        }
        lastY = y;
        continue;
      }
      if (tok[2] !== undefined && /T[dD]$/.test(full)) {
        const dy = Math.abs(parseFloat(tok[2]));
        if (dy > 2.0) {
          pushCur(dy);
        } else if (cur && !cur.endsWith(' ')) {
          cur += ' ';
        }
        continue;
      }
      if (full.endsWith('TJ')) {
        const ir = /\(((?:\\.|[^\\()])*)\)|<([0-9a-fA-F\s]+)>|(-?\d+(?:\.\d+)?)/g;
        let part: RegExpExecArray | null;
        while ((part = ir.exec(full)) !== null) {
          if (part[1] !== undefined) cur += decodePdfLiteralBrowser(part[1]);
          else if (part[2] !== undefined) cur += decodeHex(part[2]);
          else if (part[3] !== undefined && parseFloat(part[3]) <= -65 && !cur.endsWith(' ')) cur += ' ';
        }
      } else if (full.startsWith('<')) {
        const hm = full.match(/^<([0-9a-fA-F\s]+)>/);
        if (hm) cur += decodeHex(hm[1]);
      } else {
        const lm = full.match(/^\(((?:\\.|[^\\()])*)\)/);
        if (lm) cur += decodePdfLiteralBrowser(lm[1]);
      }
    }
    pushCur(0);
  }

  // Adaptive median vertical line-step: prevents 1.5x/2.0x spaced thesis lines (19-28pt) from splitting mid-sentence
  const normalGaps = rawLineEvents
    .map((e) => e.gapY)
    .filter((g) => g >= 6 && g <= 34)
    .sort((a, b) => a - b);
  const medianLineGap =
    normalGaps.length > 0 ? normalGaps[Math.floor(normalGaps.length / 2)] : 14;
  const paraGapThreshold = Math.max(26, medianLineGap * 1.48);

  const lines: string[] = [];
  for (const ev of rawLineEvents) {
    if (ev.gapY >= paraGapThreshold && ev.gapY <= 180) {
      lines.push('');
    }
    lines.push(ev.text);
  }

  const HEADING_REGEX =
    /^(?:BAB\s+[IVX0-9]+|\d+(?:\.\d+)+\s+[A-Z]|Usulan\/Proposal|Proposal\s+Tugas\s+Akhir|Daftar\s+Pustaka|Daftar\s+Isi|Daftar\s+Tabel|Daftar\s+Gambar|References|Bibliography|Bibliografi|Works\s+Cited|Abstrak|Abstract|Pendahuluan|Introduction|Tinjauan\s+Pustaka|Landasan\s+Teori|Metodologi\s+Penelitian|Metode\s+Penelitian|Hasil\s+dan\s+Pembahasan|Kesimpulan|Lampiran|Appendix|\[\d+\])/i;

  const paragraphs: string[] = [];
  let buf = '';
  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) {
      if (buf) {
        paragraphs.push(buf);
        buf = '';
      }
      continue;
    }
    if (!buf) buf = line;
    else if (HEADING_REGEX.test(line)) {
      paragraphs.push(buf);
      buf = line;
    } else if (HEADING_REGEX.test(buf) && buf.length < 95) {
      paragraphs.push(buf);
      buf = line;
    } else if (buf.endsWith('-')) buf = buf.slice(0, -1) + line;
    else if (/[.!?"]$/.test(buf) && (buf.length < 62 || line.length < 62 || /^\[\d+\]/.test(line))) {
      paragraphs.push(buf);
      buf = line;
    } else buf += ' ' + line;
  }
  if (buf) paragraphs.push(buf);

  const text = paragraphs.join('\n\n').trim();
  if (!text) {
    warnings.push(
      isEncrypted
        ? 'This PDF is encrypted or password-protected. Remove PDF security before uploading.'
        : imageStreams > 0
          ? `This PDF contains ${imageStreams} raster image stream(s) without an embedded text layer.`
          : 'No extractable text layer found in PDF.'
    );
  }
  return { text, pageCount, warnings };
}

/**
 * Parses .TXT, .MD, .HTML, .RTF, .DOCX, .ODT, and .PDF directly inside the browser
 * with 0.000 ms Vercel Serverless CPU usage.
 */
export async function parseDocumentInBrowser(file: File): Promise<BrowserParsedDocument> {
  const fileName = file.name || 'manuscript.txt';
  const lower = fileName.toLowerCase();
  const baseTitle = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPdfMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46;
  const isZipMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;

  let fileType: BrowserParsedDocument['fileType'] = 'txt';
  let text = '';
  let estimatedPages = 1;
  let warnings: string[] = [];

  if (lower.endsWith('.pdf') || isPdfMagic) {
    fileType = 'pdf';
    const res = await extractPdfBrowser(bytes);
    text = res.text;
    estimatedPages = res.pageCount;
    warnings = res.warnings;
  } else if (lower.endsWith('.docx') || (isZipMagic && !lower.endsWith('.odt'))) {
    fileType = 'docx';
    const entries = await extractZipEntriesBrowser(bytes);
    const docXml = entries.get('word/document.xml');
    if (docXml) {
      const xml = new TextDecoder('utf-8').decode(docXml);
      text = decodeXmlEntities(
        xml
          .replace(/<w:tab[^>]*\/>/g, ' ')
          .replace(/<w:br[^>]*\/>/g, '\n')
          .replace(/<\/w:p>/g, '\n\n')
          .replace(/<[^>]+>/g, '')
      )
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  } else if (lower.endsWith('.odt')) {
    fileType = 'odt';
    const entries = await extractZipEntriesBrowser(bytes);
    const contentXml = entries.get('content.xml');
    if (contentXml) {
      const xml = new TextDecoder('utf-8').decode(contentXml);
      text = decodeXmlEntities(
        xml.replace(/<\/text:(?:p|h)>/g, '\n\n').replace(/<[^>]+>/g, '')
      )
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  } else if (lower.endsWith('.rtf')) {
    fileType = 'rtf';
    const raw = new TextDecoder('utf-8').decode(bytes);
    text = raw
      .replace(/\\par\b|\\line\b/g, '\n\n')
      .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict)[\s\S]*?\}/g, '')
      .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
      .replace(/[{}]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    fileType = 'html';
    const raw = new TextDecoder('utf-8').decode(bytes);
    text = decodeXmlEntities(
      raw
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(?:p|div|h[1-6]|li|tr)>/gi, '\n\n')
        .replace(/<[^>]+>/g, ' ')
    )
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else {
    fileType = lower.endsWith('.md') ? 'md' : lower.endsWith('.tex') ? 'tex' : 'txt';
    text = new TextDecoder('utf-8').decode(bytes).replace(/\r\n/g, '\n').trim();
  }

  const wordCount = (text.match(/[\p{L}\p{N}]+/gu) || []).length;
  if (fileType !== 'pdf') {
    estimatedPages = Math.max(1, Math.ceil(wordCount / 300));
  }

  return {
    fileName,
    fileType,
    byteSize: file.size,
    extractedTitle: baseTitle || 'Uploaded Manuscript',
    text,
    wordCount,
    estimatedPages,
    warnings,
    parsedLocally: true,
  };
}

export interface ApiProvenanceEntry {
  apiName: string;
  recordsFetched: number;
  uniqueVenues: number;
  federatedUniverse: string;
  elapsedMs: number;
}

export const FEDERATED_API_DIRECTORY: Array<{
  apiName: string;
  federatedUniverse: string;
  endpointHost: string;
}> = [
  { apiName: 'OpenAlex', federatedUniverse: '268,629 Journals & Venues (260M+ Works)', endpointHost: 'api.openalex.org' },
  { apiName: 'Crossref', federatedUniverse: '21,000+ Publishers & DOIs (165M+ Works)', endpointHost: 'api.crossref.org' },
  { apiName: 'DOAJ', federatedUniverse: '20,000+ Peer-Reviewed Open Access Journals', endpointHost: 'doaj.org' },
  { apiName: 'OpenAIRE Graph', federatedUniverse: '13,000+ Institutional Repositories & Portals', endpointHost: 'api.openaire.eu' },
  { apiName: 'DataCite', federatedUniverse: '3,000+ Research & Thesis Repositories', endpointHost: 'api.datacite.org' },
  { apiName: 'PubMed', federatedUniverse: '5,200+ Indexed Biomedical Journals', endpointHost: 'eutils.ncbi.nlm.nih.gov' },
  { apiName: 'Europe PMC', federatedUniverse: '4,000+ Life-Science Journals (43M+ Works)', endpointHost: 'www.ebi.ac.uk' },
  { apiName: 'PubMed Central', federatedUniverse: '3,000+ Full-Text OA Journals (10M+ Articles)', endpointHost: 'eutils.ncbi.nlm.nih.gov' },
  { apiName: 'ERIC', federatedUniverse: '1,200+ Education Journals & Dissertations', endpointHost: 'api.ies.ed.gov' },
  { apiName: 'HAL Archive', federatedUniverse: '140+ Academic Repositories & Portals', endpointHost: 'api.archives-ouvertes.fr' },
  { apiName: 'PLOS', federatedUniverse: 'Open-Access Peer-Reviewed Corpus', endpointHost: 'api.plos.org' },
  { apiName: 'Internet Archive', federatedUniverse: '40M+ Digitized Books, Theses & Monographs', endpointHost: 'archive.org' },
  { apiName: 'Wikipedia EN', federatedUniverse: 'English Encyclopedic Reference Corpus', endpointHost: 'en.wikipedia.org' },
  { apiName: 'Wikipedia ID', federatedUniverse: 'Indonesian Encyclopedic Reference Corpus', endpointHost: 'id.wikipedia.org' },
  { apiName: 'Wikibooks EN', federatedUniverse: 'English Open Academic Textbooks', endpointHost: 'en.wikibooks.org' },
  { apiName: 'Wikibooks ID', federatedUniverse: 'Indonesian Open Academic Textbooks', endpointHost: 'id.wikibooks.org' },
  { apiName: 'Wikisource EN', federatedUniverse: 'English Primary Sources & Public Documents', endpointHost: 'en.wikisource.org' },
  { apiName: 'Wikisource ID', federatedUniverse: 'Indonesian Primary Sources & Statutes', endpointHost: 'id.wikisource.org' },
  { apiName: 'Wikiversity EN', federatedUniverse: 'Open Research & Learning Materials', endpointHost: 'en.wikiversity.org' },
];

const UNIVERSE_BY_API = new Map(
  FEDERATED_API_DIRECTORY.map((entry) => [entry.apiName, entry.federatedUniverse])
);

function cleanSnippet(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-zA-Z0-9#]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function runWithConcurrency(
  taskFns: Array<() => Promise<void>>,
  concurrency = 20,
  deadline?: number
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, taskFns.length) }, async () => {
    while (cursor < taskFns.length) {
      if (deadline !== undefined && performance.now() >= deadline) break;
      const idx = cursor++;
      await taskFns[idx]();
    }
  });
  await Promise.all(workers);
}

export interface BrowserLiveScanResult {
  sources: CorpusSource[];
  apisSucceeded: string[];
  doisResolved: number;
  apiProvenance: ApiProvenanceEntry[];
  uniqueVenuesCount: number;
  uniqueVenuesSample: string[];
}

/**
 * Queries 19 CORS-enabled global & Indonesian scholarly APIs directly from the user's browser
 * in two progressive waves (<9s total cap): Wave 1 streams high-signal results in ~2.5s via
 * onPartial while Wave 2 completes deep multi-regional retrieval (0.000 ms Vercel Active CPU).
 */
export async function fetchLiveSourcesDirectlyFromBrowser(
  text: string,
  onPartial?: (partial: BrowserLiveScanResult) => void
): Promise<BrowserLiveScanResult> {
  const startTime = performance.now();
  const deadline = startTime + 9000;
  const remainingTimeout = (capMs: number) =>
    Math.max(900, Math.min(capMs, Math.floor(deadline - performance.now())));

  const dois = extractBrowserCitedDois(text);
  const bibQueries = extractBrowserBibliographyQueries(text);
  const bodyQueries = extractBrowserDistributedBodyQueries(text);
  const conceptQueries = extractBrowserConceptQueries(text);

  // Interleave body chapter queries and bibliography queries so neither starves the other
  const interleavedQueries: string[] = [];
  const seenQ = new Set<string>();
  const maxPairs = Math.max(bodyQueries.length, bibQueries.length);
  for (let k = 0; k < maxPairs; k++) {
    for (const q of [bodyQueries[k], bibQueries[k]]) {
      if (q && !seenQ.has(q)) {
        seenQ.add(q);
        interleavedQueries.push(q);
      }
    }
  }
  const bodyOrInterleaved = bodyQueries.length > 0 ? bodyQueries : interleavedQueries;

  const sourceMap = new Map<string, CorpusSource>();
  const provenanceCounters = new Map<
    string,
    { recordsFetched: number; venues: Set<string>; elapsedMs: number }
  >();
  const allVenues = new Set<string>();
  const apisSucceeded = new Set<string>();
  let doisResolved = 0;

  const recordHit = (apiName: string, src: CorpusSource) => {
    const isNew = !sourceMap.has(src.id);
    if (isNew) {
      sourceMap.set(src.id, src);
    }
    apisSucceeded.add(apiName);
    const pub = (src.publication || '').trim();
    if (pub) allVenues.add(pub);
    let entry = provenanceCounters.get(apiName);
    if (!entry) {
      entry = { recordsFetched: 0, venues: new Set<string>(), elapsedMs: 0 };
      provenanceCounters.set(apiName, entry);
    }
    if (isNew) entry.recordsFetched++;
    if (pub) entry.venues.add(pub);
    entry.elapsedMs = Math.max(entry.elapsedMs, Math.round(performance.now() - startTime));
  };

  const buildResult = (): BrowserLiveScanResult => {
    const apiProvenance: ApiProvenanceEntry[] = Array.from(provenanceCounters.entries())
      .map(([apiName, st]) => ({
        apiName,
        recordsFetched: st.recordsFetched,
        uniqueVenues: st.venues.size,
        federatedUniverse: UNIVERSE_BY_API.get(apiName) || 'Open Scholarly Repository',
        elapsedMs: st.elapsedMs,
      }))
      .sort((a, b) => b.recordsFetched - a.recordsFetched);

    return {
      sources: Array.from(sourceMap.values()),
      apisSucceeded: Array.from(apisSucceeded),
      doisResolved,
      apiProvenance,
      uniqueVenuesCount: allVenues.size,
      uniqueVenuesSample: Array.from(allVenues).slice(0, 20),
    };
  };

  const makeDoiTask = (doi: string, timeoutCap: number) => async () => {
    if (performance.now() >= deadline) return;
    const tMs = remainingTimeout(timeoutCap);
    try {
      const [crRes, oaRes] = await Promise.all([
        fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
          signal: AbortSignal.timeout(tMs),
        }).catch(() => null),
        fetch(
          `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(
            doi
          )}?select=id,doi,title,publication_year,authorships,primary_location,abstract_inverted_index`,
          { signal: AbortSignal.timeout(tMs) }
        ).catch(() => null),
      ]);

      let title = '';
      let abstractText = '';
      let authors = 'DOI Author';
      let publication = 'Crossref / OpenAlex DOI';
      let year = 2024;
      let targetUrl = `https://doi.org/${doi}`;

      if (crRes && crRes.ok) {
        const j = await crRes.json();
        const it = j?.message;
        if (it) {
          title = cleanSnippet(Array.isArray(it.title) ? it.title[0] : it.title || '');
          abstractText = cleanSnippet(it.abstract || '');
          authors =
            (it.author || [])
              .slice(0, 3)
              .map((a: { given?: string; family?: string }) =>
                [a.given, a.family].filter(Boolean).join(' ')
              )
              .join(', ') || authors;
          publication = cleanSnippet(it['container-title']?.[0] || publication);
          year = it.published?.['date-parts']?.[0]?.[0] || year;
          if (typeof it.URL === 'string') targetUrl = it.URL;
        }
      }

      if (oaRes && oaRes.ok) {
        const oj = await oaRes.json();
        if (!title && oj?.title) title = cleanSnippet(oj.title);
        if (!abstractText && oj?.abstract_inverted_index) {
          const words: string[] = [];
          for (const [w, positions] of Object.entries(
            oj.abstract_inverted_index as Record<string, number[]>
          )) {
            for (const pos of positions) words[pos] = w;
          }
          abstractText = cleanSnippet(words.filter(Boolean).join(' '));
        }
        if (!publication && oj?.primary_location?.source?.display_name) {
          publication = cleanSnippet(oj.primary_location.source.display_name);
        }
      }

      const combined = [title, abstractText].filter(Boolean).join('. ').trim();
      if (combined.length < 25) return;
      doisResolved++;
      recordHit('Crossref', {
        id: `live-doi-${doi.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
        title: title || `DOI ${doi}`,
        authors,
        publication,
        year,
        url: targetUrl,
        doi,
        category: 'publications',
        repository: 'Crossref / OpenAlex DOI Live',
        text: combined.slice(0, 3500),
      });
    } catch {}
  };

  const makeCrossrefTask = (q: string, timeoutCap: number) => async () => {
    if (performance.now() >= deadline) return;
    try {
      const r = await fetch(
        `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(
          q
        )}&rows=6&select=DOI,title,author,container-title,published,abstract,URL`,
        { signal: AbortSignal.timeout(remainingTimeout(timeoutCap)) }
      );
      if (!r.ok) return;
      const j = await r.json();
      const items = j?.message?.items || [];
      for (const it of items) {
        const title = cleanSnippet(it.title?.[0] || '');
        const abs = cleanSnippet(it.abstract || '');
        const pub = cleanSnippet(it['container-title']?.[0] || 'Crossref Journal');
        const combined = [title, pub, abs].filter(Boolean).join('. ').trim();
        if (combined.length < 30) continue;
        recordHit('Crossref', {
          id: `live-cr-${String(it.DOI || title).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 44)}`,
          title: title || 'Crossref Publication',
          authors:
            (it.author || [])
              .slice(0, 3)
              .map((a: { given?: string; family?: string }) =>
                [a.given, a.family].filter(Boolean).join(' ')
              )
              .join(', ') || 'Crossref Authors',
          publication: pub,
          year: it.published?.['date-parts']?.[0]?.[0] || 2024,
          url: it.URL || `https://doi.org/${it.DOI}`,
          doi: it.DOI,
          category: 'publications',
          repository: 'Crossref Live',
          text: combined.slice(0, 3500),
        });
      }
    } catch {}
  };

  const makeDoajTask = (q: string, timeoutCap: number) => async () => {
    if (performance.now() >= deadline) return;
    try {
      const r = await fetch(
        `https://doaj.org/api/search/articles/${encodeURIComponent(q.slice(0, 90))}?pageSize=8`,
        { signal: AbortSignal.timeout(remainingTimeout(timeoutCap)) }
      );
      if (!r.ok) return;
      const j = await r.json();
      const items = j?.results || [];
      for (const it of items) {
        const b = it.bibjson || {};
        const title = cleanSnippet(b.title || 'DOAJ Article');
        const abs = cleanSnippet(b.abstract || '');
        const combined = [title, abs].filter(Boolean).join('. ').trim();
        if (combined.length < 40) continue;
        recordHit('DOAJ', {
          id: `live-doaj-${String(it.id).slice(0, 32)}`,
          title,
          authors:
            (b.author || [])
              .slice(0, 3)
              .map((a: { name?: string }) => a.name)
              .filter(Boolean)
              .join(', ') || 'DOAJ Authors',
          publication: cleanSnippet(b.journal?.title || 'DOAJ Journal'),
          year: Number(b.year) || 2024,
          url: b.link?.[0]?.url || 'https://doaj.org',
          category: 'publications',
          repository: 'DOAJ Live',
          text: combined.slice(0, 3500),
        });
      }
    } catch {}
  };

  const makeEuropePmcTask = (q: string, timeoutCap: number) => async () => {
    if (performance.now() >= deadline) return;
    try {
      const r = await fetch(
        `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
          q.slice(0, 95)
        )}&resultType=core&pageSize=6&format=json`,
        { signal: AbortSignal.timeout(remainingTimeout(timeoutCap)) }
      );
      if (!r.ok) return;
      const j = await r.json();
      const items = j?.resultList?.result || [];
      for (const it of items) {
        const title = cleanSnippet(it.title || 'Europe PMC Record');
        const abs = cleanSnippet(it.abstractText || '');
        const combined = [title, abs].filter(Boolean).join('. ').trim();
        if (combined.length < 40) continue;
        const pub = cleanSnippet(it.journalInfo?.journal?.title || it.journalTitle || 'Europe PMC');
        recordHit('Europe PMC', {
          id: `live-epmc-${String(it.id || it.pmid || title).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 36)}`,
          title,
          authors: cleanSnippet(it.authorString || 'Europe PMC Authors'),
          publication: pub,
          year: Number(it.pubYear) || 2024,
          url: it.doi
            ? `https://doi.org/${it.doi}`
            : `https://europepmc.org/article/MED/${encodeURIComponent(String(it.id || ''))}`,
          doi: typeof it.doi === 'string' ? it.doi : undefined,
          category: 'publications',
          repository: 'Europe PMC Live (43M+)',
          text: combined.slice(0, 3500),
        });
      }
    } catch {}
  };

  const makeOpenAireTask = (q: string, timeoutCap: number) => async () => {
    if (performance.now() >= deadline) return;
    try {
      const r = await fetch(
        `https://api.openaire.eu/graph/v2/researchProducts?search=${encodeURIComponent(
          q.slice(0, 95)
        )}&pageSize=6`,
        { signal: AbortSignal.timeout(remainingTimeout(timeoutCap)) }
      );
      if (!r.ok) return;
      const j = await r.json();
      const items = j?.results || [];
      for (const it of items) {
        const title = cleanSnippet(it.mainTitle || 'OpenAIRE Research Product');
        const desc = cleanSnippet(
          Array.isArray(it.descriptions) ? it.descriptions.join(' ') : ''
        );
        const combined = [title, desc].filter(Boolean).join('. ').trim();
        if (combined.length < 40) continue;
        const doiPid = Array.isArray(it.pids)
          ? it.pids.find((p: { scheme?: string; value?: string }) => p.scheme === 'doi')?.value
          : undefined;
        const firstInst = Array.isArray(it.instances) ? it.instances[0] : undefined;
        const isNonPub =
          it.type !== 'publication' || firstInst?.refereed === 'nonPeerReviewed';
        recordHit('OpenAIRE Graph', {
          id: `live-oaire-${String(it.id || title).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40)}`,
          title,
          authors:
            (it.authors || [])
              .slice(0, 3)
              .map((a: { fullName?: string }) => a.fullName)
              .filter(Boolean)
              .join(', ') || 'OpenAIRE Authors',
          publication: cleanSnippet(firstInst?.hostedBy?.value || 'OpenAIRE Research Graph'),
          year: Number(String(it.publicationDate || '2024').slice(0, 4)) || 2024,
          url: firstInst?.urls?.[0] || (doiPid ? `https://doi.org/${doiPid}` : 'https://explore.openaire.eu'),
          doi: doiPid,
          category: isNonPub ? 'student_papers' : 'publications',
          repository: 'OpenAIRE Graph v2 Live',
          text: combined.slice(0, 3500),
        });
      }
    } catch {}
  };

  const makeWikiTask = (
    lang: 'id' | 'en',
    project: 'wikipedia' | 'wikibooks' | 'wikisource' | 'wikiversity',
    q: string,
    timeoutCap: number
  ) => async () => {
    if (performance.now() >= deadline) return;
    const shortQ = q.split(/\s+/).slice(0, project === 'wikipedia' ? 4 : 3).join(' ');
    const exchars = project === 'wikipedia' ? 9000 : 6500;
    const labelMap: Record<typeof project, string> = {
      wikipedia: `Wikipedia ${lang.toUpperCase()}`,
      wikibooks: `Wikibooks ${lang.toUpperCase()}`,
      wikisource: `Wikisource ${lang.toUpperCase()}`,
      wikiversity: `Wikiversity ${lang.toUpperCase()}`,
    };
    const label = labelMap[project];
    try {
      const base = `https://${lang}.${project}.org/w/api.php`;
      const sr = await fetch(
        `${base}?action=query&list=search&srsearch=${encodeURIComponent(
          shortQ
        )}&srlimit=${project === 'wikipedia' ? 3 : 2}&format=json&origin=*`,
        { signal: AbortSignal.timeout(remainingTimeout(timeoutCap)) }
      );
      if (!sr.ok || performance.now() >= deadline) return;
      const sj = await sr.json();
      const titles = (sj?.query?.search || []).map((x: { title: string }) => x.title);
      if (!titles.length) return;
      const er = await fetch(
        `${base}?action=query&prop=extracts&exchars=${exchars}&explaintext=1&titles=${encodeURIComponent(
          titles.join('|')
        )}&format=json&origin=*`,
        { signal: AbortSignal.timeout(remainingTimeout(timeoutCap)) }
      );
      if (!er.ok) return;
      const ej = await er.json();
      const pages = Object.values(ej?.query?.pages || {}) as Array<{
        pageid?: number;
        title?: string;
        extract?: string;
      }>;
      for (const p of pages) {
        const ext = cleanSnippet(p.extract || '');
        if (ext.length < 40 || !p.title) continue;
        recordHit(label, {
          id: `live-${project}-${lang}-${p.pageid}`,
          title: cleanSnippet(p.title),
          authors: `${label} Contributors`,
          publication: `${label} Open Corpus`,
          year: 2025,
          url: `https://${lang}.${project}.org/wiki/${encodeURIComponent(
            p.title.replace(/ /g, '_')
          )}`,
          category: 'internet',
          repository: `${label} Live`,
          text: ext.slice(0, exchars),
        });
      }
    } catch {}
  };

  // WAVE 1 (Fast Core Burst ~2-3s): Top 4 body + 4 concepts + 4 DOIs across Crossref, DOAJ, Europe PMC & Wikipedia ID/EN
  const wave1Tasks: Array<() => Promise<void>> = [];
  for (const doi of dois.slice(0, 4)) {
    wave1Tasks.push(makeDoiTask(doi, 3200));
  }
  for (const q of bodyOrInterleaved.slice(0, 4)) {
    wave1Tasks.push(makeCrossrefTask(q, 3200), makeDoajTask(q, 3200), makeEuropePmcTask(q, 3200));
  }
  const w1WikiQueries = Array.from(
    new Set([...conceptQueries.slice(0, 3), ...bodyOrInterleaved.slice(0, 2)])
  ).slice(0, 4);
  for (const wq of w1WikiQueries) {
    wave1Tasks.push(makeWikiTask('id', 'wikipedia', wq, 3200), makeWikiTask('en', 'wikipedia', wq, 3200));
  }

  await runWithConcurrency(wave1Tasks, 20, deadline);

  if (onPartial && sourceMap.size > 0) {
    onPartial(buildResult());
  }

  if (performance.now() >= deadline - 600) {
    return buildResult();
  }

  // WAVE 2 (Deep Multi-Region Sweep across 19 Federated APIs, strictly bounded <= 9s total)
  const wave2Tasks: Array<() => Promise<void>> = [];
  for (const doi of dois.slice(4, 18)) {
    wave2Tasks.push(makeDoiTask(doi, 3800));
  }
  for (const q of interleavedQueries.slice(4, 12)) {
    wave2Tasks.push(makeCrossrefTask(q, 3800));
  }
  for (const q of interleavedQueries.slice(4, 10)) {
    wave2Tasks.push(makeDoajTask(q, 3800));
  }
  for (const q of interleavedQueries.slice(4, 8)) {
    wave2Tasks.push(makeEuropePmcTask(q, 3800));
  }
  for (const q of interleavedQueries.slice(0, 6)) {
    wave2Tasks.push(makeOpenAireTask(q, 3800));
  }

  // DataCite, ERIC (1,200+ Journals) & Internet Archive Scholar (40M+ Items)
  for (const q of interleavedQueries.slice(0, 6)) {
    wave2Tasks.push(
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const r = await fetch(
            `https://api.datacite.org/dois?query=${encodeURIComponent(q.slice(0, 90))}&page[size]=6`,
            { signal: AbortSignal.timeout(remainingTimeout(3600)) }
          );
          if (!r.ok) return;
          const j = await r.json();
          const items = j?.data || [];
          for (const d of items) {
            const attr = d.attributes || {};
            const title = cleanSnippet(attr.titles?.[0]?.title || 'DataCite Work');
            const desc = cleanSnippet(attr.descriptions?.[0]?.description || '');
            const combined = [title, desc].filter(Boolean).join('. ').trim();
            if (combined.length < 40) continue;
            recordHit('DataCite', {
              id: `live-dc-${String(d.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 42)}`,
              title,
              authors:
                (attr.creators || [])
                  .slice(0, 3)
                  .map((c: { name?: string }) => c.name)
                  .filter(Boolean)
                  .join(', ') || 'DataCite Authors',
              publication: cleanSnippet(attr.publisher || 'DataCite Repository'),
              year: Number(attr.publicationYear) || 2024,
              url: attr.url || `https://doi.org/${d.id}`,
              doi: d.id,
              category: 'student_papers',
              repository: 'DataCite Live',
              text: combined.slice(0, 3500),
            });
          }
        } catch {}
      },
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const r = await fetch(
            `https://api.ies.ed.gov/eric/?search=${encodeURIComponent(q.slice(0, 90))}&rows=6&format=json`,
            { signal: AbortSignal.timeout(remainingTimeout(3600)) }
          );
          if (!r.ok) return;
          const j = await r.json();
          const docs = j?.response?.docs || [];
          for (const d of docs) {
            const title = cleanSnippet(d.title || 'ERIC Record');
            const desc = cleanSnippet(d.description || '');
            const combined = [title, desc].filter(Boolean).join('. ').trim();
            if (combined.length < 40) continue;
            recordHit('ERIC', {
              id: `live-eric-${String(d.id || title).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 36)}`,
              title,
              authors: Array.isArray(d.author) ? d.author.slice(0, 3).join(', ') : cleanSnippet(d.author || 'ERIC Authors'),
              publication: cleanSnippet(d.source || 'ERIC Education Database'),
              year: Number(d.publicationdateyear) || 2024,
              url: d.url || `https://eric.ed.gov/?id=${encodeURIComponent(String(d.id || ''))}`,
              category: 'publications',
              repository: 'ERIC Live (1,200+ Journals)',
              text: combined.slice(0, 3500),
            });
          }
        } catch {}
      },
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const r = await fetch(
            `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
              q.slice(0, 85)
            )}&fl[]=identifier,title,description,year,creator&rows=5&output=json`,
            { signal: AbortSignal.timeout(remainingTimeout(3600)) }
          );
          if (!r.ok) return;
          const j = await r.json();
          const docs = j?.response?.docs || [];
          for (const d of docs) {
            const title = cleanSnippet(Array.isArray(d.title) ? d.title[0] : d.title || '');
            const desc = cleanSnippet(Array.isArray(d.description) ? d.description[0] : d.description || '');
            const combined = [title, desc].filter(Boolean).join('. ').trim();
            if (combined.length < 40 || !d.identifier) continue;
            recordHit('Internet Archive', {
              id: `live-ia-${String(d.identifier).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40)}`,
              title: title || 'Internet Archive Item',
              authors: Array.isArray(d.creator) ? d.creator.slice(0, 2).join(', ') : cleanSnippet(d.creator || 'Internet Archive'),
              publication: 'Internet Archive Scholarly Collection',
              year: Number(d.year) || 2023,
              url: `https://archive.org/details/${encodeURIComponent(String(d.identifier))}`,
              category: 'internet',
              repository: 'Internet Archive Live (40M+)',
              text: combined.slice(0, 3500),
            });
          }
        } catch {}
      }
    );
  }

  for (const q of interleavedQueries.slice(0, 4)) {
    wave2Tasks.push(
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const r = await fetch(
            `https://api.openalex.org/works?search=${encodeURIComponent(
              q.slice(0, 95)
            )}&per-page=6&select=id,doi,title,publication_year,authorships,primary_location,abstract_inverted_index`,
            { signal: AbortSignal.timeout(remainingTimeout(3600)) }
          );
          if (!r.ok) return;
          const j = await r.json();
          const items = j?.results || [];
          let added = 0;
          for (const it of items) {
            const inv = it.abstract_inverted_index as Record<string, number[]> | undefined;
            let abs = '';
            if (inv) {
              const words: string[] = [];
              for (const [word, positions] of Object.entries(inv)) {
                for (const pos of positions) words[pos] = word;
              }
              abs = cleanSnippet(words.filter(Boolean).join(' '));
            }
            const title = cleanSnippet(it.title || 'OpenAlex Work');
            const combined = [title, abs].filter(Boolean).join('. ').trim();
            if (combined.length < 35) continue;
            added++;
            recordHit('OpenAlex', {
              id: `live-oa-${String(it.id || added).split('/').pop()}`,
              title,
              authors:
                (it.authorships || [])
                  .slice(0, 3)
                  .map((a: { author?: { display_name?: string } }) => a.author?.display_name)
                  .filter(Boolean)
                  .join(', ') || 'OpenAlex Authors',
              publication: cleanSnippet(
                it.primary_location?.source?.display_name || 'OpenAlex Scholarly Index'
              ),
              year: Number(it.publication_year) || 2024,
              url: it.doi || it.id || 'https://openalex.org',
              doi: it.doi ? String(it.doi).replace(/^https?:\/\/doi\.org\//i, '') : undefined,
              category: 'publications',
              repository: 'OpenAlex Global Graph (260M+)',
              text: combined.slice(0, 3500),
            });
          }
        } catch {}
      },
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const r = await fetch(
            `https://api.archives-ouvertes.fr/search/?q=${encodeURIComponent(
              q.slice(0, 90)
            )}&fl=docid,title_s,authFullName_s,journalTitle_s,producedDateY_i,abstract_s,uri_s&wt=json&rows=5`,
            { signal: AbortSignal.timeout(remainingTimeout(3600)) }
          );
          if (!r.ok) return;
          const j = await r.json();
          const docs = j?.response?.docs || [];
          for (const d of docs) {
            const title = cleanSnippet(Array.isArray(d.title_s) ? d.title_s[0] : d.title_s || '');
            const abs = cleanSnippet(Array.isArray(d.abstract_s) ? d.abstract_s[0] : d.abstract_s);
            const combined = [title, abs].filter(Boolean).join('. ').trim();
            if (combined.length < 40) continue;
            recordHit('HAL Archive', {
              id: `live-hal-${String(d.docid)}`,
              title: title || 'HAL Paper',
              authors: (d.authFullName_s || []).slice(0, 3).join(', ') || 'HAL Authors',
              publication: cleanSnippet(d.journalTitle_s || 'HAL Open Archive'),
              year: Number(d.producedDateY_i) || 2024,
              url: d.uri_s || 'https://hal.science',
              category: d.journalTitle_s ? 'publications' : 'student_papers',
              repository: 'HAL Archive Live',
              text: combined.slice(0, 3500),
            });
          }
        } catch {}
      },
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const r = await fetch(
            `https://api.plos.org/search?q=${encodeURIComponent(
              q.slice(0, 90)
            )}&fl=id,title_display,author_display,journal,publication_date,abstract&wt=json&rows=5`,
            { signal: AbortSignal.timeout(remainingTimeout(3600)) }
          );
          if (!r.ok) return;
          const j = await r.json();
          const docs = j?.response?.docs || [];
          for (const d of docs) {
            const abs = cleanSnippet(Array.isArray(d.abstract) ? d.abstract.join(' ') : d.abstract);
            if (abs.length < 40) continue;
            recordHit('PLOS', {
              id: `live-plos-${String(d.id).replace(/[^a-zA-Z0-9_-]/g, '-')}`,
              title: cleanSnippet(d.title_display || 'PLOS Article'),
              authors: (d.author_display || []).slice(0, 3).join(', ') || 'PLOS Authors',
              publication: cleanSnippet(d.journal || 'PLOS ONE'),
              year: Number(String(d.publication_date || '2024').slice(0, 4)) || 2024,
              url: `https://doi.org/${d.id}`,
              doi: d.id,
              category: 'publications',
              repository: 'PLOS Open Access Live',
              text: abs.slice(0, 3500),
            });
          }
        } catch {}
      }
    );
  }

  for (const q of bodyOrInterleaved.slice(0, 3)) {
    wave2Tasks.push(
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const sr = await fetch(
            `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=4&term=${encodeURIComponent(
              q.slice(0, 80)
            )}`,
            { signal: AbortSignal.timeout(remainingTimeout(3400)) }
          );
          if (!sr.ok || performance.now() >= deadline) return;
          const sj = await sr.json();
          const ids: string[] = sj?.esearchresult?.idlist || [];
          if (!ids.length) return;
          const sm = await fetch(
            `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`,
            { signal: AbortSignal.timeout(remainingTimeout(3400)) }
          );
          if (!sm.ok) return;
          const smj = await sm.json();
          for (const pmid of ids) {
            const rec = smj?.result?.[pmid];
            if (!rec?.title) continue;
            recordHit('PubMed', {
              id: `live-pm-${pmid}`,
              title: cleanSnippet(rec.title),
              authors:
                (rec.authors || [])
                  .slice(0, 3)
                  .map((a: { name?: string }) => a.name)
                  .filter(Boolean)
                  .join(', ') || 'PubMed Authors',
              publication: cleanSnippet(rec.fulljournalname || rec.source || 'PubMed MEDLINE'),
              year: Number(String(rec.pubdate || '2024').slice(0, 4)) || 2024,
              url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
              category: 'publications',
              repository: 'PubMed / MEDLINE Live',
              text: cleanSnippet(`${rec.title} ${rec.fulljournalname || ''}`),
            });
          }
        } catch {}
      },
      async () => {
        if (performance.now() >= deadline) return;
        try {
          const sr = await fetch(
            `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pmc&retmode=json&retmax=4&term=${encodeURIComponent(
              q.slice(0, 80)
            )}`,
            { signal: AbortSignal.timeout(remainingTimeout(3400)) }
          );
          if (!sr.ok || performance.now() >= deadline) return;
          const sj = await sr.json();
          const ids: string[] = sj?.esearchresult?.idlist || [];
          if (!ids.length) return;
          const sm = await fetch(
            `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pmc&retmode=json&id=${ids.join(',')}`,
            { signal: AbortSignal.timeout(remainingTimeout(3400)) }
          );
          if (!sm.ok) return;
          const smj = await sm.json();
          for (const pmcid of ids) {
            const rec = smj?.result?.[pmcid];
            if (!rec?.title) continue;
            recordHit('PubMed Central', {
              id: `live-pmc-${pmcid}`,
              title: cleanSnippet(rec.title),
              authors:
                (rec.authors || [])
                  .slice(0, 3)
                  .map((a: { name?: string }) => a.name)
                  .filter(Boolean)
                  .join(', ') || 'PMC Authors',
              publication: cleanSnippet(rec.fulljournalname || rec.source || 'PubMed Central'),
              year: Number(String(rec.pubdate || '2024').slice(0, 4)) || 2024,
              url: `https://pmc.ncbi.nlm.nih.gov/articles/PMC${pmcid}/`,
              category: 'publications',
              repository: 'PubMed Central Live (10M+)',
              text: cleanSnippet(`${rec.title} ${rec.fulljournalname || ''}`),
            });
          }
        } catch {}
      }
    );
  }

  // Remaining Wikipedia ID/EN, Wikibooks ID/EN, Wikisource ID/EN & Wikiversity EN queries
  const w2Wiki = Array.from(
    new Set([...conceptQueries.slice(3), ...bodyOrInterleaved.slice(2, 6)])
  )
    .filter((q) => !w1WikiQueries.includes(q))
    .slice(0, 4);
  for (const wq of w2Wiki) {
    wave2Tasks.push(makeWikiTask('id', 'wikipedia', wq, 3500), makeWikiTask('en', 'wikipedia', wq, 3500));
  }
  for (const cq of (conceptQueries.length > 0 ? conceptQueries : bodyOrInterleaved).slice(0, 3)) {
    wave2Tasks.push(
      makeWikiTask('id', 'wikibooks', cq, 3400),
      makeWikiTask('en', 'wikibooks', cq, 3400),
      makeWikiTask('id', 'wikisource', cq, 3400),
      makeWikiTask('en', 'wikisource', cq, 3400),
      makeWikiTask('en', 'wikiversity', cq, 3400)
    );
  }

  await runWithConcurrency(wave2Tasks, 20, deadline);

  return buildResult();
}

function crc32Browser(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXmlBrowser(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function concatUint8Arrays(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/**
 * Generates a valid Microsoft Word OpenXML (.docx) Blob cleanly inside the browser
 * using Store-mode ZIP packaging with 0.000 ms Vercel Active CPU usage.
 */
export function createDocxBlobInBrowser(title: string, author: string, text: string): Blob {
  const enc = new TextEncoder();
  const paragraphs = text
    .split(/\n{2,}|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const bodyParagraphsXml = [
    `<w:p><w:r><w:t>${escapeXmlBrowser(title)}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:t>Author: ${escapeXmlBrowser(author)}</w:t></w:r></w:p>`,
    ...paragraphs.map((p) => `<w:p><w:r><w:t>${escapeXmlBrowser(p)}</w:t></w:r></w:p>`),
  ].join('\n');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
${bodyParagraphsXml}
  </w:body>
</w:document>`;

  const entries: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
    { name: '_rels/.rels', data: enc.encode(relsXml) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
  ];

  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of entries) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32Browser(f.data);

    const localBuf = new ArrayBuffer(30);
    const lv = new DataView(localBuf);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // Store mode (0)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    const localEntry = concatUint8Arrays([new Uint8Array(localBuf), nameBytes, f.data]);
    localParts.push(localEntry);

    const cdBuf = new ArrayBuffer(46);
    const cv = new DataView(cdBuf);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true); // Store mode (0)
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    cdParts.push(concatUint8Arrays([new Uint8Array(cdBuf), nameBytes]));
    offset += localEntry.length;
  }

  const cdMerged = concatUint8Arrays(cdParts);
  const eocdBuf = new ArrayBuffer(22);
  const ev = new DataView(eocdBuf);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdMerged.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const fullBytes = concatUint8Arrays([...localParts, cdMerged, new Uint8Array(eocdBuf)]);
  const safeCopy = new Uint8Array(fullBytes.byteLength);
  safeCopy.set(fullBytes);
  return new Blob([safeCopy], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

