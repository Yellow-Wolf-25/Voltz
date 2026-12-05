"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  Lock,
  SearchCheck,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { BACKEND_URL } from "@/context/VoltContext";
import { MatchCommitmentBatch, MatchVerificationResult } from "@/lib/types";

export function MatchVerifierCard() {
  const [batches, setBatches] = useState<MatchCommitmentBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [customLeafHash, setCustomLeafHash] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<MatchVerificationResult | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v2/commitments`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.batches)) {
          setBatches(json.batches);
          if (json.batches.length > 0 && !selectedBatchId) {
            const first = json.batches[0] as MatchCommitmentBatch;
            setSelectedBatchId(first.batchId);
            setSelectedMatchId(first.sampleMatchIds?.[0] || "");
          }
        }
      }
    } catch {
      // backend offline
    } finally {
      setLoading(false);
    }
  }, [selectedBatchId]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const activeBatch = batches.find((b) => b.batchId === selectedBatchId) ?? batches[0];

  const handleSelectBatch = (batch: MatchCommitmentBatch) => {
    setSelectedBatchId(batch.batchId);
    setSelectedMatchId(batch.sampleMatchIds?.[0] || "");
    setCustomLeafHash("");
    setResult(null);
    setErrorText(null);
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // ignore clipboard error
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch) return;
    setVerifying(true);
    setErrorText(null);
    setResult(null);
    try {
      const payload: Record<string, unknown> = {
        batchId: activeBatch.batchId,
        matchId: selectedMatchId.trim() || undefined,
      };
      if (customLeafHash.trim()) {
        payload.leafHash = customLeafHash.trim();
      }
      const res = await fetch(`${BACKEND_URL}/api/v2/commitments/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as MatchVerificationResult;
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Verification request failed");
      }
      setResult(json);
    } catch (err) {
      setErrorText((err as Error).message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section
      aria-label="2-Hour Match Commitment Proof Verifier"
      className="volt-card p-5 sm:p-6"
    >
      {/* Header */}
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--volt-border)] bg-[var(--volt-soft)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--volt-text-accent)]">
            <Lock className="h-3.5 w-3.5" />
            2h On-Chain Merkle Commitments · 15-Day Pruning
          </div>
          <h2 className="text-lg font-bold text-[var(--text-primary)] sm:text-xl">
            Verifiable Offchain Match Commitment Audit
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Every 2 hours, Voltz anchors a SHA-256 Merkle root of all offchain CLOB matches on Solana. Raw order rows are automatically pruned after 15 days while compact inclusion proofs remain permanently verifiable.
          </p>
        </div>
      </div>

      {/* Published 2h Batch List */}
      <div className="mb-5">
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Published 2-Hour Commitment Batches
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
        ) : batches.length === 0 ? (
          <div className="volt-surface-elevated rounded-xl p-4 text-xs text-[var(--text-secondary)]">
            Connect to the Voltz backend to inspect live 2-hour Merkle commitment batches.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {batches.map((batch) => {
              const selected = activeBatch?.batchId === batch.batchId;
              return (
                <div
                  key={batch.batchId}
                  onClick={() => handleSelectBatch(batch)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectBatch(batch);
                    }
                  }}
                  className={`cursor-pointer rounded-2xl border p-4 transition focus-visible:outline-2 focus-visible:outline-[var(--volt)] ${
                    selected
                      ? "border-[var(--volt-border)] bg-[var(--bg-elevated)]"
                      : "border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                      {batch.batchId}
                    </span>
                    {batch.rawOrdersPruned ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--volt-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--volt-text-accent)]">
                        <Trash2 className="h-3 w-3" />
                        Raw Orders Pruned (&gt;15d)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--yes-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--yes-color)]">
                        <Clock className="h-3 w-3" />
                        Active Window
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    <span className="truncate" title={batch.merkleRoot}>
                      Root: {batch.merkleRoot.slice(0, 18)}...{batch.merkleRoot.slice(-10)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Copy Merkle root for ${batch.batchId}`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        void handleCopy(batch.merkleRoot, batch.batchId);
                      }}
                      className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {copiedId === batch.batchId ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--yes-color)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <span>{batch.matchCount} matches</span>
                    <span>Vol ${batch.totalVolumeUsd.toLocaleString()}</span>
                    <span className="font-mono">Tx {batch.onChainTxSig.slice(0, 10)}...</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inclusion Proof Verifier Form */}
      {activeBatch && (
        <form
          onSubmit={handleVerify}
          className="volt-surface-elevated space-y-4 rounded-2xl p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              <SearchCheck className="h-4 w-4 text-[var(--volt-text-accent)]" />
              Verify Match Inclusion in {activeBatch.batchId}
            </span>
            {activeBatch.rawOrdersPruned && (
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Verifies cryptographically even after raw orders are deleted
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="verifier-match-select"
                className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                Committed Match ID
              </label>
              <select
                id="verifier-match-select"
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--volt)] focus:outline-none"
              >
                {activeBatch.sampleMatchIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="verifier-custom-leaf"
                className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                Optional: Override Leaf Hash (64-hex to test tamper rejection)
              </label>
              <input
                id="verifier-custom-leaf"
                type="text"
                placeholder="Leave blank to use committed match leaf"
                value={customLeafHash}
                onChange={(e) => setCustomLeafHash(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--volt)] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={verifying}
            className="volt-btn inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-60"
          >
            <FileCheck2 className="h-4 w-4" />
            {verifying ? "Verifying SHA-256 Proof..." : "Verify Inclusion Proof"}
          </button>

          {errorText && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[rgba(234,57,67,0.35)] bg-[var(--no-soft)] p-3 text-xs font-medium text-[var(--no-color)]"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {errorText}
            </div>
          )}

          {result && (
            <div
              role="status"
              className={`space-y-2 rounded-xl border p-3.5 text-xs ${
                result.verified
                  ? "border-[rgba(22,199,132,0.4)] bg-[var(--yes-soft)]"
                  : "border-[rgba(234,57,67,0.4)] bg-[var(--no-soft)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${
                    result.verified ? "text-[var(--yes-color)]" : "text-[var(--no-color)]"
                  }`}
                >
                  {result.verified ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      INCLUSION PROOF VERIFIED
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-4 w-4" />
                      PROOF MISMATCH / TAMPERED LEAF REJECTED
                    </>
                  )}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {result.proofSteps} Merkle steps
                </span>
              </div>

              <div className="space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                <div className="truncate">Leaf Hash: {result.leafHash}</div>
                <div className="truncate">Computed : {result.computedRoot}</div>
                <div className="truncate">Anchored : {result.merkleRoot}</div>
              </div>

              {result.rawOrdersPruned && result.verified && (
                <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                  Confirmed: Historical match verified after 15-day raw order pruning.
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </section>
  );
}
