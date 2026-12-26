import type { DomainMatchResponse, WhoisLookupResult } from "@domain-dashboard/shared";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client.js";
import { useDomainMatch, useWhoisLookup } from "../api/queries.js";
import { Icon } from "../lib/icons.js";
import {
  describeRegistryReferenceLocalMatch,
  describeRegistryReferenceRefreshFailure,
  describeRegistryReferenceResult,
  isSuccessfulWhoisReferenceResult,
  type RegistryReferenceCandidate,
  type RegistryReferenceLocalStage,
  type RegistryReferenceLocalView,
} from "../lib/registry-reference.js";
import { WhoisDetails } from "./WhoisDetails.js";

interface LocalMatchQueryLike {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  data?: DomainMatchResponse;
  error: unknown;
}

function localMatchView(
  query: LocalMatchQueryLike,
  domain: string,
  stage: RegistryReferenceLocalStage,
): RegistryReferenceLocalView {
  const status = query.isPending ? "pending" : query.isError ? "error" : "success";
  const errorMessage =
    status === "error"
      ? query.error instanceof ApiError
        ? query.error.message
        : "本地核对请求失败，请稍后重试。"
      : null;
  return describeRegistryReferenceLocalMatch(domain, stage, {
    status,
    data: query.data,
    errorMessage,
    isFetching: query.isFetching,
  });
}

function requestFailureMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "无法完成请求，请检查网络连接后重试。";
}

