import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError, recoverFromChunkError } from "../lib/chunk-recovery.js";
import { Icon } from "../lib/icons.js";

interface PageErrorBoundaryProps {
  children: ReactNode;
  variant?: "root" | "route";
  resetKey?: string;
}

interface PageErrorBoundaryState {
  error: Error | null;
}

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === "string" ? value : "未知页面错误");
}

function reloadPage(): void {
  window.location.reload();
}

export class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
  override state: PageErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): PageErrorBoundaryState {
    return { error: toError(error) };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    recoverFromChunkError(error);
  }

  override componentDidUpdate(previousProps: PageErrorBoundaryProps): void {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const pageLoadFailure = isChunkLoadError(error);
    if (this.props.variant === "root") {
      return <RootErrorFallback pageLoadFailure={pageLoadFailure} />;
    }
    return <RouteErrorFallback pageLoadFailure={pageLoadFailure} />;
  }
}

function RootErrorFallback({ pageLoadFailure }: { pageLoadFailure: boolean }) {
  return (
    <div className="login-shell">
      <main className="login-card lifecycle-card" role="alert">
        <div className="login-brand">
          <span className="brand-mark" aria-hidden="true">
            D
          </span>
          <div>
            <strong>Domain Dashboard</strong>
            <span>本地域名控制台</span>
          </div>
        </div>
        <span className="lifecycle-status-icon" aria-hidden="true">
          <Icon name="alert" size={20} />
        </span>
        <h1>{pageLoadFailure ? "页面资源加载失败" : "页面显示失败"}</h1>
        <p className="login-sub">
          {pageLoadFailure
            ? "可能是页面资源已更新或本地服务暂时不可用。重新加载可获取最新页面；若仍失败，请稍后再试。"
            : "页面遇到了未预期的错误，已停止当前渲染。重新加载页面通常可以恢复。"}
        </p>
        <div className="lifecycle-actions">
          <button className="btn btn-primary" type="button" onClick={reloadPage}>
            重新加载页面
          </button>
        </div>
      </main>
    </div>
  );
}

function RouteErrorFallback({ pageLoadFailure }: { pageLoadFailure: boolean }) {
  return (
    <div className="alert alert-danger" role="alert">
      <Icon name="alertCircle" size={16} />
      <div>
        <strong>{pageLoadFailure ? "页面资源已更新或暂时无法加载" : "页面显示失败"}</strong>
        <div>
          {pageLoadFailure
            ? "当前页面可能引用了已更新的构建资源。重新加载页面可获取最新版本；未保存的输入不会保留。"
            : "页面遇到了未预期的错误，已停止当前渲染。可重新加载页面，或从侧栏切换其他页面。"}
        </div>
      </div>
      <div className="alert-action">
        <button className="btn btn-secondary btn-sm" type="button" onClick={reloadPage}>
          <Icon name="refresh" size={14} /> 重新加载页面
        </button>
      </div>
    </div>
  );
}
