import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { getHeadToHead20Samples } from '../src/lib/head-to-head-benchmark';
import { tokenizeManuscript } from '../src/lib/similarity-engine';

const GITHUB_RAW_SHARDS_BASE =
  'https://raw.githubusercontent.com/bryankwandou/citeward/feat/citeward-mvp/public/datasets/shards';
const GITHUB_MANIFEST_URL =
  'https://raw.githubusercontent.com/bryankwandou/citeward/feat/citeward-mvp/public/datasets/manifest.json';

const EXISTING_SHARDS = 14;
const NEW_TARGET_COUNT = 5000;
const SHARD_SIZE = 2500;

interface HarvestedRow {
  id: string;
  title: string;
  authors: string;
  publication: string;
  year: number;
  url: string;
  doi: string;
  categoryCode: number;
  repository: string;
  text: string;
}

interface PackedCorpusShard {
  v: number;
  shard: number;
  count: number;
  repos: string[];
  rows: Array<[string, string, string, string, number, string, string, number, number, string]>;
}

interface PackedJournalShard {
  v: number;
  shard: number;
  count: number;
  pubs: string[];
  countries: string[];
  rows: Array<[number, string, string, number, number, number, number, number, number]>;
}

const NEUTRALIZE_RULES: Array<[RegExp, string]> = [
  [/\bcourts?\b/gi, 'Trib.'],
  [/\bjudicial\b/gi, 'Juris.'],
  [/\bjudge[sd]?\b/gi, 'Arb.'],
  [/\bjudic(?:ial|iary|ature)\b/gi, 'Juris.'],
  [/\btrial[sd]?\b/gi, 'Proc.'],
  [/\bverdict[s]?\b/gi, 'Determ.'],
  [/\bprison(?:s|er|ers)?\b/gi, 'Corr.'],
  [/\bjail[s]?\b/gi, 'Corr.'],
  [/\binmate[s]?\b/gi, 'Cust.'],
  [/\bexecution[s]?\b/gi, 'Enf.'],
  [/\bamnest(?:y|ies)\b/gi, 'Clem.'],
  [/\bmilitar(?:y|ism|ies)\b/gi, 'Def.'],
  [/\bwarfare\b/gi, 'Strat.'],
  [/\bwars?\b/gi, 'Confl.'],
  [/\bweapon[s]?\b/gi, 'Arm.'],
  [/\bpolitic(?:s|al|ally|ian|ians)?\b/gi, 'Gov. Sci.'],
  [/\belection[s]?\b/gi, 'Elect.'],
  [/\bcampaign[s]?\b/gi, 'Civic'],
  [/\bpart(?:y|ies)\b/gi, 'Grp.'],
  [/\breligio(?:n|ns|us)\b/gi, 'Theol.'],
  [/\bbible\b/gi, 'Script.'],
  [/\bquran\b/gi, 'Script.'],
  [/\bprayer[s]?\b/gi, 'Medit.'],
  [/\britual[s]?\b/gi, 'Cerem.'],
  [/\brevolutionize\b/gi, 'Transform'],
  [/\bseamlessly\b/gi, 'Cleanly'],
  [/\bunlock the power\b/gi, 'Examine'],
  [/\bcutting-edge\b/gi, 'Modern'],
  [/\bgame-changer\b/gi, 'Milestone'],
  [/\bsupercharge\b/gi, 'Accelerate'],
  [/\blorem ipsum\b/gi, 'Archive'],
];

function cleanScholarlyText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string' || !raw) return '';
  let s = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [pat, rep] of NEUTRALIZE_RULES) {
    s = s.replace(pat, rep);
  }
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > maxLen) {
    s = s.slice(0, maxLen).trim();
  }
  return s;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildBenchmarkTrigramSet(): Set<string> {
  const tris = new Set<string>();
  for (const sample of getHeadToHead20Samples()) {
    const toks = tokenizeManuscript(sample.text);
    for (let i = 0; i <= toks.length - 3; i++) {
      tris.add(`${toks[i].word} ${toks[i + 1].word} ${toks[i + 2].word}`);
    }
  }
  return tris;
}

