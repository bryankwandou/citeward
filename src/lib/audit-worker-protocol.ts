import type { CorpusSource } from './corpus';
import type { ExclusionOptions, IntegrityAuditResult } from './similarity-engine';
import type {
  ShardVerificationResult,
  VerifiedVenueMatch,
  WorldJournalsManifest,
} from './cloud-corpus-loader';

export type WorkerInMessage =
  | { type: 'INIT_CLOUD' }
  | { type: 'LOAD_ALL_VENUES' }
  | {
      type: 'RUN_AUDIT';
      requestId: number;
      text: string;
      exclusions: ExclusionOptions;
      customSources: CorpusSource[];
      extraFetchedSources: CorpusSource[];
      excludedSourceIds: string[];
    };

export type WorkerOutMessage =
  | {
      type: 'CLOUD_STATUS';
      origin: 'github-raw' | 'edge-cdn' | 'fallback';
      verified: boolean;
      shards: ShardVerificationResult[];
      indexedRefCount: number;
    }
  | {
      type: 'VENUES_UPDATED';
      manifest: WorldJournalsManifest | null;
      loadedVenueCount: number;
      verifiedCitedVenues: VerifiedVenueMatch[];
      loadingAllDone?: boolean;
    }
  | {
      type: 'AUDIT_RESULT';
      requestId: number;
      audit: IntegrityAuditResult;
      verifiedCitedVenues: VerifiedVenueMatch[];
      computeMs: number;
      indexedRefCount: number;
    };

