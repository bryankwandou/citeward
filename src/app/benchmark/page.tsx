'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  ExternalLink,
  FileText,
  Globe2,
  RefreshCw,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import benchmarkReportJson from '@/data/head-to-head-20-samples-report.json';
import { CorpusSource, GLOBAL_TURNITIN_CORPUS_500 } from '@/lib/corpus';
import {
  CloudHydrationResult,
  ShardVerificationResult,
  WorldJournalVenue,
  WorldJournalsHydrationResult,
  WorldJournalsManifest,
  loadVerifiedShardedCloudCorpus,
  loadVerifiedWorldJournalsManifest,
  loadVerifiedWorldJournalsShards,
} from '@/lib/cloud-corpus-loader';
import { HeadToHeadBenchmarkSuiteReport } from '@/lib/head-to-head-benchmark';
import { SKRIPSI_100_METADATA } from '@/lib/skripsi-100-halaman';
import { FingerprintConstellationCanvas } from '@/components/FingerprintConstellationCanvas';
import { useI18n } from '@/lib/i18n';

const REPORT = benchmarkReportJson as HeadToHeadBenchmarkSuiteReport;

const SIX_FIXES = [
  {
    id: 'Defect #1',
    title: 'Partial-Quote Sub-Span Leak',
    legacyError:
      'Legacy v1.4 subtracted quoted words without checking if remaining unquoted prefix/suffix words met minWordMatch=8 (e.g. 5 unquoted words leaked 10.9% on Sample 09).',
    v20Fix:
      'Splits matched runs along quote and bibliography boundaries first, dropping any unexcluded sub-run shorter than minWordMatch.',
  },
  {
    id: 'Defect #2',
    title: 'Colinear Synonym Patchwriting Blindness',
    legacyError:
      'Legacy v1.4 only indexed exact 3-word shingles. Swapping every 3rd word broke trigrams and under-scored Sample 07 by 27.1% and Sample 08 by 14.3%.',
    v20Fix:
      'Indexes source-position-bounded 2-grams alongside 3-grams and chains colinear intra-sentence anchors across 1-to-2 word synonym gaps.',
  },
  {
    id: 'Defect #3',
    title: 'Bibliography Offset Floor & Post-Bibliography Lampiran',
    legacyError:
      'Legacy v1.4 required Daftar Pustaka after 45% offset and never stopped excluding at Lampiran/Appendix (errors of 12.4% on Sample 11 and 12.1% on Sample 12).',
    v20Fix:
      'Scans standalone bibliography headings across the whole document (filtering TOC dot-leaders) and terminates exclusion at Lampiran / Appendix headings.',
  },
  {
    id: 'Defect #4',
    title: 'Mixed Curly/Straight Quotes & Indented Block Quotes',
    legacyError:
      'Legacy v1.4 missed mixed Word/PDF quotes (“...") and APA 4-space indented blockquotes, causing a 75.2% false match on Sample 10.',
    v20Fix:
      'Unified mixed double-quote character class and added multi-line indented block quotation detection.',
  },
  {
    id: 'Defect #5',
    title: 'Primary Source Subsumption in Match Overview',
    legacyError:
      'Legacy v1.4 sorted sources statically by raw matched words, placing a 0-word primary mirror source at Rank #2 ahead of a 30-word primary source on Sample 13.',
    v20Fix:
      'Implemented Greedy Maximum Set-Cover Primary Source ordering so positive primary contributors always rank ahead of subsumed mirrors.',
  },
  {
    id: 'Defect #6',
    title: '100-Page Thesis x 200-Reference Scaling Bottleneck',
    legacyError:
      'Recomputing Winnowing fingerprints, MinHash signatures, and O(N*W) MATTR-50 inside the 200-source loop caused multi-second stalls on 30,595-word theses.',
    v20Fix:
      'Precomputes document trigrams, bigrams, fingerprints, and MinHash once, caches source shingle indices, and computes MATTR-50 in O(N) sliding-window time.',
  },
];