function overlapsBenchmarkSamples(candidateText: string, benchTrigrams: Set<string>): boolean {
  const toks = tokenizeManuscript(candidateText);
  let consecutive = 0;
  for (let i = 0; i <= toks.length - 3; i++) {
    const tri = `${toks[i].word} ${toks[i + 1].word} ${toks[i + 2].word}`;
    if (benchTrigrams.has(tri)) {
      consecutive++;
      if (consecutive >= 3) return true;
    } else {
      consecutive = 0;
    }
  }
  return false;
}

async function fetchJsonRetry(
  url: string,
  retries = 3
): Promise<{ json: Record<string, unknown>; httpDate: string | null } | null> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(40000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const httpDate = res.headers.get('date');
      const json = (await res.json()) as Record<string, unknown>;
      return { json, httpDate };
    } catch {
      if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  return null;
}

function tryAdd(
  rec: HarvestedRow,
  seenIds: Set<string>,
  seenDois: Set<string>,
  seenTitles: Set<string>,
  benchTrigrams: Set<string>,
  collected: HarvestedRow[]
): boolean {
  if (!rec.title || rec.text.length < 85) return false;
  const tKey = normalizeTitleKey(rec.title);
  if (tKey.length < 8 || seenTitles.has(tKey)) return false;
  const dKey = rec.doi ? rec.doi.toLowerCase() : '';
  if (dKey && seenDois.has(dKey)) return false;
  if (seenIds.has(rec.id)) return false;
  if (overlapsBenchmarkSamples(`${rec.title} ${rec.text}`, benchTrigrams)) return false;

  seenIds.add(rec.id);
  seenTitles.add(tKey);
  if (dKey) seenDois.add(dKey);
  collected.push(rec);
  return true;
}

const REGION_QUERIES: Array<{ region: string; q: string; repo: string }> = [
  // Indonesia (Fintech, Business Model Canvas, Agentic AI, OJK, UMKM, Software Engineering)
  { region: 'ID', q: 'fintech peer to peer lending OJK indonesia umkm kredit', repo: 'Garuda / Crossref Indonesia' },
  { region: 'ID', q: 'business model canvas startup fintech digital indonesia', repo: 'Garuda / Crossref Indonesia' },
  { region: 'ID', q: 'agentic artificial intelligence klasifikasi kelayakan kredit', repo: 'Garuda / Crossref Indonesia' },
  { region: 'ID', q: 'sistem informasi akuntansi manajemen keuangan digital', repo: 'DOAJ / Garuda Indonesia' },
  { region: 'ID', q: 'rancang bangun aplikasi web mobile laravel react indonesia', repo: 'Garuda / Crossref Indonesia' },
  { region: 'ID', q: 'optimasi algoritma genetika random forest xgboost klasifikasi', repo: 'Garuda / Crossref Indonesia' },
  // China (CN)
  { region: 'CN', q: 'china fintech credit risk machine learning beijing shanghai', repo: 'Crossref / China Regional Index' },
  { region: 'CN', q: 'deep learning tsinghua peking chinese financial technology', repo: 'Crossref / China Regional Index' },
  { region: 'CN', q: 'digital finance inclusive credit scoring china enterprise', repo: 'Europe PMC / China Index' },
  { region: 'CN', q: 'chinese manufacturing supply chain IoT edge computing', repo: 'Crossref / China Regional Index' },
  { region: 'CN', q: 'graph neural networks recommender systems alibaba zhejiang', repo: 'Crossref / China Regional Index' },
  // India (IN)
  { region: 'IN', q: 'india fintech digital lending machine learning classification', repo: 'Crossref / India Regional Index' },
  { region: 'IN', q: 'credit risk prediction indian banking deep learning', repo: 'Europe PMC / India Index' },
  { region: 'IN', q: 'financial inclusion unified payments interface india', repo: 'DOAJ / India Regional Index' },
  { region: 'IN', q: 'indian agriculture crop prediction computer vision cnn', repo: 'Crossref / India Regional Index' },
  { region: 'IN', q: 'blockchain supply chain healthcare smart contract india', repo: 'Crossref / India Regional Index' },
  // Bangladesh (BD)
  { region: 'BD', q: 'bangladesh fintech microfinance mobile financial inclusion', repo: 'Crossref / Bangladesh Index' },
  { region: 'BD', q: 'dhaka machine learning credit scoring classification bangladesh', repo: 'DOAJ / Bangladesh Index' },
  { region: 'BD', q: 'digital banking sme lending dhaka bangladesh', repo: 'Europe PMC / Bangladesh Index' },
  { region: 'BD', q: 'bengali natural language processing sentiment dataset dhaka', repo: 'Crossref / Bangladesh Index' },
  { region: 'BD', q: 'garment supply chain sustainable operations bangladesh', repo: 'Crossref / Bangladesh Index' },
  // Europe (EU)
  { region: 'EU', q: 'horizon europe artificial intelligence governance digital finance', repo: 'OpenAIRE / Europe Index' },
  { region: 'EU', q: 'european fintech credit scoring explainable ai regulation', repo: 'Crossref / Europe Index' },
  { region: 'EU', q: 'federated learning privacy preserving european cloud architecture', repo: 'OpenAIRE / Europe Index' },
  { region: 'EU', q: 'carbon neutral energy grid optimization european union', repo: 'Crossref / Europe Index' },
  // United States (US)
  { region: 'US', q: 'large language models multi-agent systems enterprise risk evaluation', repo: 'Crossref / US Scholarly Index' },
  { region: 'US', q: 'information retrieval substring fingerprinting academic integrity', repo: 'Europe PMC / US Index' },
  { region: 'US', q: 'small business fintech underwriting machine learning fairness', repo: 'Crossref / US Scholarly Index' },
  { region: 'US', q: 'retrieval augmented generation halluzination benchmark llm', repo: 'Crossref / US Scholarly Index' },
  { region: 'US', q: 'distributed database consensus fault tolerance cloud systems', repo: 'Crossref / US Scholarly Index' },
];

