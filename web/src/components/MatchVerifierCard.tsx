"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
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
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  SkeletonTable,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui";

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
            setSelectedBatchId(String(first.batchId));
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

  const activeBatch =
    batches.find((b) => String(b.batchId) === String(selectedBatchId)) ?? batches[0];

  const handleSelectBatch = (batch: MatchCommitmentBatch) => {
    setSelectedBatchId(String(batch.batchId));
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
    <Card
      padding="lg"
      aria-label="2-Hour Match Commitment Proof Verifier"
      className="space-y-6"
    >
      <CardHeader
        kicker="08 · CRYPTOGRAPHIC AUDIT · 2H MERKLE COMMITMENTS"
        title={
          <span>
            <span className="text-[var(--text-primary)]">Verifiable Offchain </span>
            <span className="text-[var(--text-secondary)]">Matching Audit</span>
          </span>
        }
        subtitle="Every 2 hours, Voltz anchors a domain-separated SHA-256 Merkle root (0x00 leaf / 0x01 node) to Solana via publish_batch_commitment. Raw order payloads auto-prune after 15 days while compact proofs remain permanently verifiable."
        action={
          <Badge variant="sage" dot>
            <Lock className="h-3 w-3" strokeWidth={1.6} />
            15-Day Pruning
          </Badge>
        }
      />

      {/* Published 2h Commitment Batches */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Published 2-Hour Commitment Batches
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
            {batches.length} {batches.length === 1 ? "batch" : "batches"} indexed
          </span>
        </div>

        {loading ? (
          <SkeletonTable rows={3} cols={5} />
        ) : batches.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)] p-6 text-center text-xs text-[var(--text-secondary)]">
            Connect to the Voltz backend to inspect live 2-hour Merkle commitment batches.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block rounded-xl border border-[var(--border-hairline)] overflow-hidden">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Batch ID</TableHeaderCell>
                    <TableHeaderCell>Retention State</TableHeaderCell>
                    <TableHeaderCell>Anchored Merkle Root</TableHeaderCell>
                    <TableHeaderCell className="text-right">Matches</TableHeaderCell>
                    <TableHeaderCell className="text-right">Volume</TableHeaderCell>
                    <TableHeaderCell className="text-right">Solana Tx</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {batches.map((batch) => {
                    const selected = String(activeBatch?.batchId) === String(batch.batchId);
                    const idStr = String(batch.batchId);
                    return (
                      <TableRow
                        key={idStr}
                        interactive
                        onClick={() => handleSelectBatch(batch)}
                        className={[
                          "cursor-pointer",
                          selected ? "bg-[var(--bg-elevated)]" : "",
                        ].join(" ")}
                      >
                        <TableCell className="font-mono font-medium text-[var(--text-primary)]">
                          <span className="inline-flex items-center gap-2">
                            {selected && (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-[var(--brand-dot)]"
                              />
                            )}
                            {idStr}
                          </span>
                        </TableCell>
                        <TableCell>
                          {batch.rawOrdersPruned ? (
                            <Badge variant="warn">
                              <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                              Pruned (&gt;15d)
                            </Badge>
                          ) : (
                            <Badge variant="yes" dot>
                              Active Window
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="inline-flex items-center gap-2 font-mono text-xs text-[var(--text-secondary)]">
                            <span title={batch.merkleRoot}>
                              {batch.merkleRoot.slice(0, 14)}...{batch.merkleRoot.slice(-8)}
                            </span>
                            <button
                              type="button"
                              aria-label={`Copy Merkle root for ${idStr}`}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleCopy(batch.merkleRoot, idStr);
                              }}
                              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              {copiedId === idStr ? (
                                <Check className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.8} />
                              ) : (
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                              )}
                            </button>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono">{batch.matchCount}</TableCell>
                        <TableCell className="text-right font-mono">
                          ${batch.totalVolumeUsd.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-[var(--text-muted)]">
                          {batch.onChainTxSig ? `${batch.onChainTxSig.slice(0, 10)}...` : "Pending"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Cards */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {batches.map((batch) => {
                const idStr = String(batch.batchId);
                const selected = String(activeBatch?.batchId) === idStr;
                return (
                  <div
                    key={idStr}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectBatch(batch)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectBatch(batch);
                      }
                    }}
                    className={[
                      "cursor-pointer rounded-xl border p-4 space-y-2.5 transition-colors",
                      selected
                        ? "border-[var(--border-strong)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-color)] bg-[var(--bg-page)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                        {idStr}
                      </span>
                      {batch.rawOrdersPruned ? (
                        <Badge variant="warn">
                          <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                          Pruned (&gt;15d)
                        </Badge>
                      ) : (
                        <Badge variant="yes" dot>
                          <Clock className="h-3 w-3" strokeWidth={1.6} />
                          Active
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      <span className="truncate">
                        {batch.merkleRoot.slice(0, 16)}...{batch.merkleRoot.slice(-8)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Copy Merkle root for ${idStr}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleCopy(batch.merkleRoot, idStr);
                        }}
                        className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {copiedId === idStr ? (
                          <Check className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.8} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                      <span>{batch.matchCount} matches</span>
                      <span>${batch.totalVolumeUsd.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Live Inclusion Proof Verifier Form */}
      {activeBatch && (
        <form
          onSubmit={handleVerify}
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <SearchCheck className="h-4 w-4 text-[var(--accent-sage)]" strokeWidth={1.6} />
              Verify Inclusion Proof in{" "}
              <code className="font-mono text-[var(--text-primary)]">{String(activeBatch.batchId)}</code>
            </span>
            {activeBatch.rawOrdersPruned && (
              <span className="text-[11px] text-[var(--text-secondary)]">
                Raw order rows deleted (&gt;15d) — verifying strictly against compact Merkle proof
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="verifier-match-select"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Committed Match ID
              </label>
              <select
                id="verifier-match-select"
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                {activeBatch.sampleMatchIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>

            <Input
              id="verifier-custom-leaf"
              label="Override Leaf Hash (optional)"
              mono
              type="text"
              placeholder="Leave blank to use committed match leaf"
              value={customLeafHash}
              onChange={(e) => setCustomLeafHash(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" size="md" loading={verifying}>
              <FileCheck2 className="h-4 w-4" strokeWidth={1.6} />
              {verifying ? "Verifying SHA-256 Proof..." : "Verify Inclusion Proof"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setCustomLeafHash(
                  customLeafHash ? "" : "f".repeat(64)
                )
              }
            >
              {customLeafHash ? "Clear Override" : "Inject Tampered Leaf"}
            </Button>
          </div>

          {errorText && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[var(--no-color)]/30 bg-[var(--no-bg)] p-3 text-xs font-medium text-[var(--no-color)]"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.6} />
              {errorText}
            </div>
          )}

          {result && (
            <div
              role="status"
              className={[
                "space-y-3 rounded-lg border p-4 text-xs",
                result.verified
                  ? "border-[var(--yes-color)]/30 bg-[var(--yes-bg)]"
                  : "border-[var(--no-color)]/30 bg-[var(--no-bg)]",
              ].join(" ")}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={[
                    "inline-flex items-center gap-1.5 font-medium",
                    result.verified ? "text-[var(--yes-color)]" : "text-[var(--no-color)]",
                  ].join(" ")}
                >
                  {result.verified ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" strokeWidth={1.8} />
                      INCLUSION PROOF VERIFIED
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-4 w-4" strokeWidth={1.8} />
                      PROOF MISMATCH — TAMPERED LEAF REJECTED
                    </>
                  )}
                </span>
                <Badge variant={result.verified ? "yes" : "no"}>
                  {result.proofSteps ?? "O(log N)"} Merkle steps
                </Badge>
              </div>

              <div className="space-y-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)]/80 p-3 font-mono text-[11px] text-[var(--text-secondary)]">
                <div className="truncate">
                  <span className="text-[var(--text-muted)]">Leaf Hash : </span>
                  {result.leafHash}
                </div>
                <div className="truncate">
                  <span className="text-[var(--text-muted)]">Computed  : </span>
                  {result.computedRoot}
                </div>
                <div className="truncate">
                  <span className="text-[var(--text-muted)]">Anchored  : </span>
                  {result.merkleRoot}
                </div>
              </div>

              {result.rawOrdersPruned && result.verified && (
                <div className="text-[11px] font-medium text-[var(--text-primary)]">
                  Confirmed: Historical match verified cryptographically after 15-day raw order pruning.
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </Card>
  );
}
