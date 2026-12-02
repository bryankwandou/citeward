import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  GLOBAL_TURNITIN_CORPUS_200,
  GLOBAL_TURNITIN_CORPUS_500,
  SAMPLE_MANUSCRIPTS,
} from '../src/lib/corpus';
import {
  unpackCloudCorpus,
  unpackWorldJournalsShard,
} from '../src/lib/cloud-corpus-loader';
import { runHeadToHead20BenchmarkSuite } from '../src/lib/head-to-head-benchmark';
import {
  extractBibliographyQueries,
  extractCitedDois,
  extractCitedUrls,
  extractSearchQueries,
} from '../src/lib/live-sources';
import {
  computeWinnowFingerprints,
  runManuscriptAudit,
} from '../src/lib/similarity-engine';
import {
  analyzeAiTells,
  humanizeAndParaphraseDeterministically,
  scanDocumentManipulations,
} from '../src/lib/forensics-and-ecosystem';
import {
  createDocxBuffer,
  parseDocumentBuffer,
} from '../src/lib/document-parser';
import { generateAuditPdfBlob } from '../src/lib/pdf-report';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`[FAIL] ${message}`);
    process.exit(1);
  }
}

async function main() {
  console.log('=== 1. Verifying Winnowing Determinism & Substring Guarantee ===');
  const sampleText = SAMPLE_MANUSCRIPTS[0].text;
  const fp1 = computeWinnowFingerprints(sampleText, 15, 10);
  const fp2 = computeWinnowFingerprints(sampleText, 15, 10);
  assert(fp1.length > 20, `Expected >20 winnow fingerprints, got ${fp1.length}`);
  assert(
    fp1.every((f, idx) => f.hash === fp2[idx].hash && f.charPos === fp2[idx].charPos),
    'Winnowing fingerprints must be 100% deterministic across runs'
  );
  console.log(`[PASS] Winnowing produced ${fp1.length} deterministic fingerprints.`);

  console.log('=== 2. Verifying Turnitin Exclusion Calibration & Denominators ===');
  const auditIncluded = runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
    excludeQuotes: false,
    excludeBibliography: false,
    minWordMatch: 8,
  });
  const auditExcluded = runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
  });

  assert(
    auditIncluded.overallSimilarityPercent > auditExcluded.overallSimilarityPercent,
    'Excluding quotes and bibliography must reduce overall similarity percentage on Sample 01'
  );
  console.log(
    `[PASS] Sample 01 Similarity (Unfiltered): ${auditIncluded.overallSimilarityPercent}% | (Quotes+Bib Excluded): ${auditExcluded.overallSimilarityPercent}%`
  );

  console.log('=== 3. Verifying Stylometric Burstiness & Synthetic Discrimination ===');
  const syntheticAudit = runManuscriptAudit(SAMPLE_MANUSCRIPTS[1].text);
  const humanAudit = runManuscriptAudit(SAMPLE_MANUSCRIPTS[2].text);

  assert(
    syntheticAudit.stylometry.overallAiPercent >= 60,
    `Expected synthetic control AI% >= 60%, got ${syntheticAudit.stylometry.overallAiPercent}%`
  );
  assert(
    humanAudit.stylometry.overallAiPercent <= 25,
    `Expected human empirical manuscript AI% <= 25%, got ${humanAudit.stylometry.overallAiPercent}%`
  );
  assert(
    humanAudit.stylometry.burstinessScore > syntheticAudit.stylometry.burstinessScore,
    `Expected human burstiness (${humanAudit.stylometry.burstinessScore}) > synthetic burstiness (${syntheticAudit.stylometry.burstinessScore})`
  );
  console.log(
    `[PASS] Stylometric Separation: Synthetic AI=${syntheticAudit.stylometry.overallAiPercent}% (CV=${syntheticAudit.stylometry.burstinessScore}) vs Human Empirical AI=${humanAudit.stylometry.overallAiPercent}% (CV=${humanAudit.stylometry.burstinessScore})`
  );

  // Verify Full-AI Staccato Indonesian Narrative / Dialogue PDF detection (>= 80% AI)
  const staccatoNarrativeAi = [
    '"Sandro di Marseille sampai sore," kata Tonio. "Aku harus tanya dia."',
    '"Tanya."',
    'Dia nelepon. Ngomong bahasa Korsika, pendek. Diam. Ngomong lagi. Terus dia nutup telepon dan ngelihat aku.',
    '"Satu jam," katanya. "Aku di dalam flat sama kamu. Ghjuvan di mobil di depan gang. Kamu nggak keluar dari flat sampai aku bilang."',
    '"Oke."',
    '"Bilang lagi."',
    '"Kalian semua kenapa, sih."',
    'Tonio nyengir. "Itu kebiasaan Sandro. Nular."',
    'Kami berangkat jam sepuluh. Renault abu-abu, Ghjuvan nyetir, Tonio di belakang sama aku. Lengan Tonio udah nggak digendong lagi, tapi dia masih nahan gerak tangan kirinya.',
  ]
    .join('\n\n')
    .repeat(5);
  const staccatoAiAudit = runManuscriptAudit(staccatoNarrativeAi);
  assert(
    staccatoAiAudit.stylometry.overallAiPercent >= 80 &&
      staccatoAiAudit.stylometry.forensicSignals?.detectedProfile === 'narrative_staccato_ai',
    `Expected Full-AI staccato narrative >= 80% (narrative_staccato_ai), got ${staccatoAiAudit.stylometry.overallAiPercent}% (${staccatoAiAudit.stylometry.forensicSignals?.detectedProfile})`
  );
  console.log(
    `[PASS] Full-AI Staccato Narrative Detection: AI=${staccatoAiAudit.stylometry.overallAiPercent}% (Indicator=${staccatoAiAudit.stylometry.turnitinAiIndicator}, Profile=${staccatoAiAudit.stylometry.forensicSignals?.detectedProfile}).`
  );

  const indonesianAiEssay =
    'Dalam era transformasi digital yang berkembang pesat, penerapan sistem kecerdasan buatan memainkan peran krusial dalam meningkatkan efisiensi evaluasi bisnis. Selain itu, para pemangku kepentingan di sektor teknologi finansial perlu menavigasi berbagai regulasi yang kompleks guna memastikan kepatuhan operasional secara menyeluruh. Lebih lanjut, hal ini menunjukkan bahwa integrasi arsitektur multi-agen mampu memberikan analisis komprehensif terhadap kelayakan model bisnis secara sistematis. Dengan demikian, penelitian ini bertujuan untuk merancang kerangka kerja terstruktur yang menggabungkan analisis pasar dan penilaian kepatuhan secara holistik. Oleh karena itu, pendekatan ini memberikan kontribusi signifikan bagi ekosistem industri secara berkelanjutan.\n\n'
      .repeat(5);
  const idAiAudit = runManuscriptAudit(indonesianAiEssay);
  assert(
    idAiAudit.stylometry.overallAiPercent >= 75 &&
      idAiAudit.stylometry.turnitinAiIndicator === `${Math.round(idAiAudit.stylometry.overallAiPercent)}%` &&
      !idAiAudit.stylometry.turnitinAiIndicator.includes('*'),
    `Expected Indonesian AI essay >= 75% with numeric indicator (zero '*'), got ${idAiAudit.stylometry.overallAiPercent}% (${idAiAudit.stylometry.turnitinAiIndicator})`
  );
  console.log(
    `[PASS] Indonesian Academic AI Detection (Zero Star Mask): AI=${idAiAudit.stylometry.overallAiPercent}% (Indicator=${idAiAudit.stylometry.turnitinAiIndicator}, Profile=${idAiAudit.stylometry.forensicSignals?.detectedProfile}).`
  );

  console.log('=== 4. Verifying Homoglyph Trap & Natural Human Paraphraser (<5% Sim) ===');
  const spoofed = 'Digit\u0430l d\u043Ecuments\u200B \u0430re copied.';
  const manip = scanDocumentManipulations(spoofed);
  assert(
    manip.homoglyphCount === 3 && manip.zeroWidthCount === 1,
    `Expected 3 homoglyphs and 1 zero-width char, got ${manip.homoglyphCount} and ${manip.zeroWidthCount}`
  );

  const rewritten = humanizeAndParaphraseDeterministically(SAMPLE_MANUSCRIPTS[1].text);
  const rewrittenTells = analyzeAiTells(rewritten);
  const rewrittenAudit = runManuscriptAudit(rewritten);
  assert(
    rewrittenTells.tells.length === 0,
    `Expected 0 AI tells after deterministic humanization, got ${rewrittenTells.tells.length}`
  );
  assert(
    rewrittenAudit.overallSimilarityPercent < 5.0,
    `Expected < 5.0% similarity after paraphrase, got ${rewrittenAudit.overallSimilarityPercent}%`
  );
  console.log(
    `[PASS] Homoglyph Trap & Human Paraphraser: 0 AI tells, ${rewrittenAudit.overallSimilarityPercent}% similarity (<5% SLA), Burstiness CV=${rewrittenAudit.stylometry.burstinessScore}`
  );

  console.log('=== 5. Verifying Binary .DOCX & .PDF Document Upload Extraction ===');
  const docxBuf = createDocxBuffer(
    SAMPLE_MANUSCRIPTS[0].title,
    SAMPLE_MANUSCRIPTS[0].author,
    SAMPLE_MANUSCRIPTS[0].text
  );
  const parsedDocx = parseDocumentBuffer('thesis-draft.docx', docxBuf);
  assert(
    parsedDocx.fileType === 'docx' && parsedDocx.wordCount >= 180,
    `Expected DOCX extraction >= 180 words, got ${parsedDocx.wordCount}`
  );
  const docxAudit = runManuscriptAudit(parsedDocx.text);
  assert(
    docxAudit.overallSimilarityPercent >= 35,
    `Expected extracted DOCX similarity >= 35%, got ${docxAudit.overallSimilarityPercent}%`
  );

  const pdfBlob = generateAuditPdfBlob({
    title: SAMPLE_MANUSCRIPTS[0].title,
    author: SAMPLE_MANUSCRIPTS[0].author,
    audit: auditExcluded,
  });
  const pdfArrayBuf = await pdfBlob.arrayBuffer();
  const parsedPdf = parseDocumentBuffer('audit-receipt.pdf', Buffer.from(pdfArrayBuf));
  assert(
    parsedPdf.fileType === 'pdf' && parsedPdf.wordCount >= 40,
    `Expected PDF extraction >= 40 words, got ${parsedPdf.wordCount}`
  );

  // Verify FlateDecode + 2-byte Identity-H CMap (beginbfrange array syntax, cmap.size < 256) Word/Chrome PDF extraction
  const cmapStream = zlib.deflateSync(
    Buffer.from(
      'beginbfrange\n<0003> <0006> [<0054> <0045> <0053> <0054>]\nendbfrange\nbeginbfchar\n<0007> <0020>\n<0008> <0050>\n<0009> <0044>\n<000A> <0046>\nendbfchar',
      'latin1'
    )
  );
  const contentStream = zlib.deflateSync(
    Buffer.from('BT /F1 12 Tf [<0003000400050006000700080009000A>] TJ ET', 'latin1')
  );
  const syntheticIdentityHPdf = Buffer.concat([
    Buffer.from('%PDF-1.7\n1 0 obj << /Type /Page /Filter /FlateDecode >> stream\n', 'latin1'),
    cmapStream,
    Buffer.from('\nendstream\nendobj\n2 0 obj << /Filter /FlateDecode >> stream\n', 'latin1'),
    contentStream,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const parsedIdentityHPdf = parseDocumentBuffer('word-identity-h.pdf', syntheticIdentityHPdf);
  assert(
    parsedIdentityHPdf.text.includes('TEST PDF'),
    `Expected FlateDecode 2-byte Identity-H PDF to decode 'TEST PDF', got '${parsedIdentityHPdf.text}'`
  );
  console.log(
    `[PASS] Binary .DOCX (${parsedDocx.wordCount}w, Sim=${docxAudit.overallSimilarityPercent}%) & .PDF (${parsedPdf.wordCount}w + Identity-H CMap) upload extraction verified.`
  );

  // Verify double-spaced (24pt Td) Indonesian Tugas Akhir PDF unwraps lines cleanly without false 93% AI spike or fragmented matches
  const pdfWrappedLines = [
    'Usulan/Proposal Tugas Akhir',
    'PENERAPAN SISTEM AGENTIC ARTIFICIAL INTELLIGENCE UNTUK KLASIFIKASI KELAYAKAN FINTECH',
    'Bab I Pendahuluan',
    'Digital documents are easily copied and',
    'modified, making accurate detection of partial',
    'copies essential for academic integrity and copyright enforcement.',
    'Dalam studi kasus pembiayaan UMKM (Suryani, 2023), evaluasi risiko kredit mencatat akurasi 84.2% pada 420 sampel nasabah.',
    'Berbeda dengan pendekatan heuristik sebelumnya, penggabungan fitur arus kas bulanan memperkecil rasio gagal bayar sebesar 11.4% selama kuartal ketiga [1].',
    'Pertanyaan utama yang muncul adalah sejauh mana variabel keterlambatan historis memengaruhi keputusan persetujuan otomatis di cabang daerah.',
    'Analisis distribusi kuartil memperlihatkan variasi panjang kalimat empiris beserta bukti kuantitatif lapangan.',
  ];
  const doubleSpacedPdfStream = zlib.deflateSync(
    Buffer.from(
      'BT /F1 12 Tf 72 720 Td ' +
        pdfWrappedLines
          .map((ln, idx) => `${idx === 0 ? '' : '0 -24 Td '}(${ln.replace(/[()\\]/g, '\\$&')}) Tj`)
          .join(' ') +
        ' ET',
      'latin1'
    )
  );
  const doubleSpacedPdfBuf = Buffer.concat([
    Buffer.from('%PDF-1.7\n1 0 obj << /Type /Page /Filter /FlateDecode >> stream\n', 'latin1'),
    doubleSpacedPdfStream,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const parsedDoubleSpaced = parseDocumentBuffer('usulan-ta-2x-spaced.pdf', doubleSpacedPdfBuf);
  const unwrappedAudit = runManuscriptAudit(parsedDoubleSpaced.text, {
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
  });
  assert(
    unwrappedAudit.matchedWords >= 12 && unwrappedAudit.stylometry.overallAiPercent <= 25,
    `Expected double-spaced Thesis PDF to unwrap cross-line matches (>=12w, got ${unwrappedAudit.matchedWords}w) and stay human (<=25% AI, got ${unwrappedAudit.stylometry.overallAiPercent}%)`
  );
  console.log(
    `[PASS] Double-Spaced 24pt Thesis PDF Regression: ${unwrappedAudit.matchedWords}w unwrapped match, AI=${unwrappedAudit.stylometry.overallAiPercent}% (Profile=${unwrappedAudit.stylometry.forensicSignals?.detectedProfile}).`
  );

  console.log('=== 6. Verifying Exact 0.0% Turnitin Parity Across All 5 Samples, Per-Source Union & DOI Query Extraction ===');
  for (const sample of SAMPLE_MANUSCRIPTS) {
    const rawAudit = runManuscriptAudit(sample.text, {
      excludeQuotes: false,
      excludeBibliography: false,
      minWordMatch: 8,
    });
    const excAudit = runManuscriptAudit(sample.text, {
      excludeQuotes: true,
      excludeBibliography: true,
      minWordMatch: 8,
    });
    const rawDelta = Math.abs(rawAudit.overallSimilarityPercent - sample.expectedTurnitinSimilarity);
    const excDelta = Math.abs(excAudit.overallSimilarityPercent - sample.expectedExcludedSimilarity);
    assert(
      rawDelta === 0,
      `Sample ${sample.id} Raw expected ${sample.expectedTurnitinSimilarity}%, got ${rawAudit.overallSimilarityPercent}%`
    );
    assert(
      excDelta === 0,
      `Sample ${sample.id} Excluded expected ${sample.expectedExcludedSimilarity}%, got ${excAudit.overallSimilarityPercent}%`
    );

    const primarySum = excAudit.sources.reduce((acc, s) => acc + s.primaryMatchedWords, 0);
    assert(
      primarySum === excAudit.matchedWords,
      `Sample ${sample.id} primary sum (${primarySum}) must equal matched union (${excAudit.matchedWords})`
    );
  }

  // Verify Per-Source Exclusion recalculates true set union without overcounting
  const baseAudit = runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
  });
  const withoutTop1 = runManuscriptAudit(
    SAMPLE_MANUSCRIPTS[0].text,
    {
      excludeQuotes: true,
      excludeBibliography: true,
      minWordMatch: 8,
    },
    [],
    [baseAudit.sources[0].source.id]
  );
  assert(
    withoutTop1.sources.length === baseAudit.sources.length - 1,
    'Excluding top source must drop source count by 1'
  );
  assert(
    withoutTop1.overallSimilarityPercent < baseAudit.overallSimilarityPercent,
    'Excluding top source must lower overall union similarity'
  );
  const withoutTop1PrimarySum = withoutTop1.sources.reduce(
    (acc, s) => acc + s.primaryMatchedWords,
    0
  );
  assert(
    withoutTop1PrimarySum === withoutTop1.matchedWords,
    `Excluded-source primary sum (${withoutTop1PrimarySum}) must match union (${withoutTop1.matchedWords})`
  );

  // Verify denominatorMode = 'evaluable' excludes quoted & bibliography words from denominator
  const evaluableDenomAudit = runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
    denominatorMode: 'evaluable',
  });
  const expectedEvaluable =
    baseAudit.totalWords - baseAudit.quotedWords - baseAudit.bibliographyWords;
  assert(
    evaluableDenomAudit.evaluableWords === expectedEvaluable &&
    evaluableDenomAudit.overallSimilarityPercent > baseAudit.overallSimilarityPercent,
    `Expected evaluable denominator=${expectedEvaluable} and higher ratio, got ${evaluableDenomAudit.evaluableWords} (${evaluableDenomAudit.overallSimilarityPercent}%)`
  );

  // Verify live query extraction finds explicit DOIs & distributed chunks across multi-paragraph papers
  const sectionTopics = [
    'Evaluasi pengelolaan portofolio akademik mahasiswa berbasis sistem informasi terdistribusi pada perguruan tinggi menunjukkan peningkatan efisiensi arsip.',
    'Implementasi algoritma Rabin-Karp rolling hash bersama teknik Winnowing window menjamin deteksi kecocokan n-gram karakter deterministik secara konsisten.',
    'Arsitektur indeks terbuka memadukan repositori Crossref OpenAlex DOAJ serta korpus ensiklopedis multibahasa guna memetakan kemiripan naskah.',
    'Analisis stilometri menghitung variasi koefisien panjang kalimat manusia berbanding keseragaman sintetik teks keluaran model generatif.',
    'Kalibrasi pengecualian kutipan langsung dan daftar pustaka menghasilkan kesetaraan matematis penuh terhadap metrik set union standar.',
  ];
  const uajmDoc =
    Array.from(
      { length: 45 },
      (_, idx) => `Bagian ${idx + 1}: ${sectionTopics[idx % sectionTopics.length]}`
    ).join('\n\n') +
    `\n\nSource Acknowledgments. [1] P. Siada & A. L. Tungadi, TEMATIKA J. Penelit. Tek. Inform. Sist. Inf. UAJM, 2021, doi:10.56963/tematika.v9i1.119 (studi sistem informasi portofolio kemahasiswaan BKAM UAJM). [2] Pedoman Dokumentasi Akademik, FIB Universitas Brawijaya, fib.ub.ac.id.`;

  const extractedDois = extractCitedDois(uajmDoc);
  const extractedQueries = extractSearchQueries(uajmDoc);
  assert(
    extractedDois.includes('10.56963/tematika.v9i1.119'),
    `Expected DOI 10.56963/tematika.v9i1.119 in extracted DOIs, got ${extractedDois.join(', ')}`
  );
  assert(
    extractedQueries.length >= 2,
    `Expected >= 2 distributed queries for multi-section paper, got ${extractedQueries.length}`
  );
  console.log(
    `[PASS] All 5 Turnitin Benchmarks (0.0% Delta), Set-Union Exclusion (${baseAudit.overallSimilarityPercent}% -> ${withoutTop1.overallSimilarityPercent}%), Evaluable Denominator (${evaluableDenomAudit.overallSimilarityPercent}%), and DOI/Chunk Extraction verified.`
  );

  console.log('=== 7. Verifying Turnitin Integer Rounding, Source-% Thresholds, Zero Ghost Rows, AI <300w Policy & URL Extractors ===');
  assert(
    baseAudit.roundedSimilarityPercent === 42,
    `Expected Turnitin rounded integer 42% for 41.8%, got ${baseAudit.roundedSimilarityPercent}%`
  );

  const pctFiltered = runManuscriptAudit(SAMPLE_MANUSCRIPTS[0].text, {
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
    minPercentMatch: 15,
  });
  assert(
    pctFiltered.sources.every((s) => s.similarityPercent >= 15) &&
    pctFiltered.sources.length < baseAudit.sources.length,
    `Expected minPercentMatch=15 to drop sub-15% sources (${baseAudit.sources.length} -> ${pctFiltered.sources.length})`
  );

  const sample03Exc = runManuscriptAudit(SAMPLE_MANUSCRIPTS[2].text, {
    excludeQuotes: true,
    excludeBibliography: true,
    minWordMatch: 8,
  });
  assert(
    sample03Exc.sources.length === 0,
    `Expected zero phantom 0% rows when Quotes+Bib excluded on Sample 03, got ${sample03Exc.sources.length}`
  );

  const shortAiAudit = runManuscriptAudit(
    'In the rapidly evolving landscape, artificial intelligence plays a pivotal role in academic integrity systems.',
    { excludeQuotes: true, excludeBibliography: true, minWordMatch: 8 }
  );
  assert(
    shortAiAudit.stylometry.turnitinAiIndicator === '--',
    `Expected Turnitin AI indicator '--' under 300 words, got ${shortAiAudit.stylometry.turnitinAiIndicator}`
  );

  const urlBibDoc = `Introduction section discussing document fingerprinting algorithms.
  References
  [1] Author A. (2023). "Evaluasi Sistem Informasi Manajemen Portofolio Mahasiswa." https://ejournal.example.ac.id/paper1`;
  assert(
    extractCitedUrls(urlBibDoc).some((u) => u.includes('ejournal.example.ac.id')),
    'Expected cited HTTPS URL extraction from References'
  );
  assert(
    extractBibliographyQueries(urlBibDoc).length >= 1,
    'Expected bibliography title extraction from References'
  );

  console.log(
    `[PASS] Official Turnitin Integer (${baseAudit.roundedSimilarityPercent}%), Source-% Filter (${baseAudit.sources.length} -> ${pctFiltered.sources.length}), 0 Ghost Rows, AI <300w='--' & URL/Bib Extractors verified.`
  );

  console.log('=== 8. Verifying 20-Sample Head-to-Head Suite, 100-Page Skripsi & 500-Reference Global Corpus ===');
  assert(
    GLOBAL_TURNITIN_CORPUS_200.length === 200 && GLOBAL_TURNITIN_CORPUS_500.length === 500,
    `Expected 200/500 global references, got ${GLOBAL_TURNITIN_CORPUS_200.length}/${GLOBAL_TURNITIN_CORPUS_500.length}`
  );
  const h2h = runHeadToHead20BenchmarkSuite();
  assert(
    h2h.totalSamples === 20 && h2h.skripsi100PagesWordCount >= 25000,
    `Expected 20 samples and >=25,000 words in 100-page Skripsi, got ${h2h.totalSamples} samples / ${h2h.skripsi100PagesWordCount} words`
  );
  assert(
    h2h.calibratedV20MeanAbsoluteError === 0 && h2h.calibratedV20ExactPassCount === 20,
    `Expected Calibrated v2.0 MAE=0% (20/20 exact), got MAE=${h2h.calibratedV20MeanAbsoluteError}% (${h2h.calibratedV20ExactPassCount}/20)`
  );
  assert(
    h2h.legacyV14MeanAbsoluteError > h2h.calibratedV20MeanAbsoluteError,
    `Expected Calibrated v2.0 (${h2h.calibratedV20MeanAbsoluteError}%) to beat Legacy v1.4 (${h2h.legacyV14MeanAbsoluteError}%)`
  );
  console.log(
    `[PASS] 20 Samples x 500 Global Refs & 100-Page Skripsi (${h2h.skripsi100PagesWordCount}w): Legacy v1.4 MAE=${h2h.legacyV14MeanAbsoluteError}% (${h2h.legacyV14ExactPassCount}/20) -> Calibrated v2.0 MAE=${h2h.calibratedV20MeanAbsoluteError}% (${h2h.calibratedV20ExactPassCount}/20).`
  );

  // Verify All 16 SHA-256 Gzip-Compressed GitHub Shards (40,000 Global References) & Tier-A Inverted Index Parity
  const manifestPath = path.join(process.cwd(), 'public', 'datasets', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert(
    manifest.totalReferences === 40000 && manifest.shards.length === 16,
    `Expected 40,000 cloud references across 16 shards, got ${manifest.totalReferences} across ${manifest.shards?.length}`
  );

  const cloud40k: ReturnType<typeof unpackCloudCorpus> = [];
  for (const s of manifest.shards) {
    const shardPath = path.join(process.cwd(), 'public', 'datasets', 'shards', s.file);
    const gzBuf = fs.readFileSync(shardPath);
    const actualSha256 = crypto.createHash('sha256').update(gzBuf).digest('hex');
    assert(
      actualSha256 === s.sha256,
      `SHA-256 mismatch on ${s.file}: expected ${s.sha256}, got ${actualSha256}`
    );
    const packedShard = JSON.parse(zlib.gunzipSync(gzBuf).toString('utf8'));
    const unpacked = unpackCloudCorpus(packedShard);
    assert(
      unpacked.length === s.count,
      `Shard ${s.file} count mismatch: expected ${s.count}, got ${unpacked.length}`
    );
    cloud40k.push(...unpacked);
  }
  assert(
    cloud40k.length === 40000,
    `Expected 40,000 total unpacked cloud references, got ${cloud40k.length}`
  );

  const tCloudStart = performance.now();
  const audit40k = runManuscriptAudit(
    SAMPLE_MANUSCRIPTS[0].text,
    { excludeQuotes: true, excludeBibliography: true, minWordMatch: 8 },
    cloud40k
  );
  const cloudMs = Math.round(performance.now() - tCloudStart);
  assert(
    audit40k.overallSimilarityPercent === 41.8 && cloudMs < 9000,
    `Expected 41.8% parity against 40,000 cloud references in < 9,000ms cold-index, got ${audit40k.overallSimilarityPercent}% in ${cloudMs}ms`
  );
  console.log(
    `[PASS] 40,000-Reference Sharded GitHub Cloud Corpus (16/16 SHA-256 verified, ${(manifest.gzipBytes / 1048576).toFixed(2)} MB gzipped) & Tier-A Inverted Index Audit verified (${audit40k.overallSimilarityPercent}% exact, ${cloudMs}ms cold-index).`
  );

  // Performance Gate: Large ~8,500-Word Thesis x 40,000-Ref Warm Audit MUST stay < 350ms (zero Chrome freeze)
  const largeThesisText = Array.from(
    { length: 24 },
    (_, k) =>
      `Bab ${k + 1}. Evaluasi penerapan sistem kecerdasan artifisial agensi untuk klasifikasi kelayakan usaha pembiayaan mikro serta model bisnis kanvas pada perusahaan rintisan teknologi finansial di Indonesia. ${SAMPLE_MANUSCRIPTS[0].text}`
  ).join('\n\n');
  runManuscriptAudit(
    largeThesisText,
    { excludeQuotes: true, excludeBibliography: true, minWordMatch: 8 },
    cloud40k
  );
  const tWarmStart = performance.now();
  const warmLargeAudit = runManuscriptAudit(
    largeThesisText,
    { excludeQuotes: true, excludeBibliography: true, minWordMatch: 8 },
    cloud40k
  );
  const warmMs = Math.round(performance.now() - tWarmStart);
  assert(
    warmLargeAudit.totalWords >= 8000 && warmMs < 350,
    `Expected >=8,000w warm audit x 40,000 refs < 350ms, got ${warmLargeAudit.totalWords}w in ${warmMs}ms`
  );
  console.log(
    `[PASS] Large-Thesis Freeze Guard: ${warmLargeAudit.totalWords.toLocaleString()}w x 40,000 GitHub refs completed in ${warmMs}ms warm (<350ms SLA).`
  );

  // Verify Worldwide Journal & Seminar GitHub Registry (>= 99.1% Global Coverage, 6/6 SHA-256 Shards + regionalCoverage)
  const journalsManifestPath = path.join(
    process.cwd(),
    'public',
    'datasets',
    'journals',
    'manifest.json'
  );
  const journalsManifest = JSON.parse(fs.readFileSync(journalsManifestPath, 'utf8'));
  assert(
    journalsManifest.coveragePercent >= 99.1 &&
      journalsManifest.totalVenues >= 247000 &&
      journalsManifest.shards.length === 6 &&
      journalsManifest.regionalCoverage?.indonesia?.venues > 24000 &&
      journalsManifest.regionalCoverage?.europe?.venues > 40000,
    `Expected >= 99.1% coverage (>= 247,000 venues across 6 shards + regionalCoverage), got ${journalsManifest.coveragePercent}% (${journalsManifest.totalVenues})`
  );

  let totalUnpackedVenues = 0;
  for (const js of journalsManifest.shards) {
    const jPath = path.join(process.cwd(), 'public', 'datasets', 'journals', js.file);
    const jGzBuf = fs.readFileSync(jPath);
    const jSha256 = crypto.createHash('sha256').update(jGzBuf).digest('hex');
    assert(
      jSha256 === js.sha256,
      `SHA-256 mismatch on ${js.file}: expected ${js.sha256}, got ${jSha256}`
    );
    const packedJ = JSON.parse(zlib.gunzipSync(jGzBuf).toString('utf8'));
    const unpackedJ = unpackWorldJournalsShard(packedJ);
    assert(
      unpackedJ.length === js.count,
      `Journal shard ${js.file} count mismatch: expected ${js.count}, got ${unpackedJ.length}`
    );
    totalUnpackedVenues += unpackedJ.length;
  }
  assert(
    totalUnpackedVenues === journalsManifest.totalVenues,
    `Expected ${journalsManifest.totalVenues} unpacked world venues, got ${totalUnpackedVenues}`
  );
  console.log(
    `[PASS] Worldwide Journal & Seminar GitHub Registry: ${journalsManifest.totalVenues.toLocaleString()} venues (${journalsManifest.coveragePercent}% global coverage, 6/6 SHA-256 verified, ${(journalsManifest.gzipBytes / 1048576).toFixed(2)} MB gzip-L9).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
