import { Icon } from "../lib/icons.js";
import type { DirectoryValidationState } from "../lib/use-account-directory-validation.js";

export function DirectoryValidationFeedback({
  id,
  state,
  serverError = null,
  onRetry,
}: {
  id: string;
  state: DirectoryValidationState;
  serverError?: string | null;
  onRetry?: () => void;
}) {
  if (state.phase === "checking") {
    return (
      <p className="directory-feedback is-checking" id={id}>
        <Icon name="loader" size={14} className="spin" />
        <span>正在校验目录…</span>
      </p>
    );
  }

  if (serverError) {
    return (
      <p className="directory-feedback is-invalid" id={id}>
        <Icon name="alertCircle" size={14} />
        <span>{serverError}</span>
      </p>
    );
  }

  if (state.phase === "valid") {
    const count = state.result.csvFileCount ?? 0;
    const countText = count > 0 ? `包含 ${count} 个 CSV 文件` : "当前没有 CSV 文件";
    const showResolvedPath = state.result.directory !== state.result.input;
    return (
      <div className="directory-feedback is-valid" id={id}>
        <Icon name="checkCircle" size={14} />
        <div className="directory-feedback-body">
          <p>目录可用，{countText}</p>
          {showResolvedPath ? (
            <p className="directory-feedback-meta">
              解析为 <code title={state.result.directory}>{state.result.directory}</code>
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  if (state.phase === "invalid") {
    return (
      <p className="directory-feedback is-invalid" id={id}>
        <Icon name="alertCircle" size={14} />
        <span>{state.message}</span>
      </p>
    );
  }

  if (state.phase === "error") {
    return (
      <div className="directory-feedback is-error" id={id}>
        <Icon name="alertCircle" size={14} />
        <span>{state.message}</span>
        {onRetry ? (
          <button className="btn-link" type="button" onClick={onRetry}>
            重试
          </button>
        ) : null}
      </div>
    );
  }

  return null;
}
