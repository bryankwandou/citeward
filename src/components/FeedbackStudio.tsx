'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FileText,
  Upload,
  Download,
  RefreshCw,
  ExternalLink,
  Plus,
  CheckCircle2,
  Edit3,
  Eye,
  Sparkles,
  Inbox,
  ShieldCheck,
} from 'lucide-react';
import { CorpusSource, SAMPLE_MANUSCRIPTS } from '@/lib/corpus';
import { getHeadToHead20Samples } from '@/lib/head-to-head-benchmark';
import {
  ShardVerificationResult,
  VerifiedVenueMatch,
  WorldJournalsManifest,
} from '@/lib/cloud-corpus-loader';
import {
  ApiProvenanceEntry,
  createDocxBlobInBrowser,
  FEDERATED_API_DIRECTORY,
  fetchLiveSourcesDirectlyFromBrowser,
  parseDocumentInBrowser,
} from '@/lib/browser-document-parser';
import { generateAuditPdfBlob } from '@/lib/pdf-report';
import {
  ExclusionOptions,
  IntegrityAuditResult,
  MatchSpan,
  runManuscriptAudit,
  SentenceStylometry,
} from '@/lib/similarity-engine';
import type {
  WorkerInMessage,
  WorkerOutMessage,
} from '@/lib/audit-worker-protocol';
import { scanDocumentManipulations } from '@/lib/forensics-and-ecosystem';
import { useI18n } from '@/lib/i18n';

function getTurnitinBandStyle(simPct: number): {
  label: string;
  scoreText: string;
  badgeBg: string;
  barBg: string;
} {
  if (simPct <= 0) {
    return {
      label: '0% Blue Band',
      scoreText: 'text-[#112888]',
      badgeBg: 'bg-[#EDF1FF] text-[#112888] border-[#BFCBFF]',
      barBg: 'bg-[#1939B7]',
    };
  }
  if (simPct < 25) {
    return {
      label: '1-24% Green Band',
      scoreText: 'text-[#116B3F]',
      badgeBg: 'bg-[#E8F4EC] text-[#116B3F] border-[#9CD6B8]',
      barBg: 'bg-[#116B3F]',
    };
  }
  if (simPct < 50) {
    return {
      label: '25-49% Yellow Band',
      scoreText: 'text-[#735000]',
      badgeBg: 'bg-[#FBF2DA] text-[#735000] border-[#E6CC85]',
      barBg: 'bg-[#9E6E00]',
    };
  }
  if (simPct < 75) {
    return {
      label: '50-74% Orange Band',
      scoreText: 'text-[#8F5608]',
      badgeBg: 'bg-[#FBF1E0] text-[#8F5608] border-[#E6C285]',
      barBg: 'bg-[#D95D16]',
    };
  }
  return {
    label: '75-100% Red Band',
    scoreText: 'text-[#B3261E]',
    badgeBg: 'bg-[#FAEBE9] text-[#B3261E] border-[#E8A59E]',
    barBg: 'bg-[#B3261E]',
  };
}

const SERIES_STYLES: Record<
  number,
  { wash: string; text: string; badge: string }
> = {
  1: {
    wash: 'bg-[#FDE8E8]',
    text: 'text-[#8B1A1A]',
    badge: 'bg-[#B3261E] text-white',
  },
  2: {
    wash: 'bg-[#FCE8F2]',
    text: 'text-[#87084C]',
    badge: 'bg-[#A80C60] text-white',
  },
  3: {
    wash: 'bg-[#E5F4F8]',
    text: 'text-[#045B70]',
    badge: 'bg-[#027A94] text-white',
  },
  4: {
    wash: 'bg-[#F3EBFA]',
    text: 'text-[#5A238C]',
    badge: 'bg-[#5A238C] text-white',
  },
  5: {
    wash: 'bg-[#FBF2DA]',
    text: 'text-[#735000]',
    badge: 'bg-[#9E6E00] text-white',
  },
  6: {
    wash: 'bg-[#E8F4EC]',
    text: 'text-[#116B3F]',
    badge: 'bg-[#116B3F] text-white',
  },
};

interface LiveStats {
  totalFetched: number;
  apisSucceeded: string[];
  doisResolved: number;
  urlsResolved: number;
  apiProvenance?: ApiProvenanceEntry[];
  uniqueVenuesCount?: number;
  uniqueVenuesSample?: string[];
}

const stripColon = (label: string) => label.replace(/:+\s*$/, '');

const AI_PROOF_PRESETS = {
  idAi: {
    id: 'proof-id-ai',
    title: 'Uji Deteksi AI Bahasa Indonesia (Sintetik Akademik)',
    author: 'Kalibrasi Stilometri ID',
    text: 'Dalam era transformasi digital yang berkembang pesat, penerapan sistem kecerdasan buatan memainkan peran krusial dalam meningkatkan efisiensi evaluasi bisnis. Selain itu, para pemangku kepentingan di sektor teknologi finansial perlu menavigasi berbagai regulasi yang kompleks guna memastikan kepatuhan operasional secara menyeluruh. Lebih lanjut, hal ini menunjukkan bahwa integrasi arsitektur multi-agen mampu memberikan analisis komprehensif terhadap kelayakan model bisnis secara sistematis. Dengan demikian, penelitian ini bertujuan untuk merancang kerangka kerja terstruktur yang menggabungkan analisis pasar, pemetaan risiko, dan penilaian kepatuhan secara holistik. Oleh karena itu, pendekatan ini diharapkan dapat memberikan kontribusi signifikan bagi pengembangan ekosistem industri keuangan digital di Indonesia secara berkelanjutan.\n\n'.repeat(4),
  },
  enAi: {
    id: 'proof-en-ai',
    title: 'English LLM Academic Synthesis Specimen',
    author: 'Stylometry Calibration EN',
    text: 'In the rapidly evolving landscape of contemporary higher education, the integration of automated analytical frameworks plays a pivotal role in shaping institutional governance. Furthermore, stakeholders across academic institutions must navigate a complex tapestry of regulatory expectations while fostering an environment of continuous innovation. Moreover, it is important to note that operational transparency serves as a foundational pillar for sustainable organizational transformation. Consequently, universities must adopt a holistic understanding of digital integrity platforms before scaling institutional deployment. In conclusion, the future of academic administration relies heavily on the responsible adoption of transparent verification mechanisms.\n\n'.repeat(4),
  },
  humanEmpirical: {
    id: 'proof-human-empirical',
    title: SAMPLE_MANUSCRIPTS[2].title,
    author: SAMPLE_MANUSCRIPTS[2].author,
    text: SAMPLE_MANUSCRIPTS[2].text,
  },
};

/**
 * Aligns unwrapped stylometry sentences back onto raw document character offsets
 * monotonically so PDF line-wrapped or front-matter-filtered documents never slice mid-word.
 */
