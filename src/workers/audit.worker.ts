/// <reference lib="webworker" />

import type { CorpusSource } from '../lib/corpus';
import {
  crossVerifyDocumentVenues,
  loadVerifiedShardedCloudCorpus,
  loadVerifiedWorldJournalsShards,
  WorldJournalsManifest,
  WorldJournalVenue,
} from '../lib/cloud-corpus-loader';
import {
  prewarmInvertedIndexChunk,
  runManuscriptAudit,
} from '../lib/similarity-engine';
import type {
  WorkerInMessage,
  WorkerOutMessage,
} from '../lib/audit-worker-protocol';

let workerCloudSources: CorpusSource[] = [];
let workerWorldVenues: WorldJournalVenue[] = [];
let workerJournalsManifest: WorldJournalsManifest | null = null;
let lastAuditParams: Extract<WorkerInMessage, { type: 'RUN_AUDIT' }> | null = null;

function post(msg: WorkerOutMessage) {
  self.postMessage(msg);
}

function executeAndPostAudit(params: Extract<WorkerInMessage, { type: 'RUN_AUDIT' }>) {
  const t0 = performance.now();
  const audit = runManuscriptAudit(
    params.text,
    params.exclusions,
    [...workerCloudSources, ...params.customSources, ...params.extraFetchedSources],
    params.excludedSourceIds
  );
  const verifiedCitedVenues = crossVerifyDocumentVenues(params.text, workerWorldVenues);
  const computeMs = Math.max(1, Math.round(performance.now() - t0));

  post({
    type: 'AUDIT_RESULT',
    requestId: params.requestId,
    audit,
    verifiedCitedVenues,
    computeMs,
    indexedRefCount: workerCloudSources.length,
  });
}

self.addEventListener('message', async (ev: MessageEvent<WorkerInMessage>) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'RUN_AUDIT') {
    lastAuditParams = msg;
    executeAndPostAudit(msg);
    return;
  }

  if (msg.type === 'INIT_CLOUD') {
    loadVerifiedWorldJournalsShards({ preferGitHubRaw: true, maxShards: 1 })
      .then((res) => {
        if (res.manifest) workerJournalsManifest = res.manifest;
        if (res.venues.length > 0) workerWorldVenues = res.venues;
        post({
          type: 'VENUES_UPDATED',
          manifest: workerJournalsManifest,
          loadedVenueCount: workerWorldVenues.length,
          verifiedCitedVenues: lastAuditParams
            ? crossVerifyDocumentVenues(lastAuditParams.text, workerWorldVenues)
            : [],
        });
      })
      .catch(() => {});

    loadVerifiedShardedCloudCorpus({
      preferGitHubRaw: true,
      onShardLoaded: (partial) => {
        post({
          type: 'CLOUD_STATUS',
          origin: partial.origin,
          verified: partial.allSha256Verified,
          shards: partial.verifications,
          indexedRefCount: partial.sources.length,
        });
      },
    })
      .then((res) => {
        if (res.sources.length === 0) return;
        workerCloudSources = res.sources;

        // Prewarm the entire 40,000-abstract FNV-1a inverted index inside the Worker thread
        let cursor = 0;
        while (cursor < res.sources.length) {
          cursor = prewarmInvertedIndexChunk(res.sources, cursor, 1500);
        }

        post({
          type: 'CLOUD_STATUS',
          origin: res.origin,
          verified: res.allSha256Verified,
          shards: res.verifications,
          indexedRefCount: res.sources.length,
        });

        if (lastAuditParams) {
          executeAndPostAudit(lastAuditParams);
        }
      })
      .catch(() => {});
    return;
  }

  if (msg.type === 'LOAD_ALL_VENUES') {
    try {
      const full = await loadVerifiedWorldJournalsShards({ preferGitHubRaw: true });
      if (full.manifest) workerJournalsManifest = full.manifest;
      if (full.venues.length > 0) workerWorldVenues = full.venues;
      post({
        type: 'VENUES_UPDATED',
        manifest: workerJournalsManifest,
        loadedVenueCount: workerWorldVenues.length,
        verifiedCitedVenues: lastAuditParams
          ? crossVerifyDocumentVenues(lastAuditParams.text, workerWorldVenues)
          : [],
        loadingAllDone: true,
      });
    } catch {
      post({
        type: 'VENUES_UPDATED',
        manifest: workerJournalsManifest,
        loadedVenueCount: workerWorldVenues.length,
        verifiedCitedVenues: lastAuditParams
          ? crossVerifyDocumentVenues(lastAuditParams.text, workerWorldVenues)
          : [],
        loadingAllDone: true,
      });
    }
  }
});

