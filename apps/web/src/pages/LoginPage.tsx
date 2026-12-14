import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ApiError, login, setup } from "../api/client.js";
import { Icon } from "../lib/icons.js";

export function LoginPage({
  setupRequired,
  setupAllowed,
}: {
  setupRequired: boolean;
  setupAllowed: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "setup">(setupRequired ? "setup" : "login");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (mode === "setup") {
      if (password.length === 0) {
        setError("密码不能为空。");
        return;
      }
      if (password !== confirm) {
        setError("两次输入的密码不一致。");
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === "setup") await setup(password);
      else await login(password);
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      navigate("/");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "操作失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  if (setupRequired && !setupAllowed) {
    return (
      <div className="login-shell">
        <main className="login-card">
          <div className="login-brand">
            <span className="brand-mark" aria-hidden="true">
              D
            </span>
            <div>
              <strong>Domain Dashboard</strong>
              <span>本地域名控制台</span>
            </div>
          </div>
          <h1>首次设置需要在服务器本机完成</h1>
          <p className="login-sub">
            为避免局域网内其他人抢先设置管理员密码，首次密码只能从服务器本机打开{" "}
            <code>http://127.0.0.1:8765/</code> 完成。
          </p>
          <div className="alert alert-warning">
            <Icon name="info" size={15} />
            <div>设置完成后，回到当前地址刷新页面即可登录。</div>
          </div>
          <button
            className="btn btn-primary btn-lg login-submit"
            type="button"
            onClick={() => window.location.reload()}
          >
            刷新状态
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="login-shell">
      <main className="login-card">
        <div className="login-brand">
          <span className="brand-mark" aria-hidden="true">
            D
          </span>
          <div>
            <strong>Domain Dashboard</strong>
            <span>本地域名控制台</span>
          </div>
        </div>
        <h1>{mode === "setup" ? "创建本地密码" : "登录本地控制台"}</h1>
        <p className="login-sub">
          {mode === "setup"
            ? "首次使用需要设置一个本地密码。密码只保存在本机，使用 scrypt 哈希。"
            : "使用本地管理员密码访问域名资产与 NS 变更。"}
        </p>
        <form onSubmit={(event) => void submit(event)}>
          <div className="field">
            <label htmlFor="login-password">密码</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
            />
          </div>
          {mode === "setup" ? (
            <div className="field">
              <label htmlFor="login-confirm">确认密码</label>
              <input
                id="login-confirm"
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
              />
            </div>
          ) : null}
          {error ? (
            <div className="alert alert-danger login-error">
              <Icon name="alertCircle" size={15} />
              <div>{error}</div>
            </div>
          ) : null}
          <button className="btn btn-primary btn-lg login-submit" type="submit" disabled={busy}>
            {busy ? "验证中…" : mode === "setup" ? "创建密码并进入" : "登录"}
          </button>
        </form>
        <div className="login-note">
          {mode === "setup"
            ? "密码可为任意非空字符串。设置完成后，会话 Cookie 为 HttpOnly + SameSite=Strict。"
            : "连续失败会触发限流提示，不泄露账号是否存在。"}
          <br />
          <button
            className="link-button"
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "setup" : "login");
              setError("");
              setPassword("");
              setConfirm("");
            }}
          >
            {mode === "setup" ? "返回登录" : "首次设置？创建本地密码"}
          </button>
        </div>
      </main>
    </div>
  );
}