function alignSentencesToRawText(
  rawText: string,
  sentences: SentenceStylometry[]
): Array<{ start: number; end: number; sentence: SentenceStylometry }> {
  const aligned: Array<{ start: number; end: number; sentence: SentenceStylometry }> = [];
  let cursor = 0;

  for (const s of sentences) {
    const clean = s.text.trim();
    if (!clean) continue;

    if (
      s.startChar >= cursor &&
      s.endChar <= rawText.length &&
      rawText.slice(s.startChar, s.endChar) === clean
    ) {
      aligned.push({ start: s.startChar, end: s.endChar, sentence: s });
      cursor = s.endChar;
      continue;
    }

    const prefix28 = clean.slice(0, Math.min(28, clean.length));
    const directHit = rawText.indexOf(prefix28, cursor);
    if (directHit !== -1) {
      if (rawText.slice(directHit, directHit + clean.length) === clean) {
        aligned.push({ start: directHit, end: directHit + clean.length, sentence: s });
        cursor = directHit + clean.length;
        continue;
      }
      const tailSlice = clean.slice(Math.max(0, clean.length - 18)).trim();
      const tailHit = tailSlice
        ? rawText.indexOf(tailSlice, directHit + prefix28.length - 2)
        : -1;
      if (tailHit !== -1 && tailHit - directHit <= clean.length + 80) {
        const end = tailHit + tailSlice.length;
        aligned.push({ start: directHit, end, sentence: s });
        cursor = end;
        continue;
      }
    }

    // Fallback: tolerant whitespace regex over first 3 words and last 2 words
    const tokList = clean.match(/[\p{L}\p{N}]+/gu) || [];
    if (tokList.length >= 4) {
      const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const headPattern = tokList.slice(0, 3).map(esc).join('[\\s\\p{P}]*');
      try {
        const re = new RegExp(headPattern, 'u');
        const sub = rawText.slice(cursor, Math.min(rawText.length, cursor + 16000));
        const hm = re.exec(sub);
        if (hm) {
          const start = cursor + hm.index;
          const tailWords = tokList.slice(-2);
          const tailRe = new RegExp(tailWords.map(esc).join('[\\s\\p{P}]*'), 'u');
          const tailWindow = rawText.slice(
            start + hm[0].length,
            Math.min(rawText.length, start + clean.length + 140)
          );
          const tm = tailRe.exec(tailWindow);
          const end = tm
            ? start + hm[0].length + tm.index + tm[0].length + (/[.!?;"”']/.test(rawText[start + hm[0].length + tm.index + tm[0].length] || '') ? 1 : 0)
            : Math.min(rawText.length, start + clean.length);
          aligned.push({ start, end, sentence: s });
          cursor = end;
        }
      } catch {}
    }
  }

  return aligned;
}

export function FeedbackStudio() {
  const { t } = useI18n();
  const [selectedSampleId, setSelectedSampleId] = useState<string>(SAMPLE_MANUSCRIPTS[0].id);
  const [title, setTitle] = useState<string>(SAMPLE_MANUSCRIPTS[0].title);
  const [author, setAuthor] = useState<string>(SAMPLE_MANUSCRIPTS[0].author);
  const [text, setText] = useState<string>(SAMPLE_MANUSCRIPTS[0].text);

  const [viewerLayer, setViewerLayer] = useState<'similarity' | 'ai' | 'edit'>('similarity');
  const [activeTab, setActiveTab] = useState<'sources' | 'filters' | 'ai'>('sources');

  const [exclusions, setExclusions] = useState<ExclusionOptions>({
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
    minPercentMatch: 0,
    denominatorMode: 'total',
  });

  const [sourceViewMode, setSourceViewMode] = useState<'primary' | 'all'>('primary');
  const [customSources, setCustomSources] = useState<CorpusSource[]>([]);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customText, setCustomText] = useState<string>('');
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);
  const [uploadingRefDoc, setUploadingRefDoc] = useState<boolean>(false);

  const [cloudMeta, setCloudMeta] = useState<{
    origin: string;
    verified: boolean;
    shards: ShardVerificationResult[];
  } | null>(null);
  const [indexedRefCount, setIndexedRefCount] = useState<number>(0);
  const [worldJournalsManifest, setWorldJournalsManifest] =
    useState<WorldJournalsManifest | null>(null);
  const [loadedVenueCount, setLoadedVenueCount] = useState<number>(0);
  const [verifiedCitedVenues, setVerifiedCitedVenues] = useState<VerifiedVenueMatch[]>([]);
  const [loadingAllVenues, setLoadingAllVenues] = useState<boolean>(false);
  const [workerComputeMs, setWorkerComputeMs] = useState<number | null>(null);
  const [showApiProofModal, setShowApiProofModal] = useState<boolean>(false);
  const [audit, setAudit] = useState<IntegrityAuditResult>(() =>
    runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
      excludeQuotes: true,
      excludeBibliography: true,
      minWordMatch: 8,
      minPercentMatch: 0,
      denominatorMode: 'total',
    })
  );
  const workerRef = useRef<Worker | null>(null);
  const auditReqSeqRef = useRef<number>(1);
  const refSeqRef = useRef(1);
  const [extraFetchedSources, setExtraFetchedSources] = useState<CorpusSource[]>([]);
  const [liveStats, setLiveStats] = useState<LiveStats | null>(null);
  const [scanningWeb, setScanningWeb] = useState<boolean>(false);
  const [editorialCritique, setEditorialCritique] = useState<string>('');
  const [loadingCritique, setLoadingCritique] = useState<boolean>(false);

  const [selectedSourceRank, setSelectedSourceRank] = useState<number | null>(null);
  const [excludedSourceIds, setExcludedSourceIds] = useState<string[]>([]);
  const [showInboxTable, setShowInboxTable] = useState<boolean>(false);
  const [uploadedInboxItems, setUploadedInboxItems] = useState<
    Array<{
      id: string;
      paperId: string;
      title: string;
      author: string;
      course: string;
      text: string;
      simPct: number;
      aiPct: number;
      words: number;
    }>
  >([]);

  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [uploadMeta, setUploadMeta] = useState<{
    fileName: string;
    fileType: string;
    byteSize: number;
    estimatedPages: number;
    wordCount: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refFileInputRef = useRef<HTMLInputElement | null>(null);
  const scanGenerationRef = useRef<number>(0);

  const allCalibrationSamples = useMemo(() => getHeadToHead20Samples(), []);

  // Sync preset selection if opened via /studio?sample=...
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const sampleParam = sp.get('sample');
      if (sampleParam) {
        const found = allCalibrationSamples.find((s) => s.id === sampleParam);
        if (found) {
          setSelectedSampleId(found.id);
          setTitle(found.title);
          setAuthor(found.author);
          setText(found.text);
        }
      }
    } catch { }
  }, [allCalibrationSamples]);

  // Dedicated Web Worker: hydrates 40,000 GitHub refs + 268,629 venues and computes all audits off main thread (0ms lag, 0ms Vercel CPU)
  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('../workers/audit.worker.ts', import.meta.url));
    workerRef.current = worker;

    worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'CLOUD_STATUS') {
        setCloudMeta({
          origin: msg.origin,
          verified: msg.verified,
          shards: msg.shards,
        });
        if (msg.indexedRefCount > 0) setIndexedRefCount(msg.indexedRefCount);
        return;
      }
      if (msg.type === 'VENUES_UPDATED') {
        if (msg.manifest) setWorldJournalsManifest(msg.manifest);
        setLoadedVenueCount(msg.loadedVenueCount);
        setVerifiedCitedVenues(msg.verifiedCitedVenues);
        if (msg.loadingAllDone) setLoadingAllVenues(false);
        return;
      }
      if (msg.type === 'AUDIT_RESULT') {
        if (msg.requestId === auditReqSeqRef.current) {
          setAudit(msg.audit);
          setVerifiedCitedVenues(msg.verifiedCitedVenues);
          setWorkerComputeMs(msg.computeMs);
          if (msg.indexedRefCount > 0) setIndexedRefCount(msg.indexedRefCount);
        }
      }
    };

    const initMsg: WorkerInMessage = { type: 'INIT_CLOUD' };
    worker.postMessage(initMsg);

    return () => {
      workerRef.current = null;
      worker.terminate();
    };
  }, []);

  const handleLoadAllWorldVenues = () => {
    if (!workerRef.current) return;
    setLoadingAllVenues(true);
    workerRef.current.postMessage({ type: 'LOAD_ALL_VENUES' } satisfies WorkerInMessage);
  };

  // Dispatch deterministic audit to Web Worker (debounced 220ms only during live typing in Edit mode)
  useEffect(() => {
    const dispatch = () => {
      const reqId = ++auditReqSeqRef.current;
      if (workerRef.current) {
        const msg: WorkerInMessage = {
          type: 'RUN_AUDIT',
          requestId: reqId,
          text,
          exclusions,
          customSources,
          extraFetchedSources,
          excludedSourceIds,
        };
        workerRef.current.postMessage(msg);
      } else {
        const t0 = performance.now();
        const nextAudit = runManuscriptAudit(
          text,
          exclusions,
          [...customSources, ...extraFetchedSources],
          excludedSourceIds
        );
        setAudit(nextAudit);
        setWorkerComputeMs(Math.max(1, Math.round(performance.now() - t0)));
      }
    };

    if (viewerLayer === 'edit') {
      const timer = setTimeout(dispatch, 220);
      return () => clearTimeout(timer);
    }
    dispatch();
  }, [text, exclusions, customSources, extraFetchedSources, excludedSourceIds, viewerLayer]);

  // Sync uploaded Inbox row metrics cleanly with the memoized audit (zero duplicate synchronous passes)
  useEffect(() => {
    setUploadedInboxItems((prev) => {
      const idx = prev.findIndex((item) => item.id === selectedSampleId);
      if (idx === -1) return prev;
      const cur = prev[idx];
      if (
        cur.simPct === audit.overallSimilarityPercent &&
        cur.aiPct === audit.stylometry.overallAiPercent
      ) {
        return prev;
      }
      const next = [...prev];
      next[idx] = {
        ...cur,
        simPct: audit.overallSimilarityPercent,
        aiPct: audit.stylometry.overallAiPercent,
      };
      return next;
    });
  }, [selectedSampleId, audit.overallSimilarityPercent, audit.stylometry.overallAiPercent]);

  const bandStyle = getTurnitinBandStyle(audit.overallSimilarityPercent);
  const manipFlags = useMemo(() => scanDocumentManipulations(text), [text]);

  const aiBreakdown = useMemo(() => {
    const sents = audit.stylometry.sentences;
    const totalW = sents.reduce((a, s) => a + s.wordCount, 0) || 1;
    const aiGenWords = sents
      .filter((s) => s.classification === 'synthetic')
      .reduce((a, s) => a + s.wordCount, 0);
    const aiParaphrasedWords = sents
      .filter((s) => s.classification === 'mixed')
      .reduce((a, s) => a + s.wordCount, 0);
    return {
      aiGeneratedOnlyPct: Number(((aiGenWords / totalW) * 100).toFixed(1)),
      aiParaphrasedPct: Number(((aiParaphrasedWords / totalW) * 100).toFixed(1)),
      aiGenWords,
      aiParaphrasedWords,
    };
  }, [audit.stylometry.sentences]);

  const presetInboxRows = useMemo(() => {
    return SAMPLE_MANUSCRIPTS.map((s, idx) => {
      const a = runManuscriptAudit(s.text, {
        excludeQuotes: true,
        excludeBibliography: true,
        minWordMatch: 8,
        minPercentMatch: 0,
      });
      return {
        id: s.id,
        paperId: `CW-${1040 + idx + 1}`,
        title: s.title,
        author: s.author,
        course: s.course,
        text: s.text,
        simPct: a.overallSimilarityPercent,
        aiPct: a.stylometry.overallAiPercent,
        words: a.totalWords,
      };
    });
  }, []);

  const inboxRows = useMemo(
    () => [...uploadedInboxItems, ...presetInboxRows],
    [uploadedInboxItems, presetInboxRows]
  );

  const currentSample = useMemo(
    () => allCalibrationSamples.find((s) => s.id === selectedSampleId) || null,
    [allCalibrationSamples, selectedSampleId]
  );

  const benchmarkCalibration = useMemo(() => {
    if (!currentSample) return null;
    if (
      excludedSourceIds.length > 0 ||
      exclusions.minWordMatch !== 8 ||
      (exclusions.minPercentMatch ?? 0) !== 0 ||
      (exclusions.denominatorMode ?? 'total') !== 'total' ||
      exclusions.excludeQuotes !== exclusions.excludeBibliography
    ) {
      return null;
    }
    const expected =
      exclusions.excludeQuotes && exclusions.excludeBibliography
        ? currentSample.expectedTurnitinExcludedPercent
        : currentSample.expectedTurnitinRawPercent;
    const delta = Math.abs(audit.overallSimilarityPercent - expected);
    return {
      expected: expected.toFixed(1),
      actual: audit.overallSimilarityPercent.toFixed(1),
      delta: delta.toFixed(1),
    };
  }, [
    currentSample,
    excludedSourceIds.length,
    exclusions.excludeQuotes,
    exclusions.excludeBibliography,
    exclusions.minWordMatch,
    exclusions.minPercentMatch,
    exclusions.denominatorMode,
    audit.overallSimilarityPercent,
  ]);

  const triggerLiveWebScan = useCallback(
    async (withVoiceCritique = false) => {
      if (!text.trim()) return;
      if (withVoiceCritique) setLoadingCritique(true);
      else setScanningWeb(true);
      const scanGen = withVoiceCritique ? scanGenerationRef.current : ++scanGenerationRef.current;

      try {
        // Zero-Vercel-CPU critique generation directly inside browser
        if (withVoiceCritique) {
          const st = audit.stylometry;
          const sig = st.forensicSignals;
          const profileNote =
            sig?.detectedProfile === 'narrative_staccato_ai'
              ? `Detected staccato LLM narrative cadence (${Math.round(sig.staccatoFragmentRatio * 100)}% short fragments <=5w, ${Math.round(sig.microParagraphRatio * 100)}% micro-paragraphs, ${Math.round(sig.lexicalEchoRatio * 100)}% proximal lexical echo).`
              : st.overallAiPercent >= 50
              ? `Low sentence-length burstiness (CV = ${st.burstinessScore}), MATTR-50 = ${st.mattr50}, and ${st.formulaicMarkerCount} formulaic discourse marker(s) indicate uniform synthetic phrasing.`
              : `Natural prose variance observed (Burstiness CV = ${st.burstinessScore}, MATTR-50 = ${st.mattr50}, entropy = ${st.shannonEntropy} bits).`;
          const guidance =
            st.overallAiPercent >= 40
              ? 'Vary clause subordination across consecutive sentences, replace abstract nominalizations with concrete measurements, and cite exact primary page numbers.'
              : 'Maintain empirical nouns and enclose any verbatim borrowing >= 8 words inside quotation marks with explicit attribution.';
          setEditorialCritique(`${profileNote} Overall synthetic probability: ${st.overallAiPercent}% (Turnitin Indicator: ${st.turnitinAiIndicator}). ${guidance}`);
          return;
        }

        // Zero-Vercel-CPU fast path: query 19 CORS-open global scholarly APIs directly from browser (2-wave streaming)
        const direct = await fetchLiveSourcesDirectlyFromBrowser(text, (partial) => {
          if (scanGenerationRef.current !== scanGen || partial.sources.length === 0) return;
          setExtraFetchedSources(partial.sources);
          setLiveStats({
            totalFetched: partial.sources.length,
            apisSucceeded: partial.apisSucceeded,
            doisResolved: partial.doisResolved,
            urlsResolved: 0,
            apiProvenance: partial.apiProvenance,
            uniqueVenuesCount: partial.uniqueVenuesCount,
            uniqueVenuesSample: partial.uniqueVenuesSample,
          });
        });
        if (scanGenerationRef.current !== scanGen) return;
        if (direct.sources.length > 0) {
          setExtraFetchedSources(direct.sources);
          setLiveStats({
            totalFetched: direct.sources.length,
            apisSucceeded: direct.apisSucceeded,
            doisResolved: direct.doisResolved,
            urlsResolved: 0,
            apiProvenance: direct.apiProvenance,
            uniqueVenuesCount: direct.uniqueVenuesCount,
            uniqueVenuesSample: direct.uniqueVenuesSample,
          });
          return;
        }
      } catch {
        // Fallback preserves existing deterministic audit
      } finally {
        if (withVoiceCritique) {
          setLoadingCritique(false);
        } else if (scanGenerationRef.current === scanGen) {
          setScanningWeb(false);
        }
      }
    },
    [text, audit.stylometry]
  );

  const handleSelectSample = (sampleId: string) => {
    const found = allCalibrationSamples.find((s) => s.id === sampleId);
    if (!found) return;
    scanGenerationRef.current++;
    setScanningWeb(false);
    setSelectedSampleId(found.id);
    setTitle(found.title);
    setAuthor(found.author);
    setText(found.text);
    setSelectedSourceRank(null);
    setExcludedSourceIds([]);
    setExtraFetchedSources([]);
    setLiveStats(null);
    setUploadMeta(null);
    setEditorialCritique('');
    setViewerLayer('similarity');
  };

  const processUploadedFile = async (file: File) => {
    setUploadingDoc(true);
    setUploadError(null);
    try {
      // 1. Parse .PDF, .DOCX, .ODT, .RTF, .HTML, .TXT, .MD 100% locally in browser (0.000 ms Vercel CPU!)
      const localParsed = await parseDocumentInBrowser(file).catch(() => null);
      let parsed = localParsed && localParsed.text.trim() ? localParsed : null;

      if (!parsed) {
        const lower = file.name.toLowerCase();
        if (
          lower.endsWith('.txt') ||
          lower.endsWith('.md') ||
          lower.endsWith('.tex') ||
          lower.endsWith('.csv') ||
          lower.endsWith('.html')
        ) {
          const rawText = await file.text();
          if (rawText.trim()) {
            const wc = (rawText.match(/[\p{L}\p{N}]+/gu) || []).length;
            const fallbackType = lower.endsWith('.md')
              ? 'md'
              : lower.endsWith('.tex')
                ? 'tex'
                : lower.endsWith('.html')
                  ? 'html'
                  : 'txt';
            parsed = {
              fileName: file.name,
              fileType: fallbackType,
              byteSize: file.size,
              extractedTitle: file.name.replace(/\.[^.]+$/, ''),
              text: rawText.slice(0, 200000),
              wordCount: wc,
              estimatedPages: Math.max(1, Math.ceil(wc / 320)),
              warnings: [],
              parsedLocally: true,
            };
          }
        }
      }

      if (!parsed || !parsed.text.trim()) {
        throw new Error('Could not extract readable text from the uploaded file. Ensure PDF contains a selectable text layer.');
      }

      const seq = refSeqRef.current++;
      const newId = `upload-${seq}`;
      const newTitle = parsed.extractedTitle || file.name.replace(/\.[^.]+$/, '');
      const newAuthor = `Uploaded ${String(parsed.fileType).toUpperCase()} File`;
      setSelectedSampleId(newId);
      setTitle(newTitle);
      setAuthor(newAuthor);
      setText(parsed.text);
      setExcludedSourceIds([]);
      setSelectedSourceRank(null);
      setExtraFetchedSources([]);
      setLiveStats(null);

      // Insert Inbox item immediately without blocking main thread; useMemo audit syncs exact scores
      setUploadedInboxItems((prev) => [
        {
          id: newId,
          paperId: `CW-${2000 + seq}`,
          title: newTitle,
          author: newAuthor,
          course: `Uploaded ${String(parsed.fileType).toUpperCase()}`,
          text: parsed.text,
          simPct: 0,
          aiPct: 0,
          words: parsed.wordCount,
        },
        ...prev,
      ]);

      setUploadMeta({
        fileName: parsed.fileName,
        fileType: String(parsed.fileType).toUpperCase(),
        byteSize: parsed.byteSize,
        estimatedPages: parsed.estimatedPages,
        wordCount: parsed.wordCount,
      });
      setViewerLayer('similarity');

      // Automatically trigger zero-CPU browser-direct 19-API multi-chapter + Daftar Pustaka live scan in 2 progressive waves
      const scanGen = ++scanGenerationRef.current;
      setScanningWeb(true);
      fetchLiveSourcesDirectlyFromBrowser(parsed.text, (partial) => {
        if (scanGenerationRef.current !== scanGen || partial.sources.length === 0) return;
        setExtraFetchedSources(partial.sources);
        setLiveStats({
          totalFetched: partial.sources.length,
          apisSucceeded: partial.apisSucceeded,
          doisResolved: partial.doisResolved,
          urlsResolved: 0,
          apiProvenance: partial.apiProvenance,
          uniqueVenuesCount: partial.uniqueVenuesCount,
          uniqueVenuesSample: partial.uniqueVenuesSample,
        });
      })
        .then((direct) => {
          if (scanGenerationRef.current !== scanGen || direct.sources.length === 0) return;
          setExtraFetchedSources(direct.sources);
          setLiveStats({
            totalFetched: direct.sources.length,
            apisSucceeded: direct.apisSucceeded,
            doisResolved: direct.doisResolved,
            urlsResolved: 0,
            apiProvenance: direct.apiProvenance,
            uniqueVenuesCount: direct.uniqueVenuesCount,
            uniqueVenuesSample: direct.uniqueVenuesSample,
          });
        })
        .catch(() => {})
        .finally(() => {
          if (scanGenerationRef.current === scanGen) {
            setScanningWeb(false);
          }
        });
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Failed to parse uploaded document.'
      );
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processUploadedFile(file);
    e.target.value = '';
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processUploadedFile(file);
  };

  const handleExportDocx = () => {
    const blob = createDocxBlobInBrowser(title, author, text);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `citeward-manuscript-${audit.documentHashSha256.slice(0, 8)}.docx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddCustomSource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customText.trim()) return;
    const seq = refSeqRef.current++;
    const newSource: CorpusSource = {
      id: `custom-${seq}`,
      title: customTitle.trim() || `Reference Document #${customSources.length + 1}`,
      authors: 'User Reference Source',
      publication: 'Direct Comparison Corpus',
      year: 2026,
      url: 'https://citeward.vercel.app/studio',
      category: 'publications',
      repository: 'Custom Reference Corpus',
      text: customText.trim(),
    };
    setCustomSources((prev) => [...prev, newSource]);
    setCustomTitle('');
    setCustomText('');
    setShowCustomForm(false);
  };

  const handleUploadReferenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRefDoc(true);
    setUploadError(null);
    const seq = refSeqRef.current++;
    try {
      // Zero-Vercel-CPU local extraction only (0ms server CPU)
      const localParsed = await parseDocumentInBrowser(file).catch(() => null);
      if (localParsed && localParsed.text.trim()) {
        const refSource: CorpusSource = {
          id: `custom-file-${seq}`,
          title: customTitle.trim() || localParsed.extractedTitle || file.name,
          authors: 'Uploaded Reference File',
          publication: `${String(localParsed.fileType || 'DOC').toUpperCase()} Reference`,
          year: 2026,
          url: 'https://citeward.vercel.app/studio',
          category: 'publications',
          repository: 'User Reference File',
          text: localParsed.text,
        };
        setCustomSources((prev) => [...prev, refSource]);
        setCustomTitle('');
        setCustomText('');
        setShowCustomForm(false);
        return;
      }

      const lower = file.name.toLowerCase();
      if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.tex')) {
        const rawText = await file.text();
        if (rawText.trim()) {
          setCustomSources((prev) => [
            ...prev,
            {
              id: `custom-file-${seq}`,
              title: customTitle.trim() || file.name,
              authors: 'Uploaded Reference File',
              publication: 'TXT Reference',
              year: 2026,
              url: 'https://citeward.vercel.app/studio',
              category: 'publications',
              repository: 'User Reference File',
              text: rawText.slice(0, 120000),
            },
          ]);
          setShowCustomForm(false);
          return;
        }
      }
      throw new Error('Could not extract readable text from reference file in browser.');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to parse reference file.'
      );
    } finally {
      setUploadingRefDoc(false);
      e.target.value = '';
    }
  };

  const handleDownloadPdfReport = () => {
    const blob = generateAuditPdfBlob({
      title,
      author,
      audit,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `citeward-report-${audit.documentHashSha256.slice(0, 10)}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Build non-overlapping segments for document reader using exact raw-text alignment
  const documentSegments = useMemo(() => {
    if (!text) return [];
    if (viewerLayer === 'ai') {
      const aligned = alignSentencesToRawText(text, audit.stylometry.sentences);
      const out: Array<{
        text: string;
        type: 'plain' | 'ai';
        sentence?: SentenceStylometry;
      }> = [];
      let cursor = 0;
      for (const item of aligned) {
        if (item.start > cursor) {
          out.push({ text: text.slice(cursor, item.start), type: 'plain' });
        }
        if (item.start >= cursor && item.end <= text.length && item.end > item.start) {
          out.push({
            text: text.slice(item.start, item.end),
            type: 'ai',
            sentence: item.sentence,
          });
          cursor = item.end;
        }
      }
      if (cursor < text.length) {
        out.push({ text: text.slice(cursor), type: 'plain' });
      }
      return out;
    }

    const sorted = [...audit.activeSpans].sort(
      (a, b) => a.startChar - b.startChar || b.wordCount - a.wordCount
    );
    const merged: MatchSpan[] = [];
    for (const sp of sorted) {
      const last = merged[merged.length - 1];
      if (!last || sp.startChar >= last.endChar) {
        merged.push(sp);
      } else if (sp.wordCount > last.wordCount) {
        merged[merged.length - 1] = sp;
      }
    }

    const out: Array<{
      text: string;
      type: 'plain' | 'ai' | 'match';
      sentence?: SentenceStylometry;
      span?: MatchSpan;
    }> = [];
    let cursor = 0;
    for (const sp of merged) {
      if (sp.startChar > cursor) {
        out.push({ text: text.slice(cursor, sp.startChar), type: 'plain' });
      }
      out.push({
        text: text.slice(sp.startChar, sp.endChar),
        type: 'match',
        span: sp,
      });
      cursor = sp.endChar;
    }
    if (cursor < text.length) {
      out.push({ text: text.slice(cursor), type: 'plain' });
    }
    return out;
  }, [text, audit.activeSpans, audit.stylometry.sentences, viewerLayer]);

  const useVirtualizedBlocks = text.length > 10000;
  const documentBlocks = useMemo(() => {
    type DocSeg = {
      text: string;
      type: 'plain' | 'ai' | 'match';
      sentence?: SentenceStylometry;
      span?: MatchSpan;
    };
    const typedSegments: DocSeg[] = documentSegments;
    if (!useVirtualizedBlocks) return [typedSegments];
    const blocks: DocSeg[][] = [];
    let current: DocSeg[] = [];
    for (const seg of typedSegments) {
      if (seg.type === 'plain' && seg.text.includes('\n\n')) {
        const parts = seg.text.split(/\n{2,}/);
        for (let idx = 0; idx < parts.length; idx++) {
          if (parts[idx]) {
            current.push({ type: 'plain', text: parts[idx] });
          }
          if (idx < parts.length - 1) {
            if (current.length > 0) blocks.push(current);
            current = [];
          }
        }
      } else {
        current.push(seg);
      }
    }
    if (current.length > 0) blocks.push(current);
    return blocks;
  }, [documentSegments, useVirtualizedBlocks]);

  return (
    <section
      id="studio"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDropFile}
      className="py-5"
    >
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 space-y-4">
        {/* Clean Single-Row Studio Control Strip */}
        <div
          className={`rounded-[10px] border p-3.5 transition-colors bg-[var(--cw-raised)] shadow-[var(--cw-e1)] flex flex-wrap items-center justify-between gap-3 ${isDragOver
            ? 'border-2 border-dashed border-[var(--cw-signal)] bg-[var(--cw-signal-wash)]'
            : 'border-[var(--cw-rule-2)]'
            }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.odt,.rtf,.txt,.md,.tex,.csv,.json,.html"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingDoc}
              className="cw-btn-primary text-xs !py-2 !px-3.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {uploadingDoc ? t.studio.extractingDoc : t.studio.uploadPdfDocx}
              </span>
            </button>

            <select
              aria-label="Select calibration sample paper"
              value={currentSample ? currentSample.id : ''}
              onChange={(e) => {
                if (e.target.value) handleSelectSample(e.target.value);
              }}
              className="cw-mono text-xs px-2.5 py-2 rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] text-[var(--cw-ink)] font-medium cursor-pointer"
            >
              {!currentSample && <option value="">{t.studio.uploadedDocument}</option>}
              {allCalibrationSamples.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowInboxTable((prev) => !prev)}
              className={`cw-btn-ghost text-xs !py-2 !px-3 ${showInboxTable
                ? '!border-[var(--cw-signal)] !bg-[var(--cw-signal-wash)]'
                : ''
                }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>{t.studio.inbox} ({inboxRows.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {worldJournalsManifest && (
              <Link
                href="/benchmark#world-journals"
                title={`Global registry stored across ${worldJournalsManifest.shardCount} SHA-256 gzip shards (${worldJournalsManifest.snapshotDate})`}
                className="cw-mono text-[11px] px-2.5 py-1 rounded-[4px] bg-[var(--cw-signal-wash)] text-[var(--cw-signal-ink)] border border-[var(--cw-signal-rule)] font-semibold hover:underline"
              >
                {worldJournalsManifest.totalVenues.toLocaleString()} {t.studio.worldJournalsSuffix} ({worldJournalsManifest.coveragePercent}% GitHub)
              </Link>
            )}
            {verifiedCitedVenues.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('filters')}
                title="Cited ISSNs/venues verified against the GitHub World Journal Registry"
                className="cw-mono text-[11px] px-2.5 py-1 rounded-[4px] bg-[var(--cw-good-wash)] text-[var(--cw-good)] border border-[var(--cw-good)]/30 font-semibold cursor-pointer hover:underline"
              >
                {verifiedCitedVenues.length} {t.studio.citedVenuesSuffix}
              </button>
            )}
            {indexedRefCount > 0 && (
              <span
                title={
                  cloudMeta?.shards?.length
                    ? `${cloudMeta.shards.length} SHA-256 verified gzip shards (${cloudMeta.origin})`
                    : 'GitHub cloud corpus hydrated in Web Worker'
                }
                className="cw-mono text-[11px] px-2.5 py-1 rounded-[4px] bg-[var(--cw-corpus-wash)] text-[var(--cw-corpus-ink)] font-semibold"
              >
                {indexedRefCount.toLocaleString()} {t.studio.githubRefsLabel} ({cloudMeta?.origin || 'github-raw'}) · {cloudMeta?.verified ? 'SHA-256 OK' : 'Cloud'} · 0ms CPU
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowApiProofModal((prev) => !prev)}
              className="cw-mono text-[11px] px-2.5 py-1 rounded-[4px] bg-[var(--cw-good-wash)] text-[var(--cw-good)] border border-[var(--cw-good)]/30 font-semibold cursor-pointer hover:underline"
            >
              {liveStats && liveStats.totalFetched > 0
                ? `${liveStats.totalFetched} ${t.studio.liveSourcesLabel} (${liveStats.apisSucceeded.length}/19 ${t.studio.apisLabel})`
                : `19 ${t.studio.apisLabel} · 268K+ Open Venues`}
            </button>

            <button
              type="button"
              onClick={() => triggerLiveWebScan(false)}
              disabled={scanningWeb}
              className="cw-btn-ghost text-xs !py-2 !px-3"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningWeb ? 'animate-spin' : ''}`} />
              <span>{scanningWeb ? t.studio.scanningApis : t.studio.scanLiveApis}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdfReport}
              className="cw-btn-ghost text-xs !py-2 !px-3"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.studio.downloadPdfReport}</span>
            </button>
          </div>
        </div>

        {/* Live 19-API & Federated Journal Proof Panel */}
        {showApiProofModal && (
          <div className="rounded-[10px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] p-4 shadow-[var(--cw-e2)] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cw-rule)] pb-2.5">
              <div>
                <div className="cw-mono font-bold uppercase text-[var(--cw-ink)]">
                  Federated Open-API Journal Proof ({liveStats?.apisSucceeded.length ?? 0}/19 Responding Live · {liveStats?.uniqueVenuesCount ?? 0} Distinct Journals Returned)
                </div>
                <div className="text-[11px] text-[var(--cw-ink-3)] mt-0.5">
                  Executed directly from browser CORS connections into global &amp; Indonesian aggregators · 0.000 ms Vercel Active CPU
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowApiProofModal(false)}
                className="cw-mono text-[11px] px-2.5 py-1 rounded border border-[var(--cw-rule-2)] text-[var(--cw-ink-2)] hover:text-[var(--cw-ink)] cursor-pointer"
              >
                {t.studio.closeBtn}
              </button>
            </div>

            {liveStats?.apiProvenance && liveStats.apiProvenance.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {liveStats.apiProvenance.map((entry) => (
                  <div
                    key={entry.apiName}
                    className="p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-0.5"
                  >
                    <div className="flex items-center justify-between cw-mono text-[11px]">
                      <span className="font-bold text-[var(--cw-ink)]">{entry.apiName}</span>
                      <span className="text-[var(--cw-good)] font-semibold">
                        {entry.recordsFetched} docs · {entry.elapsedMs}ms
                      </span>
                    </div>
                    <div className="text-[10px] text-[var(--cw-ink-3)] truncate">
                      {entry.uniqueVenues} journals · {entry.federatedUniverse}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {FEDERATED_API_DIRECTORY.map((ep) => (
                  <div
                    key={ep.apiName}
                    className="p-2 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] cw-mono text-[10px]"
                  >
                    <div className="font-bold text-[var(--cw-ink)]">{ep.apiName}</div>
                    <div className="text-[var(--cw-ink-3)] truncate">{ep.federatedUniverse}</div>
                  </div>
                ))}
              </div>
            )}

            {liveStats?.uniqueVenuesSample && liveStats.uniqueVenuesSample.length > 0 && (
              <div className="pt-2 border-t border-[var(--cw-rule)] cw-mono text-[10px] text-[var(--cw-ink-2)] leading-relaxed">
                Sample live matched journals/venues: {liveStats.uniqueVenuesSample.slice(0, 10).join(' · ')}
              </div>
            )}
          </div>
        )}

        {/* Upload / Error Notices */}
        {uploadError && (
          <div className="rounded-[8px] border border-[var(--cw-bad)] bg-[var(--cw-bad-wash)] text-[var(--cw-bad)] px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-3">
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="cw-mono underline cursor-pointer"
            >
              {t.studio.dismissBtn}
            </button>
          </div>
        )}

        {uploadMeta && (
          <div className="rounded-[8px] border border-[var(--cw-corpus-rule)] bg-[var(--cw-corpus-wash)] px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--cw-corpus-ink)]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-semibold">
                [{uploadMeta.fileType}] {uploadMeta.fileName}
              </span>
              <span className="cw-mono">
                · {uploadMeta.estimatedPages} {t.studio.pagesUnit} · {uploadMeta.wordCount.toLocaleString()} {t.studio.wordsUnit}
              </span>
            </div>
            <span className="cw-mono font-semibold text-[var(--cw-ink)]">
              {stripColon(t.studio.turnitinScoreLabel)}: {audit.roundedSimilarityPercent}% ({audit.overallSimilarityPercent.toFixed(1)}% {t.studio.exactWord})
            </span>
          </div>
        )}

        {/* Collapsible Turnitin Submission Inbox */}
        {showInboxTable && (
          <div className="rounded-[10px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] shadow-[var(--cw-e2)] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--cw-rule)] bg-[var(--cw-sunken)] flex flex-wrap items-center justify-between gap-3">
              <span className="cw-mono text-xs font-bold uppercase tracking-wider text-[var(--cw-ink)]">
                {t.studio.inboxTitle} ({inboxRows.length} {t.studio.manuscriptsWord})
              </span>
              <button
                type="button"
                onClick={() => {
                  const s0 = SAMPLE_MANUSCRIPTS[0];
                  const blob = createDocxBlobInBrowser(s0.title, s0.author, s0.text);
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'citeward-sample-1-thesis.docx';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="cw-mono text-xs font-semibold text-[var(--cw-signal-ink)] hover:underline cursor-pointer"
              >
                {t.studio.downloadSampleDocx}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--cw-rule)] bg-[var(--cw-paper)] cw-mono text-[11px] uppercase text-[var(--cw-ink-3)]">
                    <th scope="col" className="py-2.5 px-3.5">
                      {t.studio.inboxColId}
                    </th>
                    <th scope="col" className="py-2.5 px-3.5">
                      {t.studio.inboxColAuthor}
                    </th>
                    <th scope="col" className="py-2.5 px-3.5">
                      {t.studio.inboxColTitle}
                    </th>
                    <th scope="col" className="py-2.5 px-3.5">
                      {t.studio.inboxColSimilarity}
                    </th>
                    <th scope="col" className="py-2.5 px-3.5">
                      {t.studio.inboxColWords}
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 text-right">
                      {t.studio.inboxColAction}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cw-rule)]">
                  {inboxRows.map((row) => {
                    const isCurrent = selectedSampleId === row.id;
                    const rowBand = getTurnitinBandStyle(row.simPct);
                    return (
                      <tr
                        key={row.id}
                        className={
                          isCurrent
                            ? 'bg-[var(--cw-signal-wash)]/60'
                            : 'hover:bg-[var(--cw-sunken)]/60'
                        }
                      >
                        <td className="py-2.5 px-3.5 cw-mono text-[11px] text-[var(--cw-ink-3)]">
                          {row.paperId}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="font-semibold text-[var(--cw-ink)]">{row.author}</div>
                          <div className="text-[11px] text-[var(--cw-ink-3)]">{row.course}</div>
                        </td>
                        <td className="py-2.5 px-3.5 font-medium text-[var(--cw-ink)] max-w-[300px] truncate">
                          {row.title}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <span
                            className={`cw-mono font-bold px-2 py-0.5 rounded border text-xs ${rowBand.badgeBg}`}
                          >
                            {Math.round(row.simPct)}% ({row.simPct.toFixed(1)}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 cw-mono text-[var(--cw-ink-2)]">
                          {row.words.toLocaleString()}w
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              scanGenerationRef.current++;
                              setScanningWeb(false);
                              setSelectedSampleId(row.id);
                              setTitle(row.title);
                              setAuthor(row.author);
                              setText(row.text);
                              setExcludedSourceIds([]);
                              setExtraFetchedSources([]);
                              setLiveStats(null);
                              setSelectedSourceRank(null);
                              setShowInboxTable(false);
                            }}
                            className="px-2.5 py-1 rounded-[5px] font-semibold text-xs cursor-pointer bg-[var(--cw-raised)] text-[var(--cw-signal-ink)] border border-[var(--cw-signal-rule)] hover:bg-[var(--cw-signal)] hover:text-white"
                          >
                            {isCurrent ? t.studio.inboxActive : t.studio.inboxOpen}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Turnitin 2-Column Document Viewer & Inspector Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Clean Paper Reader (8 cols) */}
          <div className="lg:col-span-8 cw-reveal rounded-[10px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] shadow-[var(--cw-e2)] overflow-hidden">
            <div className={`${scanningWeb ? 'cw-scan-line ' : ''}px-5 py-3 border-b border-[var(--cw-rule)] bg-[var(--cw-sunken)] flex flex-wrap items-center justify-between gap-3`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-[var(--cw-ink-3)] shrink-0" />
                <div className="min-w-0">
                  <input
                    type="text"
                    aria-label="Manuscript title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="font-semibold text-sm text-[var(--cw-ink)] bg-transparent border-b border-transparent focus:border-[var(--cw-signal)] focus:outline-none truncate max-w-[320px] sm:max-w-[440px] block"
                  />
                  <div className="cw-mono text-[11px] text-[var(--cw-ink-3)]">
                    {author} · {audit.totalWords.toLocaleString()} {t.studio.wordsUnit} · {t.studio.quotesLabel} {audit.quotedWords}w · {t.studio.referencesLabel} {audit.bibliographyWords}w
                  </div>
                </div>
              </div>

              <div className="inline-flex rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setViewerLayer('similarity');
                    setActiveTab('sources');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] cursor-pointer ${viewerLayer === 'similarity'
                    ? 'bg-[var(--cw-signal)] text-white font-semibold'
                    : 'text-[var(--cw-ink-2)]'
                    }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t.studio.layerSimilarity}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewerLayer('ai');
                    setActiveTab('ai');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] cursor-pointer ${viewerLayer === 'ai'
                    ? 'bg-[var(--cw-signal)] text-white font-semibold'
                    : 'text-[var(--cw-ink-2)]'
                    }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.studio.layerAi}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewerLayer('edit')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] cursor-pointer ${viewerLayer === 'edit'
                    ? 'bg-[var(--cw-signal)] text-white font-semibold'
                    : 'text-[var(--cw-ink-2)]'
                    }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t.studio.layerEdit}</span>
                </button>
              </div>
            </div>

            {viewerLayer === 'edit' ? (
              <div className="p-6">
                <textarea
                  aria-label="Edit manuscript text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={26}
                  placeholder={t.studio.editPlaceholder}
                  className="w-full p-4 rounded-[8px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] text-sm text-[var(--cw-ink)] leading-relaxed focus:outline-none focus:border-[var(--cw-signal)] font-sans"
                />
              </div>
            ) : (
              <div className="p-6 sm:p-10 bg-[var(--cw-paper)] min-h-[680px] text-[15px] leading-[1.85] text-[var(--cw-ink)] whitespace-pre-wrap break-words">
                {viewerLayer === 'similarity' &&
                  selectedSourceRank !== null &&
                  (() => {
                    const activeSource = audit.sources.find(
                      (s) => s.rank === selectedSourceRank
                    );
                    if (!activeSource) return null;
                    const st = SERIES_STYLES[activeSource.colorIndex] || SERIES_STYLES[1];
                    const pWords =
                      sourceViewMode === 'primary'
                        ? activeSource.primaryMatchedWords
                        : activeSource.matchedWords;
                    const pPct =
                      sourceViewMode === 'primary'
                        ? activeSource.primarySimilarityPercent
                        : activeSource.similarityPercent;
                    const formattedPct =
                      pWords === 0 ? '0%' : pPct < 1 ? '<1%' : `${Math.round(pPct)}%`;
                    const catLabel =
                      activeSource.source.category === 'internet'
                        ? t.studio.internetSources
                        : activeSource.source.category === 'student_papers'
                          ? t.studio.studentPapers
                          : t.studio.publications;
                    return (
                      <div className="mb-6 p-4 rounded-[8px] border border-[var(--cw-signal)] bg-[var(--cw-raised)] shadow-[var(--cw-e1)] whitespace-normal space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`cw-mono text-[11px] font-bold px-2 py-0.5 rounded-[4px] shrink-0 ${st.badge}`}
                            >
                              #{activeSource.rank}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--cw-ink)] leading-snug">
                                {activeSource.source.title}
                              </div>
                              <div className="cw-mono text-[11px] text-[var(--cw-ink-3)] mt-0.5">
                                {catLabel} &middot; {activeSource.source.repository} &middot;{' '}
                                {activeSource.source.year} &middot; {formattedPct} ({pWords}w)
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0 cw-mono text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setExcludedSourceIds((prev) =>
                                  prev.includes(activeSource.source.id)
                                    ? prev
                                    : [...prev, activeSource.source.id]
                                );
                                setSelectedSourceRank(null);
                              }}
                              className="font-semibold text-[var(--cw-bad)] hover:underline cursor-pointer"
                            >
                              {t.studio.excludeSource}
                            </button>
                            <a
                              href={activeSource.source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[var(--cw-signal-ink)] hover:underline"
                            >
                              <span>{t.studio.openSource}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setSelectedSourceRank(null)}
                              className="px-2 py-0.5 rounded border border-[var(--cw-rule-2)] text-[var(--cw-ink-2)] hover:text-[var(--cw-ink)] cursor-pointer"
                            >
                              {t.studio.closeBtn}
                            </button>
                          </div>
                        </div>
                        <div className="p-2.5 rounded-[5px] bg-[var(--cw-sunken)] border border-[var(--cw-rule)] text-[11px] text-[var(--cw-ink-2)] leading-relaxed">
                          {activeSource.source.text.slice(0, 320)}
                          {activeSource.source.text.length > 320 ? '...' : ''}
                        </div>
                      </div>
                    );
                  })()}

                {documentBlocks.map((block, bIdx) => (
                  <div
                    key={bIdx}
                    className={useVirtualizedBlocks ? 'mb-4' : undefined}
                    style={
                      useVirtualizedBlocks
                        ? { contentVisibility: 'auto', containIntrinsicSize: '0 96px' }
                        : undefined
                    }
                  >
                    {block.map((seg, i) => {
                      if (seg.type === 'ai' && seg.sentence) {
                        const s = seg.sentence;
                        const styleCls =
                          s.classification === 'synthetic'
                            ? 'bg-[var(--cw-corpus-wash)] text-[var(--cw-corpus-ink)] rounded-[3px] px-0.5'
                            : s.classification === 'mixed'
                              ? 'bg-[var(--cw-stylo-wash)] text-[var(--cw-stylo-ink)] rounded-[3px] px-0.5'
                              : '';
                        return (
                          <span
                            key={i}
                            title={`Sentence #${s.index} · ${s.wordCount} words · AI Probability: ${s.aiProbability}%`}
                            className={styleCls}
                          >
                            {seg.text}
                          </span>
                        );
                      }

                      if (seg.type === 'match' && seg.span) {
                        const sp = seg.span;
                        const st = SERIES_STYLES[sp.colorIndex] || SERIES_STYLES[1];
                        const isSelected = selectedSourceRank === sp.sourceRank;
                        const firstSpace = seg.text.search(/\s/);
                        const firstWord =
                          firstSpace === -1 ? seg.text : seg.text.slice(0, firstSpace);
                        const restText = firstSpace === -1 ? '' : seg.text.slice(firstSpace);
                        return (
                          <mark
                            key={i}
                            data-cw-rank={sp.sourceRank}
                            onClick={() => {
                              setActiveTab('sources');
                              setSelectedSourceRank(
                                selectedSourceRank === sp.sourceRank ? null : sp.sourceRank
                              );
                            }}
                            className={`cursor-pointer rounded-[3px] px-0.5 transition-colors ${st.wash
                              } ${st.text} ${isSelected ? 'ring-2 ring-[var(--cw-signal)]' : ''
                              }`}
                          >
                            <span className="whitespace-nowrap">
                              <sup
                                className={`cw-mono inline-flex items-center justify-center rounded-full text-[9px] font-bold px-1 min-w-[15px] h-[15px] mr-1 align-super leading-none select-none ${st.badge}`}
                              >
                                {sp.sourceRank}
                              </sup>
                              {firstWord}
                            </span>
                            {restText}
                          </mark>
                        );
                      }

                      return <React.Fragment key={i}>{seg.text}</React.Fragment>;
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT: Clean Turnitin Layer Panel (4 cols) */}
          <div className="lg:col-span-4 cw-reveal cw-d1 rounded-[10px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] shadow-[var(--cw-e2)] overflow-hidden sticky top-20">
            {/* Turnitin Dual Score Banner with Animated SVG Ring Gauges */}
            <div className="p-4 border-b border-[var(--cw-rule)] bg-[var(--cw-sunken)] grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setViewerLayer('similarity');
                  setActiveTab('sources');
                }}
                className={`cw-lift text-left p-3 rounded-[8px] border bg-[var(--cw-raised)] transition-colors cursor-pointer ${activeTab === 'sources' || activeTab === 'filters'
                  ? 'border-[var(--cw-corpus)]'
                  : 'border-[var(--cw-rule)] hover:border-[var(--cw-rule-2)]'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="cw-mono text-[10px] uppercase tracking-wider text-[var(--cw-ink-3)]">
                      {t.studio.overallSimilarity}
                    </div>
                    <div className={`cw-mono text-3xl font-bold mt-0.5 ${bandStyle.scoreText}`}>
                      {audit.roundedSimilarityPercent}%
                    </div>
                  </div>
                  <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90 shrink-0" aria-hidden="true">
                    <circle cx="22" cy="22" r="18" fill="none" stroke="var(--cw-rule)" strokeWidth="4" />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke={
                        audit.roundedSimilarityPercent === 0
                          ? '#1939B7'
                          : audit.roundedSimilarityPercent < 25
                            ? '#116B3F'
                            : audit.roundedSimilarityPercent < 50
                              ? '#9E6E00'
                              : '#B3261E'
                      }
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 18}
                      strokeDashoffset={
                        2 * Math.PI * 18 * (1 - Math.min(100, audit.roundedSimilarityPercent) / 100)
                      }
                      className="cw-gauge-arc"
                    />
                  </svg>
                </div>
                <div className="cw-mono text-[10px] text-[var(--cw-ink-3)] mt-1.5 truncate">
                  {audit.matchedWords}/{audit.evaluableWords}w · {audit.overallSimilarityPercent.toFixed(1)}% {t.studio.exactWord}{(exclusions.excludeQuotes || exclusions.excludeBibliography) && audit.rawSimilarityPercent !== audit.overallSimilarityPercent ? ` · Raw ${audit.rawSimilarityPercent.toFixed(1)}%` : ''}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewerLayer('ai');
                  setActiveTab('ai');
                }}
                className={`cw-lift text-left p-3 rounded-[8px] border bg-[var(--cw-raised)] transition-colors cursor-pointer ${activeTab === 'ai'
                  ? 'border-[var(--cw-stylo)]'
                  : 'border-[var(--cw-rule)] hover:border-[var(--cw-rule-2)]'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="cw-mono text-[10px] uppercase tracking-wider text-[var(--cw-ink-3)]">
                      {t.studio.aiWritingIndicator}
                    </div>
                    <div className="cw-mono text-3xl font-bold mt-0.5 text-[var(--cw-corpus-ink)]">
                      {Math.round(audit.stylometry.overallAiPercent)}%
                    </div>
                  </div>
                  <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90 shrink-0" aria-hidden="true">
                    <circle cx="22" cy="22" r="18" fill="none" stroke="var(--cw-rule)" strokeWidth="4" />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke={
                        audit.stylometry.overallAiPercent >= 60
                          ? '#A80C60'
                          : audit.stylometry.overallAiPercent >= 25
                            ? '#027A94'
                            : '#116B3F'
                      }
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 18}
                      strokeDashoffset={
                        2 * Math.PI * 18 * (1 - Math.min(100, audit.stylometry.overallAiPercent) / 100)
                      }
                      className="cw-gauge-arc"
                    />
                  </svg>
                </div>
                <div className="cw-mono text-[10px] text-[var(--cw-ink-3)] mt-1.5 truncate">
                  Est. {audit.stylometry.overallAiPercent.toFixed(1)}% · {audit.stylometry.qualifyingAiWords}w {t.studio.proseSuffix}
                </div>
              </button>
            </div>

            {/* 3 Clean Turnitin Tabs */}
            <div
              role="tablist"
              aria-label="Turnitin inspector tabs"
              className="grid grid-cols-3 border-b border-[var(--cw-rule)] bg-[var(--cw-paper)] text-xs font-semibold"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'sources'}
                onClick={() => setActiveTab('sources')}
                className={`py-2.5 px-2 border-b-2 cursor-pointer transition-colors ${activeTab === 'sources'
                  ? 'border-[#B3261E] text-[#B3261E] bg-[var(--cw-raised)]'
                  : 'border-transparent text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)]'
                  }`}
              >
                {t.studio.tabSources} ({audit.sources.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'filters'}
                onClick={() => setActiveTab('filters')}
                className={`py-2.5 px-2 border-b-2 cursor-pointer transition-colors ${activeTab === 'filters'
                  ? 'border-[#B3261E] text-[#B3261E] bg-[var(--cw-raised)]'
                  : 'border-transparent text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)]'
                  }`}
              >
                {t.studio.tabFilters}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'ai'}
                onClick={() => setActiveTab('ai')}
                className={`py-2.5 px-2 border-b-2 cursor-pointer transition-colors ${activeTab === 'ai'
                  ? 'border-[var(--cw-corpus)] text-[var(--cw-corpus-ink)] bg-[var(--cw-raised)]'
                  : 'border-transparent text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)]'
                  }`}
              >
                {t.studio.tabAi}
              </button>
            </div>

            {/* TAB 1: MATCH OVERVIEW (SOURCES) */}
            {activeTab === 'sources' && (
              <div className="p-4 space-y-3.5 max-h-[580px] overflow-y-auto">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-[6px] bg-[var(--cw-sunken)] border border-[var(--cw-rule)]">
                    <div className="cw-mono text-sm font-bold text-[var(--cw-ink)]">
                      {audit.internetPercent.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[var(--cw-ink-3)]">{t.studio.internetSources}</div>
                  </div>
                  <div className="p-2 rounded-[6px] bg-[var(--cw-sunken)] border border-[var(--cw-rule)]">
                    <div className="cw-mono text-sm font-bold text-[var(--cw-ink)]">
                      {audit.publicationsPercent.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[var(--cw-ink-3)]">{t.studio.publications}</div>
                  </div>
                  <div className="p-2 rounded-[6px] bg-[var(--cw-sunken)] border border-[var(--cw-rule)]">
                    <div className="cw-mono text-sm font-bold text-[var(--cw-ink)]">
                      {audit.studentPapersPercent.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[var(--cw-ink-3)]">{t.studio.studentPapers}</div>
                  </div>
                </div>

                {/* Quick Turnitin Filter Presets */}
                <div className="flex flex-wrap items-center gap-1.5 cw-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      setExclusions((prev) => ({
                        ...prev,
                        excludeQuotes: false,
                        excludeBibliography: false,
                        minWordMatch: 8,
                        minPercentMatch: 0,
                      }))
                    }
                    className={`px-2 py-1 rounded-[4px] border cursor-pointer transition-colors ${!exclusions.excludeQuotes &&
                      !exclusions.excludeBibliography &&
                      (exclusions.minPercentMatch ?? 0) === 0
                      ? 'border-[var(--cw-signal)] bg-[var(--cw-signal-wash)] text-[var(--cw-signal-ink)] font-semibold'
                      : 'border-[var(--cw-rule)] bg-[var(--cw-paper)] text-[var(--cw-ink-2)] hover:border-[var(--cw-rule-2)]'
                      }`}
                  >
                    {t.studio.presetRaw} ({audit.rawSimilarityPercent.toFixed(1)}%)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExclusions((prev) => ({
                        ...prev,
                        excludeQuotes: true,
                        excludeBibliography: true,
                        minWordMatch: 8,
                        minPercentMatch: 0,
                      }))
                    }
                    className={`px-2 py-1 rounded-[4px] border cursor-pointer transition-colors ${exclusions.excludeQuotes &&
                      exclusions.excludeBibliography &&
                      (exclusions.minPercentMatch ?? 0) === 0
                      ? 'border-[var(--cw-signal)] bg-[var(--cw-signal-wash)] text-[var(--cw-signal-ink)] font-semibold'
                      : 'border-[var(--cw-rule)] bg-[var(--cw-paper)] text-[var(--cw-ink-2)] hover:border-[var(--cw-rule-2)]'
                      }`}
                  >
                    {t.studio.presetExcludeQuotesBib}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExclusions((prev) => ({
                        ...prev,
                        excludeQuotes: true,
                        excludeBibliography: true,
                        minWordMatch: 8,
                        minPercentMatch: 1,
                      }))
                    }
                    className={`px-2 py-1 rounded-[4px] border cursor-pointer transition-colors ${exclusions.excludeQuotes &&
                      exclusions.excludeBibliography &&
                      (exclusions.minPercentMatch ?? 0) === 1
                      ? 'border-[var(--cw-signal)] bg-[var(--cw-signal-wash)] text-[var(--cw-signal-ink)] font-semibold'
                      : 'border-[var(--cw-rule)] bg-[var(--cw-paper)] text-[var(--cw-ink-2)] hover:border-[var(--cw-rule-2)]'
                      }`}
                  >
                    {t.studio.presetExcludeSub1}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Turnitin source view mode"
                    className="inline-flex rounded-[4px] border border-[var(--cw-rule)] bg-[var(--cw-sunken)] p-0.5 cw-mono text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => setSourceViewMode('primary')}
                      className={`px-2 py-0.5 rounded-[3px] cursor-pointer ${sourceViewMode === 'primary'
                        ? 'bg-[var(--cw-raised)] text-[var(--cw-ink)] font-semibold'
                        : 'text-[var(--cw-ink-3)]'
                        }`}
                    >
                      {t.studio.primarySourcesBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceViewMode('all')}
                      className={`px-2 py-0.5 rounded-[3px] cursor-pointer ${sourceViewMode === 'all'
                        ? 'bg-[var(--cw-raised)] text-[var(--cw-ink)] font-semibold'
                        : 'text-[var(--cw-ink-3)]'
                        }`}
                    >
                      {t.studio.allSourcesBtn}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {excludedSourceIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExcludedSourceIds([])}
                        className="cw-mono text-[11px] font-semibold text-[var(--cw-bad)] hover:underline cursor-pointer"
                      >
                        {t.studio.restoreBtn} ({excludedSourceIds.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCustomForm((s) => !s)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cw-signal-ink)] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.studio.compareFileText}</span>
                    </button>
                  </div>
                </div>

                {showCustomForm && (
                  <form
                    onSubmit={handleAddCustomSource}
                    className="p-3 rounded-[8px] border border-[var(--cw-signal-rule)] bg-[var(--cw-signal-wash)] space-y-2"
                  >
                    <div className="text-xs font-semibold text-[var(--cw-ink)]">
                      {t.studio.addRefTitle}
                    </div>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder={t.studio.sourceTitlePlaceholder}
                      className="w-full px-2.5 py-1.5 rounded-[4px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] text-xs text-[var(--cw-ink)]"
                    />
                    <textarea
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      rows={3}
                      placeholder={t.studio.customSourcePlaceholder}
                      className="w-full p-2 rounded-[4px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] text-xs text-[var(--cw-ink)]"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="submit" className="cw-btn-primary text-xs !py-1.5 !px-3">
                        {t.studio.addTextBtn}
                      </button>
                      <input
                        ref={refFileInputRef}
                        type="file"
                        accept=".pdf,.docx,.odt,.rtf,.txt,.md,.tex"
                        onChange={handleUploadReferenceFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => refFileInputRef.current?.click()}
                        disabled={uploadingRefDoc}
                        className="cw-btn-ghost text-xs !py-1.5 !px-3"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingRefDoc ? t.studio.parsingBtn : t.studio.uploadRefBtn}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {audit.sources.length === 0 ? (
                  <div className="p-5 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-sunken)] text-center space-y-1.5">
                    <div className="font-semibold text-sm text-[var(--cw-ink)]">
                      {t.studio.noMatchesTitle}
                    </div>
                    <p className="text-xs text-[var(--cw-ink-3)] leading-relaxed">
                      {t.studio.noMatchesDesc}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {audit.sources.map((item) => {
                      const st = SERIES_STYLES[item.colorIndex] || SERIES_STYLES[1];
                      const expanded = selectedSourceRank === item.rank;
                      const displayPct =
                        sourceViewMode === 'primary'
                          ? item.primarySimilarityPercent
                          : item.similarityPercent;
                      const displayWords =
                        sourceViewMode === 'primary'
                          ? item.primaryMatchedWords
                          : item.matchedWords;
                      const formattedSourcePct =
                        displayWords === 0
                          ? '0%'
                          : displayPct < 1
                            ? '<1%'
                            : `${Math.round(displayPct)}%`;

                      return (
                        <div
                          key={item.source.id}
                          className={`rounded-[8px] border transition-colors ${expanded
                            ? 'border-[var(--cw-signal)] bg-[var(--cw-sunken)]'
                            : 'border-[var(--cw-rule)] bg-[var(--cw-paper)]'
                            }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              const next = expanded ? null : item.rank;
                              setSelectedSourceRank(next);
                              if (next !== null) {
                                setViewerLayer('similarity');
                                setTimeout(() => {
                                  document
                                    .querySelector(`[data-cw-rank="${next}"]`)
                                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                }, 40);
                              }
                            }}
                            aria-expanded={expanded}
                            className="w-full text-left p-3 flex items-start justify-between gap-2.5 cursor-pointer"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`cw-mono text-[11px] font-bold px-2 py-0.5 rounded-[4px] shrink-0 ${st.badge}`}
                              >
                                {item.rank}
                              </span>
                              <div className="min-w-0">
                                <div className="font-semibold text-xs text-[var(--cw-ink)] leading-snug line-clamp-2">
                                  {item.source.title}
                                </div>
                                <div className="text-[11px] text-[var(--cw-ink-3)] mt-0.5 truncate">
                                  {item.source.repository} · {item.source.year}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="cw-mono text-sm font-bold text-[var(--cw-ink)]">
                                {formattedSourcePct}
                              </div>
                              <div className="cw-mono text-[10px] text-[var(--cw-ink-3)]">
                                {displayWords}w ({displayPct}%)
                              </div>
                            </div>
                          </button>

                          {expanded && (
                            <div className="px-3 pb-3 pt-2 border-t border-[var(--cw-rule)] space-y-2 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExcludedSourceIds((prev) =>
                                      prev.includes(item.source.id)
                                        ? prev
                                        : [...prev, item.source.id]
                                    );
                                    setSelectedSourceRank(null);
                                  }}
                                  className="cw-mono text-[11px] font-semibold text-[var(--cw-bad)] hover:underline cursor-pointer"
                                >
                                  {t.studio.excludeSource}
                                </button>
                                <a
                                  href={item.source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--cw-signal-ink)] hover:underline"
                                >
                                  <span>{t.studio.openSource}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              <div className="p-2.5 rounded-[5px] bg-[var(--cw-raised)] border border-[var(--cw-rule)] text-[var(--cw-ink-2)] text-[11px] leading-relaxed max-h-[140px] overflow-y-auto">
                                {item.source.text}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: TURNITIN FILTERS & MATHEMATICAL PROOF */}
            {activeTab === 'filters' && (
              <div className="p-4 space-y-4 text-xs">
                <div className="space-y-3">
                  <div className="cw-mono text-[11px] uppercase tracking-wider font-semibold text-[var(--cw-ink-3)]">
                    {t.studio.filtersTitle}
                  </div>

                  <label className="flex items-center justify-between p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] cursor-pointer">
                    <span className="flex items-center gap-2 font-medium text-[var(--cw-ink)]">
                      <input
                        type="checkbox"
                        checked={exclusions.excludeQuotes}
                        onChange={(e) =>
                          setExclusions((prev) => ({
                            ...prev,
                            excludeQuotes: e.target.checked,
                          }))
                        }
                        className="rounded accent-[var(--cw-signal)]"
                      />
                      <span>{t.studio.excludeQuotesCheck}</span>
                    </span>
                    <span className="cw-mono text-[11px] text-[var(--cw-ink-3)]">
                      {audit.quotedWords}w
                    </span>
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] cursor-pointer">
                    <span className="flex items-center gap-2 font-medium text-[var(--cw-ink)]">
                      <input
                        type="checkbox"
                        checked={exclusions.excludeBibliography}
                        onChange={(e) =>
                          setExclusions((prev) => ({
                            ...prev,
                            excludeBibliography: e.target.checked,
                          }))
                        }
                        className="rounded accent-[var(--cw-signal)]"
                      />
                      <span>{t.studio.excludeBibCheck}</span>
                    </span>
                    <span className="cw-mono text-[11px] text-[var(--cw-ink-3)]">
                      {audit.bibliographyWords}w
                    </span>
                  </label>

                  <div className="p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-2">
                    <div className="font-medium text-[var(--cw-ink)]">
                      {t.studio.smallSourcesTitle}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--cw-ink-3)] block">
                          {t.studio.wordThreshold}
                        </span>
                        <select
                          aria-label="Minimum matched words"
                          value={exclusions.minWordMatch}
                          onChange={(e) =>
                            setExclusions((prev) => ({
                              ...prev,
                              minWordMatch: Number(e.target.value),
                            }))
                          }
                          className="w-full cw-mono text-xs px-2 py-1.5 rounded-[4px] border border-[var(--cw-rule-2)] bg-[var(--cw-sunken)] text-[var(--cw-ink)]"
                        >
                          <option value={0}>Off (3+ words)</option>
                          <option value={5}>5 {t.studio.wordsUnit}</option>
                          <option value={8}>8 {t.studio.wordsUnit} (Standard)</option>
                          <option value={12}>12 {t.studio.wordsUnit}</option>
                          <option value={20}>20 {t.studio.wordsUnit}</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--cw-ink-3)] block">
                          {t.studio.sourcePctThreshold}
                        </span>
                        <select
                          aria-label="Minimum source percentage"
                          value={exclusions.minPercentMatch ?? 0}
                          onChange={(e) =>
                            setExclusions((prev) => ({
                              ...prev,
                              minPercentMatch: Number(e.target.value),
                            }))
                          }
                          className="w-full cw-mono text-xs px-2 py-1.5 rounded-[4px] border border-[var(--cw-rule-2)] bg-[var(--cw-sunken)] text-[var(--cw-ink)]"
                        >
                          <option value={0}>0% (Off)</option>
                          <option value={1}>1%</option>
                          <option value={2}>2%</option>
                          <option value={3}>3%</option>
                          <option value={5}>5%</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  <label className="block p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-1">
                    <span className="font-medium text-[var(--cw-ink)] block">
                      {t.studio.denomModeLabel}
                    </span>
                    <select
                      aria-label="Denominator calculation rule"
                      value={exclusions.denominatorMode ?? 'total'}
                      onChange={(e) =>
                        setExclusions((prev) => ({
                          ...prev,
                          denominatorMode: e.target.value as 'total' | 'evaluable',
                        }))
                      }
                      className="w-full cw-mono text-xs px-2 py-1.5 rounded-[4px] border border-[var(--cw-rule-2)] bg-[var(--cw-sunken)] text-[var(--cw-ink)]"
                    >
                      <option value="total">{t.studio.denomStandard}</option>
                      <option value="evaluable">{t.studio.denomEvaluable}</option>
                    </select>
                  </label>
                </div>

                {/* Live Turnitin Arithmetic Proof Ledger */}
                <div className="p-3.5 rounded-[8px] border border-[var(--cw-rule-2)] bg-[var(--cw-sunken)] space-y-1.5 cw-mono text-[11px]">
                  <div className="font-bold uppercase text-[var(--cw-ink)] mb-1">
                    {t.studio.proofLedgerTitle}
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>{stripColon(t.studio.submissionIdLabel)}:</span>
                    <span className="font-semibold text-[var(--cw-ink)]">
                      trn:oid:::citeward:{audit.documentHashSha256.slice(0, 10)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>{stripColon(t.studio.matchedWordsLabel)}:</span>
                    <span className="font-bold text-[var(--cw-ink)]">{audit.matchedWords}</span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>{stripColon(t.studio.denomWordsLabel)}:</span>
                    <span className="font-bold text-[var(--cw-ink)]">{audit.evaluableWords}</span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>{stripColon(t.studio.ratioLabel)}:</span>
                    <span className="font-bold text-[var(--cw-corpus-ink)]">
                      {audit.overallSimilarityPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>{stripColon(t.studio.rawUnfilteredLabel)}:</span>
                    <span className="font-semibold text-[var(--cw-ink)]">
                      {audit.rawSimilarityPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)] border-t border-[var(--cw-rule)] pt-1.5">
                    <span>{stripColon(t.studio.integerRoundingLabel)}:</span>
                    <span className="font-bold text-[var(--cw-ink)]">
                      {audit.roundedSimilarityPercent}%
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>Winnowing (k=15, w=10):</span>
                    <span className="font-semibold text-[var(--cw-ink)]">
                      {audit.fingerprintCount.toLocaleString()} hashes
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-ink-2)]">
                    <span>Web Worker Compute:</span>
                    <span className="font-semibold text-[var(--cw-good)]">
                      {workerComputeMs !== null ? `${workerComputeMs}ms` : '<5ms'} · {indexedRefCount.toLocaleString()} refs
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--cw-good)] font-semibold">
                    <span>Vercel Server CPU:</span>
                    <span>0.000 ms (Static CDN)</span>
                  </div>
                  {benchmarkCalibration && (
                    <div className="flex justify-between text-[var(--cw-good)] font-bold pt-1">
                      <span>{stripColon(t.studio.deltaLabel)}:</span>
                      <span>{benchmarkCalibration.delta}%</span>
                    </div>
                  )}
                </div>

                {/* Turnitin Document Integrity Flags */}
                <div
                  className={`p-3 rounded-[8px] border cw-mono text-[11px] flex items-center justify-between ${manipFlags.homoglyphCount > 0 || manipFlags.zeroWidthCount > 0
                    ? 'border-[var(--cw-bad)] bg-[var(--cw-bad-wash)] text-[var(--cw-bad)] font-semibold'
                    : 'border-[var(--cw-rule)] bg-[var(--cw-paper)] text-[var(--cw-ink-2)]'
                    }`}
                >
                  <span>{stripColon(t.studio.charFlagsLabel)}:</span>
                  <span>
                    {manipFlags.homoglyphCount + manipFlags.zeroWidthCount === 0
                      ? t.studio.charFlagsClean
                      : `${manipFlags.homoglyphCount} Homoglyphs · ${manipFlags.zeroWidthCount} Zero-Width`}
                  </span>
                </div>

                {/* Layer 1 GitHub Worldwide Journal & Seminar Citation Verification */}
                <div className="p-3.5 rounded-[8px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="cw-mono text-[11px] font-bold uppercase text-[var(--cw-ink-2)]">
                      {t.studio.layer1VenuesTitle} ({verifiedCitedVenues.length})
                    </span>
                    {worldJournalsManifest && loadedVenueCount < worldJournalsManifest.totalVenues && (
                      <button
                        type="button"
                        disabled={loadingAllVenues}
                        onClick={handleLoadAllWorldVenues}
                        className="cw-mono text-[10px] font-semibold text-[var(--cw-signal-ink)] hover:underline cursor-pointer"
                      >
                        {loadingAllVenues
                          ? '...'
                          : `${t.studio.verifyAllBtn} ${worldJournalsManifest.totalVenues.toLocaleString()}`}
                      </button>
                    )}
                  </div>
                  {verifiedCitedVenues.length === 0 ? (
                    <div className="text-[11px] text-[var(--cw-ink-3)]">
                      {loadedVenueCount.toLocaleString()} {t.studio.worldJournalsSuffix}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                      {verifiedCitedVenues.map((m) => (
                        <div
                          key={m.venue.id}
                          className="p-2 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-raised)] text-[11px] space-y-0.5"
                        >
                          <div className="font-semibold text-[var(--cw-ink)] flex items-center justify-between gap-2">
                            <span className="truncate">{m.venue.displayName}</span>
                            <span className="cw-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--cw-good-wash)] text-[var(--cw-good)] shrink-0">
                              {m.matchReason === 'issn' ? `ISSN ${m.venue.issnL}` : m.venue.type.toUpperCase()}
                            </span>
                          </div>
                          <div className="cw-mono text-[10px] text-[var(--cw-ink-3)] truncate">
                            {m.venue.publisher || 'Academic Publisher'}
                            {m.venue.country ? ` · ${m.venue.country}` : ''} &middot;{' '}
                            {m.venue.worksCount.toLocaleString()} works
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {worldJournalsManifest?.regionalCoverage && (
                    <div className="pt-2 border-t border-[var(--cw-rule)] cw-mono text-[10px] text-[var(--cw-ink-3)] leading-relaxed">
                      {t.studio.indexedRegionsLabel}:{' '}
                      {(['europe', 'indonesia', 'unitedStates', 'india', 'china', 'bangladesh'] as const)
                        .map((k) => {
                          const r = worldJournalsManifest.regionalCoverage?.[k];
                          return r ? `${r.label} ${r.venues.toLocaleString()}` : null;
                        })
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: AI WRITING BREAKDOWN */}
            {activeTab === 'ai' && (
              <div className="p-4 space-y-3.5 max-h-[580px] overflow-y-auto text-xs">
                <div className="p-3 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-sunken)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="cw-mono font-bold uppercase text-[11px] text-[var(--cw-ink-2)]">
                      {t.studio.aiChannelsTitle}
                    </span>
                    <span className="cw-mono font-bold text-[var(--cw-corpus-ink)]">
                      {stripColon(t.studio.indicatorLabel)}: {Math.round(audit.stylometry.overallAiPercent)}%
                    </span>
                  </div>

                  {/* 1-Click Live AI Detection Calibration Tests */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['idAi', 'Test AI Indonesia (~98%)'],
                        ['enAi', 'Test AI English (~98%)'],
                        ['humanEmpirical', 'Test Human (~2%)'],
                      ] as const
                    ).map(([presetKey, label]) => (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() => {
                          const p = AI_PROOF_PRESETS[presetKey];
                          scanGenerationRef.current++;
                          setScanningWeb(false);
                          setSelectedSampleId(p.id);
                          setTitle(p.title);
                          setAuthor(p.author);
                          setText(p.text);
                          setViewerLayer('ai');
                          setActiveTab('ai');
                        }}
                        className="cw-mono text-[10px] px-2 py-1 rounded border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] text-[var(--cw-ink-2)] hover:border-[var(--cw-signal)] hover:text-[var(--cw-signal-ink)] cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded bg-[var(--cw-raised)] border-l-4 border-[var(--cw-corpus)] border border-[var(--cw-rule)]">
                      <div className="text-[11px] text-[var(--cw-ink-3)]">
                        {t.studio.aiGenOnly}
                      </div>
                      <div className="cw-mono text-base font-bold text-[var(--cw-corpus-ink)] mt-0.5">
                        {aiBreakdown.aiGeneratedOnlyPct}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-[var(--cw-raised)] border-l-4 border-[var(--cw-stylo)] border border-[var(--cw-rule)]">
                      <div className="text-[11px] text-[var(--cw-ink-3)]">
                        {t.studio.aiParaphrased}
                      </div>
                      <div className="cw-mono text-base font-bold text-[var(--cw-stylo-ink)] mt-0.5">
                        {aiBreakdown.aiParaphrasedPct}%
                      </div>
                    </div>
                  </div>

                  {audit.stylometry.forensicSignals && (
                    <div className="pt-2 border-t border-[var(--cw-rule)] space-y-1.5 cw-mono text-[11px]">
                      <div className="flex justify-between text-[var(--cw-ink-2)]">
                        <span>{stripColon(t.studio.detectedProfileLabel)}:</span>
                        <span className="font-bold text-[var(--cw-stylo-ink)]">
                          {audit.stylometry.forensicSignals.detectedProfile.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="flex justify-between text-[var(--cw-ink-2)]">
                        <span>Staccato &le;5w Sentences:</span>
                        <span className="font-semibold text-[var(--cw-ink)]">
                          {Math.round(audit.stylometry.forensicSignals.staccatoFragmentRatio * 100)}%
                        </span>
                      </div>
                      <div className="flex justify-between text-[var(--cw-ink-2)]">
                        <span>Micro-Paragraph (&le;24w):</span>
                        <span className="font-semibold text-[var(--cw-ink)]">
                          {Math.round(audit.stylometry.forensicSignals.microParagraphRatio * 100)}%
                        </span>
                      </div>
                      <div className="flex justify-between text-[var(--cw-ink-2)]">
                        <span>Lexical Echo / MATTR-50:</span>
                        <span className="font-semibold text-[var(--cw-ink)]">
                          {Math.round(audit.stylometry.forensicSignals.lexicalEchoRatio * 100)}% · {audit.stylometry.mattr50}
                        </span>
                      </div>
                      {audit.stylometry.forensicSignals.macroChunkStability > 0 && (
                        <div className="flex justify-between text-[var(--cw-ink-2)]">
                          <span>Macro Chunk Uniformity:</span>
                          <span className="font-semibold text-[var(--cw-ink)]">
                            {audit.stylometry.forensicSignals.macroChunkStability}%
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--cw-ink)]">
                      {audit.stylometry.verdictLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerLiveWebScan(true)}
                      disabled={loadingCritique}
                      className="cw-mono text-[11px] text-[var(--cw-signal-ink)] hover:underline cursor-pointer"
                    >
                      {loadingCritique ? t.studio.analyzingBtn : t.studio.refreshCritique}
                    </button>
                  </div>
                  <p className="text-[var(--cw-ink-2)] leading-relaxed">
                    {editorialCritique || audit.stylometry.verdictSummary}
                  </p>
                </div>

                <Link href="/paraphrase" className="cw-btn-primary text-xs w-full">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.studio.openParaphraseBtn}</span>
                </Link>

                <div className="space-y-2">
                  {audit.stylometry.sentences.slice(0, 14).map((s) => (
                    <div
                      key={s.index}
                      className="p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-1"
                    >
                      <div className="flex items-center justify-between cw-mono text-[11px]">
                        <span className="text-[var(--cw-ink-3)]">
                          Sentence #{s.index} · {s.wordCount}w
                        </span>
                        <span className="font-semibold text-[var(--cw-ink)]">
                          {s.classification.toUpperCase()} ({s.aiProbability}%)
                        </span>
                      </div>
                      <p className="text-[var(--cw-ink)] line-clamp-2">{s.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quiet Utility Footer inside Studio Sidebar */}
            <div className="px-4 py-2.5 border-t border-[var(--cw-rule)] bg-[var(--cw-sunken)] flex items-center justify-between gap-2 text-[11px] cw-mono">
              <button
                type="button"
                onClick={handleExportDocx}
                className="text-[var(--cw-ink-2)] hover:text-[var(--cw-ink)] hover:underline cursor-pointer"
              >
                {t.studio.exportDocx}
              </button>
              <Link
                href="/verify"
                className="inline-flex items-center gap-1 text-[var(--cw-signal-ink)] hover:underline"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>{t.studio.timestampReceipt}</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
