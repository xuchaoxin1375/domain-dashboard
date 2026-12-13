import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useAuthStatus, useLogin } from "../api/queries";
import { PublicLayout } from "../components/PublicLayout";

export function LoginPage() {
  const navigate = useNavigate();
  const authStatus = useAuthStatus();
  const login = useLogin();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authStatus.data?.authenticated) navigate("/", { replace: true });
    else if (authStatus.data?.setupRequired) navigate("/setup", { replace: true });
  }, [authStatus.data, navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await login.mutateAsync(password);
      navigate("/", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "登录失败，请稍后重试。");
    }
  }

  return (
    <PublicLayout>
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
          Local workspace
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">登录域名面板</h1>
        <p className="mt-1 text-sm text-slate-500">仅在本机使用，凭据不会离开这台设备。</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">密码</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
            placeholder="输入本地访问密码"
          />
        </label>
        {error ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        ) : null}
        <button
          type="submit"
          disabled={login.isPending || password.length === 0}
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {login.isPending ? "登录中…" : "登录"}
        </button>
      </form>
      <p className="mt-5 text-center text-xs text-slate-400">首次使用请先在设置页创建密码。</p>
    </PublicLayout>
  );
}