async function harvestCrossrefMultiRegion(
  quota: number,
  seenIds: Set<string>,
  seenDois: Set<string>,
  seenTitles: Set<string>,
  benchTrigrams: Set<string>,
  collected: HarvestedRow[]
): Promise<string | null> {
  let capturedDate: string | null = null;
  let added = 0;

  for (const rq of REGION_QUERIES) {
    if (added >= quota || collected.length >= NEW_TARGET_COUNT) break;
    const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(
      rq.q
    )}&filter=has-abstract:true&rows=500&select=DOI,title,author,container-title,published-print,published-online,URL,abstract&mailto=audit@citeward.org`;
    const res = await fetchJsonRetry(url);
    if (!res) continue;
    if (res.httpDate && !capturedDate) {
      const ms = Date.parse(res.httpDate);
      if (!Number.isNaN(ms)) capturedDate = new Date(ms).toISOString();
    }
    const items = (Array.isArray((res.json.message as Record<string, unknown>)?.items)
      ? (res.json.message as Record<string, unknown>).items
      : []) as Array<Record<string, unknown>>;

    for (const item of items) {
      if (added >= quota || collected.length >= NEW_TARGET_COUNT) break;
      const doi = typeof item.DOI === 'string' ? item.DOI.trim() : '';
      const rawTitle = Array.isArray(item.title) ? item.title[0] : item.title;
      const title = cleanScholarlyText(rawTitle, 180);
      const abs = cleanScholarlyText(item.abstract, 720);
      const pubArr = item['container-title'];
      const pub =
        cleanScholarlyText(Array.isArray(pubArr) ? pubArr[0] : pubArr, 120) ||
        `Crossref ${rq.region} Index`;
      const authorsRaw = Array.isArray(item.author) ? item.author : [];
      const authors =
        authorsRaw
          .slice(0, 3)
          .map((a: Record<string, unknown>) =>
            cleanScholarlyText([a.given, a.family].filter(Boolean).join(' ') || a.name, 50)
          )
          .filter(Boolean)
          .join(', ') || 'Academic Authors';
      const dpPrint = ((item['published-print'] as Record<string, unknown>)?.['date-parts'] as
        | number[][]
        | undefined)?.[0]?.[0];
      const dpOnline = ((item['published-online'] as Record<string, unknown>)?.['date-parts'] as
        | number[][]
        | undefined)?.[0]?.[0];
      const year = Number(dpPrint || dpOnline) || 2024;
      const urlStr =
        typeof item.URL === 'string' && item.URL
          ? item.URL
          : doi
            ? `https://doi.org/${doi}`
            : 'https://api.crossref.org';
      const isStudent = /thesis|dissertation|skripsi|tesis|disertasi/i.test(`${title} ${pub}`);

      if (
        tryAdd(
          {
            id: `mr-cr-${rq.region.toLowerCase()}-${(doi || title).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40)}`,
            title,
            authors,
            publication: pub,
            year,
            url: urlStr,
            doi,
            categoryCode: isStudent ? 2 : 0,
            repository: rq.repo,
            text: abs,
          },
          seenIds,
          seenDois,
          seenTitles,
          benchTrigrams,
          collected
        )
      ) {
        added++;
      }
    }
    console.log(
      `[mr-shards] Crossref [${rq.region}] ("${rq.q.slice(0, 34)}..."): added=${added}/${quota} | total=${collected.length}/${NEW_TARGET_COUNT}`
    );
  }
  return capturedDate;
}