export function UnlistedDomainRegistryReference({
  candidate,
  onOpenLocalDomain,
}: {
  candidate: RegistryReferenceCandidate;
  onOpenLocalDomain: (id: string) => void;
}) {
  const normalizedDomain = candidate.normalized;
  const [result, setResult] = useState<WhoisLookupResult | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [pendingMode, setPendingMode] = useState<"initial" | "refresh" | null>(null);
  const lookup = useWhoisLookup();
  const busyRef = useRef(false);
  const requestSeqRef = useRef(0);
  const titleId = useId();

  const initialLocal = useDomainMatch(normalizedDomain);
  const resultLocalDomain =
    result && result.status !== "invalid" && result.domain !== normalizedDomain
      ? result.domain
      : null;
  const resultLocal = useDomainMatch(resultLocalDomain);
  const activeLocal = resultLocalDomain ? resultLocal : initialLocal;
  const activeLocalDomain = resultLocalDomain ?? normalizedDomain;

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      busyRef.current = false;
    };
  }, []);

  async function runLookup(mode: "initial" | "refresh") {
    if (busyRef.current) return;
    if (mode === "refresh" && !result) return;
    const refreshing = mode === "refresh";
    const requestDomain = refreshing ? (result?.domain ?? normalizedDomain) : normalizedDomain;
    const previousResult = result;
    busyRef.current = true;
    const sequence = ++requestSeqRef.current;
    setPendingMode(mode);
    if (refreshing) {
      setRefreshError(null);
    } else {
      setRequestError(null);
    }

    try {
      const response = refreshing
        ? await lookup.mutateAsync({ domain: requestDomain, refresh: true })
        : await lookup.mutateAsync({ domain: requestDomain });
      if (sequence !== requestSeqRef.current) return;
      if (refreshing && previousResult && !isSuccessfulWhoisReferenceResult(response)) {
        setRefreshError(describeRegistryReferenceRefreshFailure(response));
        return;
      }
      setResult(response);
      setRequestError(null);
      setRefreshError(null);
    } catch (error) {
      if (sequence !== requestSeqRef.current) return;
      const message = requestFailureMessage(error);
      if (refreshing && previousResult) {
        setRefreshError(message);
      } else {
        setRequestError(message);
      }
    } finally {
      if (sequence === requestSeqRef.current) {
        busyRef.current = false;
        setPendingMode(null);
      }
    }
  }

  function retryLocalMatch(query: LocalMatchQueryLike & { refetch: () => Promise<unknown> }) {
    if (query.isFetching) return;
    void query.refetch();
  }

  function renderLocalAssociation(
    view: RegistryReferenceLocalView,
    query: LocalMatchQueryLike & { refetch: () => Promise<unknown> },
  ) {
    if (view.kind === "pending") {
      return (
        <div className="callout" role="status">
          <Icon name="loader" size={14} className="spin" /> {view.message}
        </div>
      );
    }
    if (view.kind === "error") {
      return (
        <div className="alert alert-warning" role="status">
          <Icon name="alert" size={16} />
          <div style={{ minWidth: 0 }}>
            <strong>{view.message}</strong>
            {view.detail ? (
              <>
                <br />
                {view.detail}
              </>
            ) : null}
            <div style={{ marginTop: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                aria-disabled={view.retrying || undefined}
                onClick={() => retryLocalMatch(query)}
              >
                <Icon
                  name={view.retrying ? "loader" : "refresh"}
                  size={13}
                  className={view.retrying ? "spin" : undefined}
                />
                {view.retrying ? "核对中…" : "重试核对"}
              </button>
            </div>
          </div>
        </div>
      );
    }
    if (view.kind === "hit") {
      return (
        <div
          className="callout"
          role="status"
          style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8 }}
        >
          <div>
            <strong>{view.message}</strong>
            {view.count > 1 ? (
              <>
                <br />
                <span className="field-help">
                  同名记录分布在多个本地账号，将打开第一条；可清除筛选后在本地列表查看全部{" "}
                  {view.count} 条记录。
                </span>
              </>
            ) : null}
          </div>
          <div>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => onOpenLocalDomain(view.primaryId)}
            >
              <Icon name="globe" size={13} /> 打开本地详情
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="callout" role="status">
        <strong>{view.message}</strong>
      </div>
    );
  }

  const initialView = localMatchView(initialLocal, normalizedDomain, "initial");
  const resultView = result ? describeRegistryReferenceResult(result, candidate) : null;
  const resultLocalView = result ? localMatchView(activeLocal, activeLocalDomain, "result") : null;
  const showInitialQueryAction =
    !result && (initialView.kind === "missing" || initialView.kind === "error");
  const queryPending = pendingMode === "initial";

  return (
    <section
      aria-label={`注册局参考：${normalizedDomain}`}
      style={{
        width: "100%",
        maxWidth: 820,
        minWidth: 0,
        marginTop: 16,
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: 12,
        textAlign: "left",
        overflowWrap: "anywhere",
      }}
    >
      <div className="sr-only" role="status">
        {resultView?.announce ?? ""}
      </div>

      {!result && initialView.kind === "missing" ? (
        <div className="callout" role="note">
          当前本地列表没有匹配记录；<strong>本地未收录不代表域名未注册</strong>
          。可按需查询注册局公开信息参考，查询结果只在本页展示，不会加入本地列表。
        </div>
      ) : null}
      {!result && initialView.kind !== "hit" && candidate.transformed ? (
        <div className="field-help">
          将按归一化域名 <span className="mono">{normalizedDomain}</span> 查询。
        </div>
      ) : null}

      {!result ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            gap: 10,
            minWidth: 0,
          }}
        >
          {initialView.kind === "missing" ? (
            <div className="field-help">{initialView.message}。</div>
          ) : (
            renderLocalAssociation(initialView, initialLocal)
          )}

          {queryPending ? (
            <div className="meta-line" role="status">
              <Icon name="loader" size={13} className="spin" /> 正在查询注册局参考…
            </div>
          ) : null}

          {requestError ? (
            <div className="alert alert-danger" role="alert">
              <Icon name="alertCircle" size={16} />
              <div style={{ minWidth: 0 }}>
                <strong>注册局查询请求失败</strong>
                <br />
                {requestError}
              </div>
            </div>
          ) : null}

          {showInitialQueryAction ? (
            <div>
              <button
                className="btn btn-secondary"
                type="button"
                aria-disabled={pendingMode !== null || undefined}
                onClick={() => void runLookup("initial")}
              >
                <Icon
                  name={queryPending ? "loader" : requestError ? "refresh" : "search"}
                  size={14}
                  className={queryPending ? "spin" : undefined}
                />
                {queryPending ? "查询中…" : requestError ? "重试" : "查询注册局参考"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {result && resultView && resultLocalView ? (
        <section
          className="card"
          aria-labelledby={titleId}
          style={{ width: "100%", maxWidth: "100%", minWidth: 0, overflowWrap: "anywhere" }}
        >
          <div
            className="card-header"
            style={{ flexWrap: "wrap", alignItems: "center", minWidth: 0 }}
          >
            <div style={{ minWidth: 0 }}>
              <div className="card-title mono" id={titleId} style={{ overflowWrap: "anywhere" }}>
                {resultView.domain}
              </div>
              <div className="card-subtitle">注册局公开数据参考 · 仅本次页面展示</div>
            </div>
            {resultView.showRefresh ? (
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                aria-disabled={pendingMode !== null || undefined}
                onClick={() => void runLookup("refresh")}
              >
                <Icon
                  name={pendingMode === "refresh" ? "loader" : "refresh"}
                  size={13}
                  className={pendingMode === "refresh" ? "spin" : undefined}
                />
                {pendingMode === "refresh" ? "查询中…" : "重新查询"}
              </button>
            ) : null}
          </div>

          <div
            className="card-body"
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 12,
              minWidth: 0,
            }}
          >
            {pendingMode === "refresh" ? (
              <div className="meta-line" role="status">
                <Icon name="loader" size={13} className="spin" /> 正在重新查询 {result.domain}…
              </div>
            ) : null}

            {refreshError ? (
              <div className="alert alert-danger" role="alert">
                <Icon name="alertCircle" size={16} />
                <div style={{ minWidth: 0 }}>
                  <strong>重新查询失败，保留上次结果：</strong>
                  {refreshError}
                </div>
              </div>
            ) : null}

            {resultView.normalizedNotice ? (
              <div className="field-help">
                <Icon name="info" size={13} /> {resultView.normalizedNotice}。
              </div>
            ) : null}

            {resultView.alert ? (
              <div className={`alert alert-${resultView.alert.tone}`} role="alert">
                <Icon name="alert" size={16} />
                <div style={{ minWidth: 0 }}>
                  <strong>{resultView.alert.title}</strong>
                  <br />
                  {resultView.alert.body}
                </div>
              </div>
            ) : null}

            {resultView.disclaimer ? (
              <div className="callout" role="note">
                {resultView.disclaimer}
              </div>
            ) : null}

            {resultView.showLocalAssociation ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1fr)",
                  gap: 6,
                  minWidth: 0,
                }}
              >
                <div className="field-label">本地收录状态</div>
                {renderLocalAssociation(resultLocalView, activeLocal)}
              </div>
            ) : null}

            <div className="registry-reference-details">
              <WhoisDetails result={result} />
            </div>

            {resultView.showWhoisPageLink ? (
              <div
                className="panel-actions"
                style={{ flexWrap: "wrap", justifyContent: "flex-start", marginTop: 0 }}
              >
                <Link
                  className="btn btn-secondary btn-sm"
                  to={`/whois?domain=${encodeURIComponent(resultView.domain)}`}
                >
                  <Icon name="search" size={13} /> 在注册局查询页打开
                </Link>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </section>
  );
}
