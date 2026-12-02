export interface BrowserSolanaVerificationResult {
  found: boolean;
  signature: string;
  slot?: number;
  blockTimeIso?: string;
  signer?: string;
  memoRaw?: string;
  memoParsed?: Record<string, unknown>;
  explorerUrl: string;
  error?: string;
}

export const MEMO_PROGRAM_ID_STR = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const BENCHMARK_DEVNET_SIGNATURE =
  '26yrD358WWGpB2xfiZ6Xj5cjydHVcuXqUNMnHZYAWssKK6ReFwUHXDcYTWaJUirYXAbh3fEmuMdARG5Tbgq8PtnA';

const SOLANA_DEVNET_RPC = 'https://api.devnet.solana.com';

function unixSecondsToIso(unixSeconds: number): string {
  const sec = Math.floor(unixSeconds);
  const daysSinceEpoch = Math.floor(sec / 86400);
  const remSec = sec - daysSinceEpoch * 86400;
  const hh = String(Math.floor(remSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((remSec % 3600) / 60)).padStart(2, '0');
  const ss = String(remSec % 60).padStart(2, '0');

  // Civil-from-days algorithm (Howard Hinnant, UTC without local Date clock reads)
  const z = daysSinceEpoch + 719468;
  const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const year = y + (m <= 2 ? 1 : 0);

  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(
    2,
    '0'
  )}T${hh}:${mm}:${ss}.000Z`;
}

export async function verifySolanaTxDirectInBrowser(
  signature: string
): Promise<BrowserSolanaVerificationResult> {
  const cleanSig = signature.trim();
  const explorerUrl = `https://solscan.io/tx/${cleanSig}?cluster=devnet`;
  if (!cleanSig) {
    return {
      found: false,
      signature: cleanSig,
      explorerUrl,
      error: 'Enter a base58 Solana Devnet transaction signature.',
    };
  }

  try {
    const res = await fetch(SOLANA_DEVNET_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTransaction',
        params: [cleanSig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      return {
        found: false,
        signature: cleanSig,
        explorerUrl,
        error: `Solana Devnet RPC returned HTTP ${res.status}.`,
      };
    }

    const rpc = (await res.json()) as {
      result?: {
        slot?: number;
        blockTime?: number | null;
        transaction?: {
          message?: {
            accountKeys?: Array<{ pubkey?: string; signer?: boolean } | string>;
            instructions?: Array<{
              program?: string;
              programId?: string;
              parsed?: unknown;
            }>;
          };
        };
      } | null;
      error?: { message?: string };
    };

    const tx = rpc?.result;
    if (!tx) {
      return {
        found: false,
        signature: cleanSig,
        explorerUrl,
        error: rpc?.error?.message || 'Transaction not found on Solana Devnet.',
      };
    }

    const instructions = tx.transaction?.message?.instructions || [];
    let memoRaw = '';
    for (const ix of instructions) {
      if (ix.program === 'spl-memo' || ix.programId === MEMO_PROGRAM_ID_STR) {
        memoRaw = typeof ix.parsed === 'string' ? ix.parsed : JSON.stringify(ix.parsed ?? '');
        break;
      }
    }

    let memoParsed: Record<string, unknown> | undefined;
    if (memoRaw) {
      try {
        const parsed = JSON.parse(memoRaw);
        if (parsed && typeof parsed === 'object') {
          memoParsed = parsed as Record<string, unknown>;
        }
      } catch {}
    }

    const keys = tx.transaction?.message?.accountKeys || [];
    const firstKey = keys[0];
    const signer =
      typeof firstKey === 'string' ? firstKey : typeof firstKey?.pubkey === 'string' ? firstKey.pubkey : undefined;

    return {
      found: true,
      signature: cleanSig,
      slot: tx.slot,
      blockTimeIso: typeof tx.blockTime === 'number' ? unixSecondsToIso(tx.blockTime) : undefined,
      signer,
      memoRaw,
      memoParsed,
      explorerUrl,
    };
  } catch (err) {
    return {
      found: false,
      signature: cleanSig,
      explorerUrl,
      error:
        err instanceof Error ? err.message : 'Unable to reach Solana Devnet RPC endpoint.',
    };
  }
}

export async function verifyBenchmarkSealDirectInBrowser(): Promise<BrowserSolanaVerificationResult> {
  return verifySolanaTxDirectInBrowser(BENCHMARK_DEVNET_SIGNATURE);
}