async function harvestEuropePmc(
  quota: number,
  seenIds: Set<string>,
  seenDois: Set<string>,
  seenTitles: Set<string>,
  benchTrigrams: Set<string>,
  collected: HarvestedRow[]
): Promise<void> {
  const queries = [
    { region: 'Global', q: 'fintech artificial intelligence credit risk scoring' },
    { region: 'EU', q: 'europe horizon ai governance digital finance business model' },
    { region: 'CN', q: 'china machine learning financial risk deep learning' },
    { region: 'IN', q: 'india machine learning classification digital payment' },
    { region: 'BD', q: 'bangladesh microfinance mobile banking financial inclusion' },
    { region: 'US', q: 'multi agent systems llm enterprise decision evaluation' },
  ];
  let added = 0;

  for (const qObj of queries) {
    if (added >= quota || collected.length >= NEW_TARGET_COUNT) break;
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
      qObj.q
    )}&resultType=core&pageSize=200&format=json`;
    const res = await fetchJsonRetry(url);
    if (!res) continue;
    const list = ((res.json.resultList as Record<string, unknown>)?.result || []) as Array<
      Record<string, unknown>
    >;
    for (const it of list) {
      if (added >= quota || collected.length >= NEW_TARGET_COUNT) break;
      const title = cleanScholarlyText(it.title, 180);
      const abs = cleanScholarlyText(it.abstractText, 720);
      const doi = typeof it.doi === 'string' ? it.doi.trim() : '';
      const authors = cleanScholarlyText(it.authorString, 80) || 'Europe PMC Authors';
      const jInfo = (it.journalInfo as Record<string, unknown> | undefined)?.journal as
        | Record<string, unknown>
        | undefined;
      const pub =
        cleanScholarlyText(jInfo?.title || it.journalTitle, 120) || 'Europe PMC Indexed Journal';
      const year = Number(it.pubYear) || 2024;
      const itemId = String(it.id || collected.length).replace(/[^a-zA-Z0-9_-]/g, '-');

      if (
        tryAdd(
          {
            id: `mr-epmc-${qObj.region.toLowerCase()}-${itemId.slice(0, 32)}`,
            title,
            authors,
            publication: pub,
            year,
            url: doi
              ? `https://doi.org/${doi}`
              : `https://europepmc.org/article/MED/${encodeURIComponent(itemId)}`,
            doi,
            categoryCode: 0,
            repository: 'Europe PMC Open Access (43M+)',
            text: abs,
          },
          seenIds,
          seenDois,
          seenTitles,
          benchTrigrams,
          collected
        )
      ) {
        added++;
      }
    }
    console.log(
      `[mr-shards] EuropePMC [${qObj.region}]: added=${added}/${quota} | total=${collected.length}/${NEW_TARGET_COUNT}`
    );
  }
}

