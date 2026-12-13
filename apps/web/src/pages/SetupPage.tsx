import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useAuthStatus, useSetup } from "../api/queries";
import { PublicLayout } from "../components/PublicLayout";

export function SetupPage() {
  const navigate = useNavigate();
  const authStatus = useAuthStatus();
  const setup = useSetup();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authStatus.data?.setupRequired) navigate("/login", { replace: true });
  }, [authStatus.data, navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError("密码至少需要 10 个字符。");
      return;
    }
    if (password !== confirm) {
      setError("两次输入的密码不一致。");
      return;
    }
    try {
      await setup.mutateAsync(password);
      navigate("/", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "设置失败，请稍后重试。");
    }
  }

  return (
    <PublicLayout>
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">First run</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">创建本地密码</h1>
        <p className="mt-1 text-sm text-slate-500">
          这个密码用于保护本机面板，之后可在设置中更换。
        </p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">密码</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
            placeholder="至少 10 个字符"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">确认密码</span>
          <input
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
            placeholder="再次输入密码"
          />
        </label>
        {error ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        ) : null}
        <button
          type="submit"
          disabled={setup.isPending || password.length < 10 || confirm.length === 0}
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {setup.isPending ? "创建中…" : "创建密码并进入面板"}
        </button>
      </form>
    </PublicLayout>
  );
}