export default function BenchmarkPage() {
  const { t } = useI18n();
  const [channelFilter, setChannelFilter] = useState<
    'all' | 'publications' | 'internet' | 'student_papers'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCorpus, setActiveCorpus] = useState<CorpusSource[]>(GLOBAL_TURNITIN_CORPUS_500);
  const [cloudResult, setCloudResult] = useState<CloudHydrationResult | null>(null);

  const [journalsManifest, setJournalsManifest] = useState<WorldJournalsManifest | null>(null);
  const [journalsResult, setJournalsResult] = useState<WorldJournalsHydrationResult | null>(null);
  const [journalVenues, setJournalVenues] = useState<WorldJournalVenue[]>([]);
  const [venueFilter, setVenueFilter] = useState<
    'all' | 'journal' | 'conference' | 'repository' | 'doaj'
  >('all');
  const [venueQuery, setVenueQuery] = useState('');

  const [verifyingGitHub, setVerifyingGitHub] = useState<boolean>(false);
  const [loadingAllJournalShards, setLoadingAllJournalShards] = useState<boolean>(false);

  const hydrateInitialLayers = async () => {
    const [corpusRes, manifestRes, firstJournalShard] = await Promise.all([
      loadVerifiedShardedCloudCorpus({ preferGitHubRaw: true }),
      loadVerifiedWorldJournalsManifest({ preferGitHubRaw: true }),
      loadVerifiedWorldJournalsShards({ preferGitHubRaw: true, maxShards: 1 }),
    ]);

    if (corpusRes.sources.length > 0) {
      setActiveCorpus(corpusRes.sources);
      setCloudResult(corpusRes);
    }
    if (firstJournalShard.manifest) {
      setJournalsManifest(firstJournalShard.manifest);
      setJournalsResult(firstJournalShard);
      setJournalVenues(firstJournalShard.venues);
    } else if (manifestRes.manifest) {
      setJournalsManifest(manifestRes.manifest);
    }
  };

  const runDirectGitHubVerification = async (
    preferGitHubRaw: boolean,
    forceRefresh: boolean,
    verifyAllJournalShards: boolean
  ) => {
    setVerifyingGitHub(true);
    if (verifyAllJournalShards) setLoadingAllJournalShards(true);
    try {
      const [corpusRes, journalsRes] = await Promise.all([
        loadVerifiedShardedCloudCorpus({
          preferGitHubRaw,
          forceRefresh,
          onShardLoaded: (partial) => setCloudResult(partial),
        }),
        loadVerifiedWorldJournalsShards({
          preferGitHubRaw,
          forceRefresh,
          maxShards: verifyAllJournalShards ? undefined : 1,
          onShardLoaded: (partial) => {
            setJournalsResult(partial);
            setJournalVenues(partial.venues);
          },
        }),
      ]);

      if (corpusRes.sources.length > 0) {
        setActiveCorpus(corpusRes.sources);
        setCloudResult(corpusRes);
      }
      if (journalsRes.manifest) {
        setJournalsManifest(journalsRes.manifest);
        setJournalsResult(journalsRes);
        setJournalVenues(journalsRes.venues);
      }
    } finally {
      setVerifyingGitHub(false);
      setLoadingAllJournalShards(false);
    }
  };

  useEffect(() => {
    hydrateInitialLayers().catch(() => {});
  }, []);

  const corpusStats = useMemo(() => {
    let publications = 0;
    let internet = 0;
    let studentPapers = 0;
    for (const s of activeCorpus) {
      if (s.category === 'publications') publications++;
      else if (s.category === 'internet') internet++;
      else studentPapers++;
    }
    return {
      total: activeCorpus.length,
      publications,
      internet,
      studentPapers,
    };
  }, [activeCorpus]);

  const filteredCorpus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCorpus.filter((item) => {
      if (channelFilter !== 'all' && item.category !== channelFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.authors.toLowerCase().includes(q) ||
        item.repository.toLowerCase().includes(q) ||
        (item.doi && item.doi.toLowerCase().includes(q))
      );
    });
  }, [activeCorpus, channelFilter, searchQuery]);

  const filteredVenues = useMemo(() => {
    const q = venueQuery.trim().toLowerCase();
    const out: WorldJournalVenue[] = [];
    for (const v of journalVenues) {
      if (venueFilter === 'journal' && v.type !== 'journal') continue;
      if (venueFilter === 'conference' && v.type !== 'conference') continue;
      if (venueFilter === 'repository' && v.type !== 'repository') continue;
      if (venueFilter === 'doaj' && !v.isInDoaj) continue;
      if (q) {
        const hit =
          v.displayName.toLowerCase().includes(q) ||
          v.issnL.toLowerCase().includes(q) ||
          v.publisher.toLowerCase().includes(q) ||
          v.country.toLowerCase() === q;
        if (!hit) continue;
      }
      out.push(v);
      if (out.length >= 150) break;
    }
    return out;
  }, [journalVenues, venueFilter, venueQuery]);

  const combinedVerifications: ShardVerificationResult[] = useMemo(() => {
    const jShards = journalsResult?.verifications || [];
    const cShards = cloudResult?.verifications || [];
    return [...jShards, ...cShards];
  }, [journalsResult, cloudResult]);

  return (
    <div className="cw-container py-8 space-y-8">
      {/* Header with 1,024-Node Animated Fingerprint Constellation */}
      <section className="relative overflow-hidden cw-card p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 cw-reveal">
        <FingerprintConstellationCanvas mode="excluded" nodeCount={1024} />
        <div className="relative z-10 space-y-2 max-w-3xl">
          <div className="cw-mono text-xs uppercase tracking-wider text-[var(--cw-signal)] font-semibold">
            {t.benchmark.kicker}
          </div>
          <h1 className="cw-display text-2xl md:text-3xl font-bold text-[var(--cw-ink)]">
            {journalsManifest
              ? `${journalsManifest.totalVenues.toLocaleString()} ${t.benchmark.titlePrefix} (${journalsManifest.coveragePercent}%) & `
              : ''}
            20 {t.benchmark.titleSuffix} {corpusStats.total.toLocaleString()}
          </h1>
          <p className="text-sm text-[var(--cw-ink-2)] leading-relaxed">
            {t.benchmark.subtitle}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap gap-2.5 shrink-0">
          <Link
            href="/studio?sample=skripsi-100-halaman-full"
            className="cw-btn-primary text-xs !py-2.5 !px-4"
          >
            <FileText className="w-4 h-4" />
            <span>{t.benchmark.open100PageBtn}</span>
          </Link>
          <Link href="/studio" className="cw-btn-ghost text-xs !py-2.5 !px-4">
            <span>{t.benchmark.openStudioBtn}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="cw-card cw-lift cw-reveal cw-d1 p-5 space-y-1">
          <div className="cw-mono text-[11px] uppercase text-[var(--cw-ink-3)]">
            {t.benchmark.kpiAccuracy}
          </div>
          <div className="cw-display text-3xl font-bold text-[var(--cw-good)]">
            {REPORT.calibratedV20ExactPassCount}/{REPORT.totalSamples}
          </div>
          <div className="text-xs text-[var(--cw-ink-2)]">
            MAE {REPORT.calibratedV20MeanAbsoluteError.toFixed(2)}% vs Turnitin GT
          </div>
        </div>

        <div className="cw-card cw-lift cw-reveal cw-d2 p-5 space-y-1">
          <div className="cw-mono text-[11px] uppercase text-[var(--cw-ink-3)]">
            {t.benchmark.kpiWorldJournals}
          </div>
          <div className="cw-display text-3xl font-bold text-[var(--cw-corpus-ink)]">
            {journalsManifest
              ? `${journalsManifest.coveragePercent}%`
              : '99.1%+'}
          </div>
          <div className="text-xs text-[var(--cw-ink-2)]">
            {journalsManifest
              ? `${journalsManifest.totalVenues.toLocaleString()} (${journalsManifest.breakdown.journals.toLocaleString()} / ${journalsManifest.breakdown.conferences.toLocaleString()})`
              : 'GitHub Shards'}
          </div>
        </div>

        <div className="cw-card cw-lift cw-reveal cw-d3 p-5 space-y-1">
          <div className="cw-mono text-[11px] uppercase text-[var(--cw-ink-3)]">
            {t.benchmark.kpi100Page}
          </div>
          <div className="cw-display text-3xl font-bold text-[var(--cw-ink)]">
            {REPORT.skripsi100PagesWordCount.toLocaleString()}w
          </div>
          <div className="text-xs text-[var(--cw-ink-2)]">
            {SKRIPSI_100_METADATA.totalPages} {t.studio.pagesUnit} (Bab I-V, Daftar Pustaka)
          </div>
        </div>

        <div className="cw-card cw-lift cw-reveal cw-d4 p-5 space-y-1">
          <div className="cw-mono text-[11px] uppercase text-[var(--cw-ink-3)]">
            {t.benchmark.kpiFullAbstracts}
          </div>
          <div className="cw-display text-3xl font-bold text-[var(--cw-signal)]">
            {corpusStats.total.toLocaleString()}
          </div>
          <div className="text-xs text-[var(--cw-ink-2)]">
            {corpusStats.publications.toLocaleString()} Pub &middot;{' '}
            {corpusStats.internet.toLocaleString()} Web &middot;{' '}
            {corpusStats.studentPapers.toLocaleString()} Student (0ms CPU)
          </div>
        </div>
      </section>

      {/* Multi-Layer GitHub Cloud Verification Center (Layer 1 + Layer 2 + Layer 3) */}
      <section className="cw-card p-5 md:p-6 space-y-5 cw-reveal cw-d2">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--cw-good)]" />
              <h2 className="cw-display text-lg font-bold text-[var(--cw-ink)]">
                {t.benchmark.verifyCenterTitle}
              </h2>
            </div>
            <p className="text-xs text-[var(--cw-ink-2)] max-w-3xl">
              {t.benchmark.verifyCenterDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={verifyingGitHub}
              onClick={() => runDirectGitHubVerification(true, true, true)}
              className="cw-btn-primary text-xs !py-2 !px-3.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${verifyingGitHub ? 'animate-spin' : ''}`} />
              <span>
                {loadingAllJournalShards
                  ? `${t.benchmark.verifyingBtn} (${combinedVerifications.length}/22)...`
                  : t.benchmark.verifyAllBtn}
              </span>
            </button>
          </div>
        </div>

        {/* 3-Layer Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-4 rounded-[8px] border border-[var(--cw-corpus-rule)] bg-[var(--cw-corpus-wash)]/45 space-y-1">
            <div className="cw-mono text-[10px] font-bold uppercase text-[var(--cw-corpus-ink)]">
              {t.benchmark.layer1Title} ({journalsManifest?.coveragePercent ?? 100}%)
            </div>
            <div className="text-sm font-bold text-[var(--cw-ink)]">
              {journalsManifest
                ? `${journalsManifest.totalVenues.toLocaleString()} ${t.studio.worldJournalsSuffix}`
                : 'Worldwide Venue Shards'}
            </div>
            <p className="text-[11px] text-[var(--cw-ink-2)] leading-relaxed">
              {journalsManifest
                ? `${journalsManifest.totalWorksRepresented.toLocaleString()} works · ${journalsManifest.countriesCount} countries (${(journalsManifest.gzipBytes / 1048576).toFixed(2)} MB / ${journalsManifest.shardCount} shards, ${journalsManifest.snapshotDate}).`
                : 'OpenAlex S3'}
            </p>
          </div>

          <div className="p-4 rounded-[8px] border border-[var(--cw-signal-rule)] bg-[var(--cw-signal-wash)]/45 space-y-1">
            <div className="cw-mono text-[10px] font-bold uppercase text-[var(--cw-signal-ink)]">
              {t.benchmark.layer2Title}
            </div>
            <div className="text-sm font-bold text-[var(--cw-ink)]">
              {corpusStats.total.toLocaleString()} {t.benchmark.kpiFullAbstracts}
            </div>
            <p className="text-[11px] text-[var(--cw-ink-2)] leading-relaxed">
              {cloudResult?.manifest
                ? `${cloudResult.manifest.shardCount} SHA-256 gzip shards (${(cloudResult.manifest.gzipBytes / 1048576).toFixed(2)} MB) · Tier-A FNV-1a + Winnowing.`
                : '16 SHA-256 gzip shards · Tier-A FNV-1a + Winnowing.'}
            </p>
          </div>

          <div className="p-4 rounded-[8px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] space-y-1">
            <div className="cw-mono text-[10px] font-bold uppercase text-[var(--cw-ink-3)]">
              {t.benchmark.layer3Title}
            </div>
            <div className="text-sm font-bold text-[var(--cw-ink)]">
              {t.benchmark.layer3Headline}
            </div>
            <p className="text-[11px] text-[var(--cw-ink-2)] leading-relaxed">
              {t.benchmark.layer3Desc}
            </p>
          </div>
        </div>

        {/* Verified Multi-Region Coverage Breakdown */}
        {journalsManifest?.regionalCoverage && (
          <div className="space-y-2">
            <div className="cw-mono text-[11px] font-bold uppercase text-[var(--cw-ink-3)]">
              {t.benchmark.regionalTitle}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {(
                [
                  'global',
                  'europe',
                  'indonesia',
                  'unitedStates',
                  'india',
                  'china',
                  'bangladesh',
                ] as const
              ).map((key) => {
                const stat = journalsManifest.regionalCoverage?.[key];
                if (!stat) return null;
                return (
                  <div
                    key={key}
                    className="p-3 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-0.5"
                  >
                    <div className="cw-mono text-[10px] font-semibold uppercase text-[var(--cw-ink-3)] truncate">
                      {stat.label}
                    </div>
                    <div className="cw-mono text-base font-bold text-[var(--cw-ink)]">
                      {stat.venues.toLocaleString()}
                    </div>
                    <div className="cw-mono text-[10px] text-[var(--cw-corpus-ink)]">
                      {(stat.worksCount / 1_000_000).toFixed(stat.worksCount >= 1_000_000 ? 2 : 3)}M works
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Cryptographic SHA-256 Verification Tiles */}
        {combinedVerifications.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {combinedVerifications.map((v) => (
              <div
                key={`${v.file}-${v.shard}`}
                className="p-3 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-1 cw-mono text-[11px]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-[var(--cw-ink)] truncate">{v.file}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      v.verified
                        ? 'bg-[var(--cw-good-wash)] text-[var(--cw-good)]'
                        : 'bg-[var(--cw-bad-wash)] text-[var(--cw-bad)]'
                    }`}
                  >
                    {v.verified ? 'SHA-256 OK' : 'MISMATCH'}
                  </span>
                </div>
                <div className="text-[var(--cw-ink-2)]">
                  {v.count.toLocaleString()} rows &middot; {(v.gzipBytes / 1024).toFixed(1)} KB &middot;{' '}
                  {v.fetchMs}ms
                </div>
                <div className="text-[10px] text-[var(--cw-ink-3)] truncate" title={v.actualSha256}>
                  sha256: {v.actualSha256.slice(0, 16)}...
                </div>
                <div className="text-[10px] text-[var(--cw-corpus-ink)]">
                  Origin: {v.origin}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Interactive Worldwide Journal, Seminar & ISSN Directory Explorer */}
      <section id="world-journals" className="cw-card overflow-hidden cw-reveal cw-d3">
        <div className="p-5 border-b border-[var(--cw-rule)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-[var(--cw-corpus-ink)]" />
              <h2 className="cw-display text-lg font-bold text-[var(--cw-ink)]">
                {t.benchmark.explorerTitle} (
                {journalVenues.length.toLocaleString()}
                {journalsManifest
                  ? ` / ${journalsManifest.totalVenues.toLocaleString()}`
                  : ''}
                )
              </h2>
            </div>
            <p className="text-xs text-[var(--cw-ink-3)]">
              {t.benchmark.explorerDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--cw-ink-3)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={venueQuery}
                onChange={(e) => setVenueQuery(e.target.value)}
                placeholder={t.benchmark.searchVenuesPlaceholder}
                className="pl-8 pr-3 py-1.5 text-xs rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] text-[var(--cw-ink)] w-60"
              />
            </div>

            {(
              [
                ['all', t.benchmark.filterAllVenues],
                ['journal', t.benchmark.filterJournals],
                ['conference', t.benchmark.filterSeminars],
                ['repository', t.benchmark.filterRepos],
                ['doaj', 'DOAJ'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setVenueFilter(key)}
                className={`cw-mono text-[11px] px-2.5 py-1.5 rounded-[5px] border cursor-pointer ${
                  venueFilter === key
                    ? 'border-[var(--cw-signal)] bg-[var(--cw-signal-wash)] text-[var(--cw-signal)] font-semibold'
                    : 'border-[var(--cw-rule-2)] bg-[var(--cw-paper)] text-[var(--cw-ink-2)]'
                }`}
              >
                {label}
              </button>
            ))}

            {journalsManifest && journalVenues.length < journalsManifest.totalVenues && (
              <button
                type="button"
                disabled={verifyingGitHub}
                onClick={() => runDirectGitHubVerification(true, true, true)}
                className="cw-mono text-[11px] px-2.5 py-1.5 rounded-[5px] border border-[var(--cw-corpus)] bg-[var(--cw-corpus-wash)] text-[var(--cw-corpus-ink)] font-semibold cursor-pointer"
              >
                {t.benchmark.loadAllBtn} ({journalsManifest.totalVenues.toLocaleString()})
              </button>
            )}
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--cw-rule)]">
          {filteredVenues.map((v, idx) => (
            <div
              key={v.id}
              className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[var(--cw-paper)]/70"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-[var(--cw-ink)] truncate">
                  <span className="cw-mono text-[var(--cw-ink-3)] mr-2">
                    #{String(idx + 1).padStart(3, '0')}
                  </span>
                  {v.displayName}
                </div>
                <div className="text-[11px] text-[var(--cw-ink-3)] truncate cw-mono">
                  {v.issnL ? `ISSN-L ${v.issnL} · ` : ''}
                  {v.publisher || 'Independent Publisher'}
                  {v.country ? ` · ${v.country}` : ''} &middot; {v.worksCount.toLocaleString()} works
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {v.isInDoaj && (
                  <span className="cw-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--cw-good-wash)] text-[var(--cw-good)] font-semibold">
                    DOAJ
                  </span>
                )}
                {v.isOa && !v.isInDoaj && (
                  <span className="cw-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--cw-corpus-wash)] text-[var(--cw-corpus-ink)] font-semibold">
                    OA
                  </span>
                )}
                <span className="cw-mono text-[10px] uppercase px-2 py-0.5 rounded border border-[var(--cw-rule-2)] text-[var(--cw-ink-2)]">
                  {v.type}
                </span>
                <a
                  href={`https://openalex.org/sources/${v.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cw-mono text-[11px] text-[var(--cw-signal)] hover:underline inline-flex items-center gap-1 ml-1"
                >
                  <span>{v.id}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
          {filteredVenues.length === 0 && (
            <div className="px-5 py-8 text-center text-xs text-[var(--cw-ink-3)]">
              No venues matched your current filter in loaded shards. Click &ldquo;Load All&rdquo; to
              inspect all remaining worldwide journals and seminars.
            </div>
          )}
        </div>
      </section>

      {/* 6 Diagnosed Defects & Fixes */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-[var(--cw-signal)]" />
          <h2 className="cw-display text-lg font-bold text-[var(--cw-ink)]">
            {t.benchmark.fixesTitle}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SIX_FIXES.map((item) => (
            <div key={item.id} className="cw-card cw-lift p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="cw-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--cw-signal-wash)] text-[var(--cw-signal)]">
                  {item.id}
                </span>
                <CheckCircle2 className="w-4 h-4 text-[var(--cw-good)]" />
              </div>
              <h3 className="text-sm font-bold text-[var(--cw-ink)]">{item.title}</h3>
              <p className="text-xs text-[var(--cw-ink-2)] leading-relaxed">
                <strong className="text-[var(--cw-bad)]">{t.benchmark.beforeLabel}:</strong> {item.legacyError}
              </p>
              <p className="text-xs text-[var(--cw-ink-2)] leading-relaxed">
                <strong className="text-[var(--cw-good)]">{t.benchmark.fixLabel}:</strong> {item.v20Fix}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 20-Sample Head-to-Head Table */}
      <section className="cw-card overflow-hidden">
        <div className="p-5 border-b border-[var(--cw-rule)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--cw-signal)]" />
            <h2 className="cw-display text-lg font-bold text-[var(--cw-ink)]">
              {t.benchmark.tableTitle}
            </h2>
          </div>
          <span className="cw-mono text-xs text-[var(--cw-ink-3)]">
            {REPORT.totalCorpusReferences} {t.benchmark.kpiFullAbstracts}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--cw-rule)] bg-[var(--cw-paper-2)] text-[var(--cw-ink-3)] cw-mono uppercase text-[11px]">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">{t.benchmark.colSample}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colWords}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colTurnitinGt}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colLegacy}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colErr}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colCalibrated}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colErr}</th>
                <th className="py-3 px-3 text-right">{t.benchmark.colAi}</th>
                <th className="py-3 px-4 text-right">{t.benchmark.colAction}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cw-rule)]">
              {REPORT.rows.map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.id === 'skripsi-100-halaman-full'
                      ? 'bg-[var(--cw-signal-wash)]/50'
                      : 'hover:bg-[var(--cw-paper-2)]/60'
                  }
                >
                  <td className="py-3 px-4 cw-mono font-semibold text-[var(--cw-ink-3)]">
                    {String(row.sampleNumber).padStart(2, '0')}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[var(--cw-ink)]">{row.label}</div>
                    <div className="text-[11px] text-[var(--cw-ink-3)] mt-0.5">
                      {row.defectTested}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right cw-mono text-[var(--cw-ink-2)]">
                    {row.totalWords.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right cw-mono font-semibold text-[var(--cw-ink)]">
                    {row.turnitinGroundTruthExcluded.toFixed(1)}% ({row.turnitinGroundTruthRounded}%)
                  </td>
                  <td className="py-3 px-3 text-right cw-mono text-[var(--cw-ink-2)]">
                    {row.legacyV14Excluded.toFixed(1)}%
                  </td>
                  <td
                    className={`py-3 px-3 text-right cw-mono font-semibold ${
                      row.legacyV14Delta > 0 ? 'text-[var(--cw-bad)]' : 'text-[var(--cw-ink-3)]'
                    }`}
                  >
                    {row.legacyV14Delta.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-right cw-mono font-bold text-[var(--cw-good)]">
                    {row.calibratedV20Excluded.toFixed(1)}% ({row.calibratedV20Rounded}%)
                  </td>
                  <td className="py-3 px-3 text-right cw-mono font-bold text-[var(--cw-good)]">
                    {row.calibratedV20Delta.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-right cw-mono text-[var(--cw-ink-2)]">
                    {row.turnitinAiIndicator}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Link
                      href={`/studio?sample=${encodeURIComponent(row.id)}`}
                      className="cw-mono text-[11px] font-semibold text-[var(--cw-signal)] hover:underline whitespace-nowrap"
                    >
                      {t.benchmark.inspectLink}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full-Abstract Global Corpus Explorer */}
      <section className="cw-card overflow-hidden">
        <div className="p-5 border-b border-[var(--cw-rule)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[var(--cw-signal)]" />
              <h2 className="cw-display text-lg font-bold text-[var(--cw-ink)]">
                {corpusStats.total.toLocaleString()} {t.benchmark.corpusExplorerTitle}
              </h2>
            </div>
            <p className="text-xs text-[var(--cw-ink-3)]">
              Crossref, DOAJ, Europe PMC, OpenAIRE Graph, PLOS, HAL, DataCite, ACM/IEEE/arXiv,
              Garuda/ETD, Wikipedia EN/ID ({cloudResult?.manifest?.shardCount ?? 16} shards).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--cw-ink-3)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.benchmark.searchCorpusPlaceholder}
                className="pl-8 pr-3 py-1.5 text-xs rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-paper)] text-[var(--cw-ink)] w-56"
              />
            </div>

            {(
              [
                ['all', `${t.benchmark.filterAllVenues} (${corpusStats.total})`],
                ['publications', `${t.studio.publications} (${corpusStats.publications})`],
                ['internet', `${t.studio.internetSources} (${corpusStats.internet})`],
                ['student_papers', `${t.studio.studentPapers} (${corpusStats.studentPapers})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setChannelFilter(key)}
                className={`cw-mono text-[11px] px-2.5 py-1.5 rounded-[5px] border cursor-pointer ${
                  channelFilter === key
                    ? 'border-[var(--cw-signal)] bg-[var(--cw-signal-wash)] text-[var(--cw-signal)] font-semibold'
                    : 'border-[var(--cw-rule-2)] bg-[var(--cw-paper)] text-[var(--cw-ink-2)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[480px] overflow-y-auto divide-y divide-[var(--cw-rule)]">
          {filteredCorpus.slice(0, 200).map((src, idx) => (
            <div
              key={src.id}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[var(--cw-paper-2)]/60"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-[var(--cw-ink)] truncate">
                  <span className="cw-mono text-[var(--cw-ink-3)] mr-2">
                    #{String(idx + 1).padStart(3, '0')}
                  </span>
                  {src.title}
                </div>
                <div className="text-[11px] text-[var(--cw-ink-3)] truncate">
                  {src.authors} ({src.year}) &middot; {src.repository}
                  {src.doi ? ` · DOI: ${src.doi}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="cw-mono text-[10px] uppercase px-2 py-0.5 rounded border border-[var(--cw-rule-2)] text-[var(--cw-ink-2)]">
                  {src.category.replace('_', ' ')}
                </span>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cw-mono text-[11px] text-[var(--cw-signal)] hover:underline inline-flex items-center gap-1"
                >
                  <span>{t.benchmark.sourceLink}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