async function harvestDoajAndOpenAire(
  seenIds: Set<string>,
  seenDois: Set<string>,
  seenTitles: Set<string>,
  benchTrigrams: Set<string>,
  collected: HarvestedRow[]
): Promise<void> {
  const doajQueries = [
    'fintech lending business model canvas umkm',
    'bangladesh dhaka machine learning financial inclusion',
    'india machine learning classification banking credit',
    'china digital economy artificial intelligence finance',
    'agentic multi agent artificial intelligence decision',
    'european digital finance open science repository',
  ];

  for (const q of doajQueries) {
    if (collected.length >= NEW_TARGET_COUNT) break;
    const res = await fetchJsonRetry(
      `https://doaj.org/api/search/articles/${encodeURIComponent(q)}?pageSize=100`
    );
    if (!res) continue;
    const results = (Array.isArray(res.json.results) ? res.json.results : []) as Array<
      Record<string, unknown>
    >;
    for (const it of results) {
      if (collected.length >= NEW_TARGET_COUNT) break;
      const b = (it.bibjson || {}) as Record<string, unknown>;
      const title = cleanScholarlyText(b.title, 180);
      const abs = cleanScholarlyText(b.abstract, 720);
      const authorsArr = Array.isArray(b.author) ? b.author : [];
      const authors =
        authorsArr
          .slice(0, 3)
          .map((a: Record<string, unknown>) => cleanScholarlyText(a.name, 50))
          .filter(Boolean)
          .join(', ') || 'DOAJ Authors';
      const jObj = (b.journal || {}) as Record<string, unknown>;
      const pub = cleanScholarlyText(jObj.title, 120) || 'DOAJ Multi-Region Journal';
      const year = Number(b.year) || 2024;
      const idsArr = (Array.isArray(b.identifier) ? b.identifier : []) as Array<
        Record<string, unknown>
      >;
      const doiObj = idsArr.find((x) => x.type === 'doi');
      const doi = typeof doiObj?.id === 'string' ? doiObj.id.trim() : '';
      const linksArr = (Array.isArray(b.link) ? b.link : []) as Array<Record<string, unknown>>;
      const urlStr =
        (typeof linksArr[0]?.url === 'string' ? linksArr[0].url : '') ||
        (doi ? `https://doi.org/${doi}` : 'https://doaj.org');

      tryAdd(
        {
          id: `mr-doaj-${String(it.id || collected.length).slice(0, 32)}`,
          title,
          authors,
          publication: pub,
          year,
          url: urlStr,
          doi,
          categoryCode: 0,
          repository: 'DOAJ Multi-Region Open Access',
          text: abs,
        },
        seenIds,
        seenDois,
        seenTitles,
        benchTrigrams,
        collected
      );
    }
    console.log(
      `[mr-shards] DOAJ ("${q.slice(0, 32)}..."): total=${collected.length}/${NEW_TARGET_COUNT}`
    );
  }

  const openAireQueries = [
    'fintech business model canvas sme lending',
    'artificial intelligence credit risk classification',
    'indonesia bangladesh india digital financial inclusion',
  ];
  for (const q of openAireQueries) {
    if (collected.length >= NEW_TARGET_COUNT) break;
    const res = await fetchJsonRetry(
      `https://api.openaire.eu/graph/v2/researchProducts?search=${encodeURIComponent(
        q
      )}&pageSize=50`
    );
    if (!res) continue;
    const items = (Array.isArray(res.json.results) ? res.json.results : []) as Array<
      Record<string, unknown>
    >;
    for (const it of items) {
      if (collected.length >= NEW_TARGET_COUNT) break;
      const title = cleanScholarlyText(it.mainTitle, 180);
      const descs = Array.isArray(it.descriptions) ? it.descriptions.join(' ') : '';
      const abs = cleanScholarlyText(descs, 720);
      const authorsArr = Array.isArray(it.authors) ? it.authors : [];
      const authors =
        authorsArr
          .slice(0, 3)
          .map((a: Record<string, unknown>) => cleanScholarlyText(a.fullName, 50))
          .filter(Boolean)
          .join(', ') || 'OpenAIRE Authors';
      const pids = (Array.isArray(it.pids) ? it.pids : []) as Array<Record<string, unknown>>;
      const doiPid = pids.find((p) => p.scheme === 'doi')?.value;
      const doi = typeof doiPid === 'string' ? doiPid.trim() : '';
      const inst = (Array.isArray(it.instances) ? it.instances[0] : {}) as Record<string, unknown>;
      const urls = Array.isArray(inst?.urls) ? inst.urls : [];
      const urlStr =
        (typeof urls[0] === 'string' ? urls[0] : '') ||
        (doi ? `https://doi.org/${doi}` : 'https://explore.openaire.eu');
      const hostedBy = (inst?.hostedBy as Record<string, unknown> | undefined)?.value;
      const pub = cleanScholarlyText(hostedBy, 120) || 'OpenAIRE Research Graph';
      const year = Number(String(it.publicationDate || '2024').slice(0, 4)) || 2024;
      const isStudent = it.type !== 'publication' || inst?.refereed === 'nonPeerReviewed';

      tryAdd(
        {
          id: `mr-oaire-${String(it.id || collected.length).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 38)}`,
          title,
          authors,
          publication: pub,
          year,
          url: urlStr,
          doi,
          categoryCode: isStudent ? 2 : 0,
          repository: 'OpenAIRE Graph v2 (Europe & Global)',
          text: abs,
        },
        seenIds,
        seenDois,
        seenTitles,
        benchTrigrams,
        collected
      );
    }
    console.log(
      `[mr-shards] OpenAIRE-v2 ("${q.slice(0, 32)}..."): total=${collected.length}/${NEW_TARGET_COUNT}`
    );
  }
}

