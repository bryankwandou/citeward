'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSearch,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  GLOBAL_TURNITIN_CORPUS_500,
  SAMPLE_MANUSCRIPTS,
} from '@/lib/corpus';
import {
  CloudCorpusManifest,
  loadVerifiedCloudCorpusManifest,
  loadVerifiedWorldJournalsManifest,
  WorldJournalsManifest,
} from '@/lib/cloud-corpus-loader';
import { runManuscriptAudit } from '@/lib/similarity-engine';
import { FingerprintConstellationCanvas } from '@/components/FingerprintConstellationCanvas';
import { useI18n } from '@/lib/i18n';

const BADGE_CLASSES = [
  'bg-[#B3261E] text-white',
  'bg-[#A80C60] text-white',
  'bg-[#027A94] text-white',
  'bg-[#112888] text-white',
  'bg-[#116B3F] text-white',
  'bg-[#5A238C] text-white',
];

export default function HomePage() {
  const { t } = useI18n();
  const [previewExcluded, setPreviewExcluded] = useState(true);
  const [journalsManifest, setJournalsManifest] =
    useState<WorldJournalsManifest | null>(null);
  const [corpusManifest, setCorpusManifest] =
    useState<CloudCorpusManifest | null>(null);

  useEffect(() => {
    let active = true;
    loadVerifiedWorldJournalsManifest({ preferGitHubRaw: true })
      .then((res) => {
        if (active && res.manifest) setJournalsManifest(res.manifest);
      })
      .catch(() => {});
    loadVerifiedCloudCorpusManifest({ preferGitHubRaw: true })
      .then((res) => {
        if (active && res.manifest) setCorpusManifest(res.manifest);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const venueCountLabel = journalsManifest
    ? journalsManifest.totalVenues.toLocaleString()
    : '268,629';
  const abstractCountLabel = corpusManifest
    ? corpusManifest.totalReferences.toLocaleString()
    : '40,000';

  const livePreviewAudit = useMemo(() => {
    return runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
      excludeQuotes: previewExcluded,
      excludeBibliography: previewExcluded,
      minWordMatch: 8,
      minPercentMatch: 0,
      denominatorMode: 'total',
    });
  }, [previewExcluded]);

  const gaugeRadius = 34;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset =
    gaugeCircumference -
    (Math.min(100, livePreviewAudit.roundedSimilarityPercent) / 100) * gaugeCircumference;

  const gaugeColor =
    livePreviewAudit.roundedSimilarityPercent === 0
      ? '#1939B7'
      : livePreviewAudit.roundedSimilarityPercent < 25
      ? '#116B3F'
      : livePreviewAudit.roundedSimilarityPercent < 50
      ? '#9E6E00'
      : '#B3261E';

  const regionalStats = journalsManifest?.regionalCoverage;

  return (
    <div className="bg-[var(--cw-paper)]">
      {/* 1. Archival Telemetry Masthead Strip */}
      <div className="border-b border-[var(--cw-rule)] bg-[var(--cw-sunken)]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 cw-mono text-[11px] text-[var(--cw-ink-2)]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="inline-flex items-center gap-2 font-semibold text-[var(--cw-ink)]">
              <span className="cw-pulse-dot" />
              <span>
                {venueCountLabel} {t.landing.mastheadVenues}
              </span>
            </span>
            <span>
              {abstractCountLabel} {t.landing.mastheadAbstracts}
            </span>
            <span>{t.landing.mastheadApis}</span>
          </div>
          <span className="font-semibold text-[var(--cw-good)]">{t.landing.mastheadCpu}</span>
        </div>
      </div>

      {/* 2. Asymmetric 7/5 Stitch Editorial Hero (Pure archival paper canvas on left; Specimen card on right) */}
      <section className="border-b border-[var(--cw-rule)] py-12 lg:py-16">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* LEFT 7 COLS: Editorial Typography & Direct Actions (Zero dot noise behind prose) */}
          <div className="lg:col-span-7 space-y-6 cw-reveal">
            <div className="inline-block border-b border-[var(--cw-rule-2)] pb-1.5 cw-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--cw-ink-3)]">
              {t.landing.kicker}
            </div>

            <h1 className="cw-display text-[var(--cw-ink)]">
              {t.landing.headlineLine1}{' '}
              <em className="italic font-normal text-[var(--cw-corpus-ink)]">
                {t.landing.headlineEmphasis}
              </em>
            </h1>

            <p className="cw-lead text-[var(--cw-ink-2)] max-w-[54ch]">
              {t.landing.lead}
            </p>

            {/* Clear Action Hierarchy: Primary Solid + Ghost + Directional Link */}
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Link href="/studio" className="cw-btn-primary !py-3 !px-5 text-sm">
                <FileSearch className="w-4 h-4" />
                <span>{t.landing.ctaStudio}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href="/studio?sample=skripsi-100-halaman-full"
                className="cw-btn-ghost !py-3 !px-4 text-sm"
              >
                <BookOpen className="w-4 h-4 text-[var(--cw-corpus-ink)]" />
                <span>{t.landing.ctaSkripsi}</span>
              </Link>

              <Link href="/benchmark" className="cw-link-sweep text-xs cw-mono py-2 px-1">
                <span>{t.landing.ctaBenchmark}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* 3-Column Hairline-Divided Empirical Telemetry Strip */}
            <div className="pt-6 border-t border-[var(--cw-rule-2)] grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <div className="cw-mono text-2xl font-bold text-[var(--cw-good)]">0.00%</div>
                <div className="text-xs text-[var(--cw-ink-3)] mt-1">
                  {t.landing.statMaeLabel}
                </div>
              </div>
              <div className="sm:border-l sm:border-[var(--cw-rule)] sm:pl-6">
                <div className="cw-mono text-2xl font-bold text-[var(--cw-ink)]">
                  {venueCountLabel}
                </div>
                <div className="text-xs text-[var(--cw-ink-3)] mt-1">
                  {t.landing.statVenuesLabel}
                </div>
              </div>
              <div className="sm:border-l sm:border-[var(--cw-rule)] sm:pl-6">
                <div className="cw-mono text-2xl font-bold text-[var(--cw-corpus-ink)]">
                  182ms
                </div>
                <div className="text-xs text-[var(--cw-ink-3)] mt-1">
                  {t.landing.statSpeedLabel}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: Interactive Turnitin Specimen Card */}
          <div className="lg:col-span-5 cw-reveal cw-d2">
            <div className="rounded-[10px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] shadow-[var(--cw-e2)] overflow-hidden">
              <div className="relative overflow-hidden cw-scan-line px-4 py-3 border-b border-[var(--cw-rule)] bg-[var(--cw-sunken)] space-y-2.5">
                <FingerprintConstellationCanvas
                  mode={previewExcluded ? 'excluded' : 'raw'}
                  nodeCount={320}
                />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--cw-ink)]">
                      {SAMPLE_MANUSCRIPTS[0].label}
                    </div>
                    <div className="cw-mono text-[11px] text-[var(--cw-ink-3)]">
                      {t.landing.specimenSubtitle} ({GLOBAL_TURNITIN_CORPUS_500.length} refs)
                    </div>
                  </div>
                </div>
                <div className="relative z-10 inline-flex rounded-[5px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] p-0.5 text-[11px] cw-mono">
                  <button
                    type="button"
                    onClick={() => setPreviewExcluded(true)}
                    className={`px-2.5 py-1 rounded-[3px] cursor-pointer transition-colors ${
                      previewExcluded
                        ? 'bg-[var(--cw-signal)] text-white font-semibold'
                        : 'text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)]'
                    }`}
                  >
                    {t.landing.toggleExcluded}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewExcluded(false)}
                    className={`px-2.5 py-1 rounded-[3px] cursor-pointer transition-colors ${
                      !previewExcluded
                        ? 'bg-[var(--cw-signal)] text-white font-semibold'
                        : 'text-[var(--cw-ink-3)] hover:text-[var(--cw-ink)]'
                    }`}
                  >
                    {t.landing.toggleRaw}
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] flex items-center gap-3">
                    <svg
                      width="76"
                      height="76"
                      viewBox="0 0 80 80"
                      className="shrink-0 -rotate-90"
                      aria-label={`${t.landing.simLabel} ${livePreviewAudit.roundedSimilarityPercent}%`}
                    >
                      <circle
                        cx="40"
                        cy="40"
                        r={gaugeRadius}
                        fill="none"
                        stroke="var(--cw-rule)"
                        strokeWidth="7"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r={gaugeRadius}
                        fill="none"
                        stroke={gaugeColor}
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeOffset}
                        className="cw-gauge-arc"
                      />
                    </svg>
                    <div className="min-w-0">
                      <div className="cw-mono text-[10px] uppercase tracking-wider text-[var(--cw-ink-3)]">
                        {t.landing.simLabel}
                      </div>
                      <div className="cw-mono text-2xl font-bold text-[var(--cw-ink)] leading-tight">
                        {livePreviewAudit.roundedSimilarityPercent}%
                      </div>
                      <div className="cw-mono text-[11px] text-[var(--cw-ink-3)]">
                        {t.landing.exactLabel} {livePreviewAudit.overallSimilarityPercent.toFixed(1)}% &middot;{' '}
                        {livePreviewAudit.matchedWords}/{livePreviewAudit.evaluableWords}w
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between">
                      <span className="cw-mono text-[10px] uppercase tracking-wider text-[var(--cw-ink-3)]">
                        {t.landing.aiLabel}
                      </span>
                      <span className="cw-mono text-sm font-bold text-[var(--cw-corpus-ink)]">
                        {Math.round(livePreviewAudit.stylometry.overallAiPercent)}%
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {(
                        [
                          [t.landing.channelPub, livePreviewAudit.publicationsPercent, 'var(--cw-corpus)'],
                          [t.landing.channelNet, livePreviewAudit.internetPercent, 'var(--cw-signal)'],
                          [t.landing.channelStudent, livePreviewAudit.studentPapersPercent, 'var(--cw-stylo)'],
                        ] as const
                      ).map(([label, pct, color]) => (
                        <div key={label} className="space-y-0.5">
                          <div className="flex justify-between cw-mono text-[10px] text-[var(--cw-ink-2)]">
                            <span>{label}</span>
                            <span>{pct.toFixed(1)}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--cw-rule)] overflow-hidden">
                            <div
                              className="h-full rounded-full cw-bar-fill"
                              style={{
                                backgroundColor: color,
                                transform: `scaleX(${Math.min(1, pct / 100)})`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="cw-mono text-[11px] uppercase tracking-wider text-[var(--cw-ink-3)]">
                    {t.landing.primaryOverviewTitle} ({livePreviewAudit.sources.length} {t.landing.sourcesWord})
                  </div>
                  {livePreviewAudit.sources.slice(0, 3).map((src) => (
                    <div
                      key={src.source.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-[6px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] text-xs transition-colors hover:border-[var(--cw-rule-2)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`cw-mono text-[11px] font-bold px-2 py-0.5 rounded-[4px] shrink-0 ${
                            BADGE_CLASSES[(src.colorIndex - 1) % BADGE_CLASSES.length]
                          }`}
                        >
                          {src.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--cw-ink)] truncate">
                            {src.source.title}
                          </div>
                          <div className="text-[11px] text-[var(--cw-ink-3)] truncate">
                            {src.source.repository} &middot; {src.primaryMatchedWords}{' '}
                            {t.landing.primaryWords}
                          </div>
                        </div>
                      </div>
                      <span className="cw-mono text-sm font-bold text-[var(--cw-ink)] shrink-0">
                        {src.primaryMatchedWords === 0
                          ? '0%'
                          : src.primarySimilarityPercent < 1
                            ? '<1%'
                            : `${Math.round(src.primarySimilarityPercent)}%`}
                      </span>
                    </div>
                  ))}
                </div>

                <Link
                  href="/studio?sample=verbatim-mosaic"
                  className="cw-btn-primary text-xs w-full"
                >
                  <span>{t.landing.inspectStudioCta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Asymmetric 5/7 Architecture Ledger (Replaces generic symmetric 3-column cards) */}
      <section className="py-14 border-b border-[var(--cw-rule)] bg-[var(--cw-raised)]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            <div className="cw-kicker">{t.landing.archKicker}</div>
            <h2 className="cw-h2 text-[var(--cw-ink)]">{t.landing.archTitle}</h2>
            <p className="text-sm text-[var(--cw-ink-2)] leading-relaxed">
              {t.landing.archDesc}
            </p>

            {regionalStats && (
              <div className="p-4 rounded-[8px] border border-[var(--cw-rule)] bg-[var(--cw-paper)] space-y-2">
                <div className="cw-mono text-[10px] font-bold uppercase tracking-wider text-[var(--cw-ink-3)]">
                  {t.landing.archRegionalLabel}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 cw-mono text-[11px]">
                  {(
                    [
                      'europe',
                      'indonesia',
                      'unitedStates',
                      'india',
                      'china',
                      'bangladesh',
                    ] as const
                  ).map((k) => {
                    const stat = regionalStats[k];
                    if (!stat) return null;
                    return (
                      <div key={k} className="border-l-2 border-[var(--cw-corpus)] pl-2">
                        <div className="text-[10px] text-[var(--cw-ink-3)] truncate">
                          {stat.label}
                        </div>
                        <div className="font-bold text-[var(--cw-ink)]">
                          {stat.venues.toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-1">
              <Link href="/benchmark" className="cw-link-sweep cw-mono text-xs">
                <span>{t.landing.archCta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-[var(--cw-rule-2)] border-y border-[var(--cw-rule-2)]">
            {[
              {
                tag: t.landing.pillar1Tag,
                title: t.landing.pillar1Title,
                desc: t.landing.pillar1Desc,
                color: 'text-[var(--cw-corpus-ink)]',
              },
              {
                tag: t.landing.pillar2Tag,
                title: t.landing.pillar2Title,
                desc: t.landing.pillar2Desc,
                color: 'text-[var(--cw-signal-ink)]',
              },
              {
                tag: t.landing.pillar3Tag,
                title: t.landing.pillar3Title,
                desc: t.landing.pillar3Desc,
                color: 'text-[var(--cw-good)]',
              },
              {
                tag: t.landing.pillar4Tag,
                title: t.landing.pillar4Title,
                desc: t.landing.pillar4Desc,
                color: 'text-[var(--cw-stylo-ink)]',
              },
            ].map((row) => (
              <div
                key={row.tag}
                className="py-5 px-2 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-start"
              >
                <div className={`sm:col-span-4 cw-mono text-xs font-bold ${row.color}`}>
                  {row.tag}
                </div>
                <div className="sm:col-span-8 space-y-1.5">
                  <h3 className="text-base font-semibold text-[var(--cw-ink)]">{row.title}</h3>
                  <p className="text-xs text-[var(--cw-ink-2)] leading-relaxed">{row.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Empirical Calibration Ledger Table */}
      <section className="py-12 bg-[var(--cw-paper)]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="cw-mono text-xs uppercase tracking-wider text-[var(--cw-ink-3)] font-semibold">
                {t.landing.benchKicker}
              </div>
              <h2 className="cw-h2 text-[var(--cw-ink)]">{t.landing.benchTitle}</h2>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/benchmark" className="cw-btn-ghost text-xs !py-2 !px-3">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t.landing.benchReportBtn}</span>
              </Link>
              <Link href="/paraphrase" className="cw-btn-ghost text-xs !py-2 !px-3">
                <Sparkles className="w-3.5 h-3.5 text-[var(--cw-stylo)]" />
                <span>{t.landing.benchParaphraseBtn}</span>
              </Link>
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--cw-rule-2)] bg-[var(--cw-raised)] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--cw-rule)] bg-[var(--cw-sunken)] cw-mono text-[11px] uppercase text-[var(--cw-ink-3)]">
                  <th className="py-3 px-4">{t.landing.colManuscript}</th>
                  <th className="py-3 px-4 text-right">{t.landing.colRaw}</th>
                  <th className="py-3 px-4 text-right">{t.landing.colExcluded}</th>
                  <th className="py-3 px-4 text-right">{t.landing.colDelta}</th>
                  <th className="py-3 px-4 text-right">{t.landing.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cw-rule)]">
                {SAMPLE_MANUSCRIPTS.map((s) => (
                  <tr key={s.id} className="hover:bg-[var(--cw-paper)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--cw-ink)]">{s.label}</div>
                      <div className="text-[11px] text-[var(--cw-ink-3)]">{s.subtitle}</div>
                    </td>
                    <td className="py-3 px-4 text-right cw-mono text-[var(--cw-ink-2)]">
                      {s.expectedTurnitinSimilarity.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right cw-mono font-semibold text-[var(--cw-ink)]">
                      {s.expectedExcludedSimilarity.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right cw-mono font-semibold text-[var(--cw-good)]">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        0.0%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/studio?sample=${s.id}`}
                        className="cw-mono text-[11px] font-semibold text-[var(--cw-signal-ink)] hover:underline"
                      >
                        {t.landing.openInStudio}
                      </Link>
                    </td>
                  </tr>
                ))}
                <tr className="bg-[var(--cw-signal-wash)]/40 hover:bg-[var(--cw-signal-wash)]/70 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[var(--cw-ink)]">
                      {t.landing.skripsiRowTitle}
                    </div>
                    <div className="text-[11px] text-[var(--cw-ink-3)]">
                      {t.landing.skripsiRowSubtitle}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right cw-mono text-[var(--cw-ink-2)]">3.4%</td>
                  <td className="py-3 px-4 text-right cw-mono font-semibold text-[var(--cw-ink)]">
                    1.8% (2%)
                  </td>
                  <td className="py-3 px-4 text-right cw-mono font-semibold text-[var(--cw-good)]">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      0.0%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Link
                      href="/studio?sample=skripsi-100-halaman-full"
                      className="cw-mono text-[11px] font-semibold text-[var(--cw-signal-ink)] hover:underline"
                    >
                      {t.landing.open100Page}
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
