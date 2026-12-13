import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useAuthStatus } from "../api/queries";
import { LoadingScreen } from "./LoadingScreen";

export function AuthGate({ children }: { children: ReactNode }) {
  const { data, isPending, isError, refetch } = useAuthStatus();

  if (isPending && !data) return <LoadingScreen label="正在检查登录状态…" />;
  if (isError && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-semibold text-slate-800">无法连接到本地服务</p>
          <p className="mt-1 text-sm text-slate-500">请确认服务已启动，然后重试。</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            重试
          </button>
        </div>
      </div>
    );
  }
  if (data?.setupRequired) return <Navigate to="/setup" replace />;
  if (!data?.authenticated) return <Navigate to="/login" replace />;
  return children;
}