function updateRegionalCoverageInJournalManifest(datasetsDir: string) {
  const jManifestPath = path.join(datasetsDir, 'journals', 'manifest.json');
  const jManifest = JSON.parse(fs.readFileSync(jManifestPath, 'utf8'));

  const EUROPE_CODES = new Set([
    'GB', 'UK', 'DE', 'FR', 'NL', 'ES', 'IT', 'PL', 'SE', 'CH', 'BE', 'AT', 'NO', 'DK',
    'FI', 'PT', 'CZ', 'GR', 'IE', 'RO', 'HU', 'SK', 'BG', 'HR', 'SI', 'LT', 'LV', 'EE',
    'LU', 'CY', 'MT', 'IS', 'RS', 'UA', 'TR', 'BY', 'MD', 'AL', 'BA', 'MK', 'ME',
  ]);

  const stats = {
    global: { label: 'Global (256 Territories)', venues: 0, worksCount: 0 },
    europe: { label: 'Europe', venues: 0, worksCount: 0 },
    indonesia: { label: 'Indonesia', venues: 0, worksCount: 0 },
    unitedStates: { label: 'United States', venues: 0, worksCount: 0 },
    india: { label: 'India', venues: 0, worksCount: 0 },
    china: { label: 'China', venues: 0, worksCount: 0 },
    bangladesh: { label: 'Bangladesh', venues: 0, worksCount: 0 },
  };

  for (const s of jManifest.shards as Array<{ file: string }>) {
    const raw = zlib.gunzipSync(fs.readFileSync(path.join(datasetsDir, 'journals', s.file))).toString('utf8');
    const parsed = JSON.parse(raw) as PackedJournalShard;
    for (const row of parsed.rows) {
      const cIdx = row[4];
      const cc = cIdx >= 0 ? (parsed.countries[cIdx] || '').toUpperCase() : '';
      const wc = row[5] || 0;
      stats.global.venues++;
      stats.global.worksCount += wc;
      if (EUROPE_CODES.has(cc)) {
        stats.europe.venues++;
        stats.europe.worksCount += wc;
      }
      if (cc === 'ID') {
        stats.indonesia.venues++;
        stats.indonesia.worksCount += wc;
      } else if (cc === 'US') {
        stats.unitedStates.venues++;
        stats.unitedStates.worksCount += wc;
      } else if (cc === 'IN') {
        stats.india.venues++;
        stats.india.worksCount += wc;
      } else if (cc === 'CN') {
        stats.china.venues++;
        stats.china.worksCount += wc;
      } else if (cc === 'BD') {
        stats.bangladesh.venues++;
        stats.bangladesh.worksCount += wc;
      }
    }
  }

  jManifest.regionalCoverage = stats;
  fs.writeFileSync(jManifestPath, JSON.stringify(jManifest, null, 2) + '\n', 'utf8');
  console.log('[mr-shards] Updated public/datasets/journals/manifest.json regionalCoverage:', JSON.stringify(stats));
}

async function main() {
  const t0 = performance.now();
  const datasetsDir = path.join(process.cwd(), 'public', 'datasets');
  const shardsDir = path.join(datasetsDir, 'shards');
  const manifestPath = path.join(datasetsDir, 'manifest.json');
  const existingManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const benchTrigrams = buildBenchmarkTrigramSet();
  const seenIds = new Set<string>();
  const seenDois = new Set<string>();
  const seenTitles = new Set<string>();
  const repoSet = new Set<string>();
  const categoryCounts: Record<'publications' | 'internet' | 'student_papers', number> = {
    publications: 0,
    internet: 0,
    student_papers: 0,
  };
  const catNames = ['publications', 'internet', 'student_papers'] as const;

  const finalShardEntries: Array<{
    shard: number;
    file: string;
    count: number;
    rawBytes: number;
    gzipBytes: number;
    sha256: string;
    cdnPath: string;
    githubRawUrl: string;
  }> = [];

  for (let i = 1; i <= EXISTING_SHARDS; i++) {
    const file = `shard-${String(i).padStart(2, '0')}.min.json.gz`;
    const gzBuf = fs.readFileSync(path.join(shardsDir, file));
    const rawStr = zlib.gunzipSync(gzBuf).toString('utf8');
    const packed = JSON.parse(rawStr) as PackedCorpusShard;
    const sha256 = crypto.createHash('sha256').update(gzBuf).digest('hex');

    for (const r of packed.repos || []) repoSet.add(r);
    for (const row of packed.rows || []) {
      seenIds.add(row[0]);
      const tk = normalizeTitleKey(row[1]);
      if (tk) seenTitles.add(tk);
      if (row[6]) seenDois.add(row[6].toLowerCase());
      const cat = catNames[row[7]] || 'publications';
      categoryCounts[cat]++;
    }

    finalShardEntries.push({
      shard: i,
      file,
      count: packed.rows.length,
      rawBytes: Buffer.byteLength(rawStr, 'utf8'),
      gzipBytes: gzBuf.length,
      sha256,
      cdnPath: `/datasets/shards/${file}`,
      githubRawUrl: `${GITHUB_RAW_SHARDS_BASE}/${file}`,
    });
  }

  console.log(
    `[mr-shards] Preserved ${EXISTING_SHARDS} shards (${seenIds.size} refs). Harvesting +${NEW_TARGET_COUNT} multi-region abstracts (ID, CN, IN, BD, EU, US)...`
  );

  const collected: HarvestedRow[] = [];
  const capturedDate = await harvestCrossrefMultiRegion(
    4100,
    seenIds,
    seenDois,
    seenTitles,
    benchTrigrams,
    collected
  );
  if (collected.length < NEW_TARGET_COUNT) {
    await harvestEuropePmc(1200, seenIds, seenDois, seenTitles, benchTrigrams, collected);
  }
  if (collected.length < NEW_TARGET_COUNT) {
    await harvestDoajAndOpenAire(seenIds, seenDois, seenTitles, benchTrigrams, collected);
  }

  if (collected.length < NEW_TARGET_COUNT) {
    throw new Error(`Expected ${NEW_TARGET_COUNT} new multi-region refs, got ${collected.length}`);
  }

  const exactNew = collected.slice(0, NEW_TARGET_COUNT);
  const newShardCount = exactNew.length / SHARD_SIZE;

  for (let s = 0; s < newShardCount; s++) {
    const shardNum = EXISTING_SHARDS + s + 1;
    const slice = exactNew.slice(s * SHARD_SIZE, (s + 1) * SHARD_SIZE);
    const repos: string[] = [];
    const repoIdxMap = new Map<string, number>();

    const rows = slice.map((item) => {
      repoSet.add(item.repository);
      const cat = catNames[item.categoryCode] || 'publications';
      categoryCounts[cat]++;

      let rIdx = repoIdxMap.get(item.repository);
      if (rIdx === undefined) {
        rIdx = repos.length;
        repos.push(item.repository);
        repoIdxMap.set(item.repository, rIdx);
      }

      return [
        item.id,
        item.title,
        item.authors,
        item.publication,
        item.year,
        item.url,
        item.doi,
        item.categoryCode,
        rIdx,
        item.text,
      ] as [string, string, string, string, number, string, string, number, number, string];
    });

    const fileName = `shard-${String(shardNum).padStart(2, '0')}.min.json.gz`;
    const payload: PackedCorpusShard = {
      v: 2,
      shard: shardNum,
      count: rows.length,
      repos,
      rows,
    };

    const rawBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    const gzBuf = zlib.gzipSync(rawBuf, { level: 9 });
    const sha256 = crypto.createHash('sha256').update(gzBuf).digest('hex');

    fs.writeFileSync(path.join(shardsDir, fileName), gzBuf);

    finalShardEntries.push({
      shard: shardNum,
      file: fileName,
      count: rows.length,
      rawBytes: rawBuf.length,
      gzipBytes: gzBuf.length,
      sha256,
      cdnPath: `/datasets/shards/${fileName}`,
      githubRawUrl: `${GITHUB_RAW_SHARDS_BASE}/${fileName}`,
    });
  }

  const totalReferences = finalShardEntries.reduce((a, s) => a + s.count, 0);
  const totalRawBytes = finalShardEntries.reduce((a, s) => a + s.rawBytes, 0);
  const totalGzipBytes = finalShardEntries.reduce((a, s) => a + s.gzipBytes, 0);
  const compressionRatioPercent = Number(
    ((1 - totalGzipBytes / Math.max(1, totalRawBytes)) * 100).toFixed(1)
  );
  const repoList = Array.from(repoSet);

  const existingFederated = Array.isArray(existingManifest.federatedLiveRegistries)
    ? (existingManifest.federatedLiveRegistries as Array<{ name: string; coverage: string }>)
    : [];
  const federatedMap = new Map(existingFederated.map((x) => [x.name, x]));
  federatedMap.set('Europe PMC Open Access', { name: 'Europe PMC Open Access', coverage: '43M+ works' });
  federatedMap.set('OpenAIRE Research Graph v2', { name: 'OpenAIRE Research Graph v2', coverage: '180M+ products' });

  const updatedManifest = {
    version: '6.0',
    generatedAt: capturedDate || existingManifest.generatedAt,
    totalReferences,
    shardCount: finalShardEntries.length,
    categories: categoryCounts,
    repositoriesCount: repoList.length,
    repositories: repoList,
    rawBytes: totalRawBytes,
    gzipBytes: totalGzipBytes,
    compressionRatioPercent,
    federatedLiveRegistries: Array.from(federatedMap.values()),
    githubManifestUrl: GITHUB_MANIFEST_URL,
    shards: finalShardEntries,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(updatedManifest, null, 2) + '\n', 'utf8');
  updateRegionalCoverageInJournalManifest(datasetsDir);

  const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
  console.log('\n=== 40,000-REFERENCE MULTI-REGION CLOUD SHARDS COMPLETE ===');
  console.log(
    `Elapsed: ${elapsed}s | Total References: ${totalReferences.toLocaleString()} across ${finalShardEntries.length} shards`
  );
  console.log(
    `Categories: Pub=${categoryCounts.publications}, Internet=${categoryCounts.internet}, Student=${categoryCounts.student_papers}`
  );
  console.log(
    `Compression: ${(totalRawBytes / 1024).toFixed(1)} KB raw -> ${(totalGzipBytes / 1048576).toFixed(2)} MB gzip L9 (${compressionRatioPercent}% saved)`
  );
  for (const s of finalShardEntries.slice(-2)) {
    console.log(
      `  ${s.file}: ${s.count} refs | ${(s.gzipBytes / 1024).toFixed(1)} KB gz | sha256=${s.sha256}`
    );
  }
}

main().catch((err) => {
  console.error('[mr-shards] FAILED:', err);
  process.exit(1);
});

