import { NavLink, Outlet, useNavigate } from "react-router";
import { useCsrfToken, useLogout } from "../api/queries";

export function RootLayout() {
  const navigate = useNavigate();
  const logout = useLogout();
  const csrf = useCsrfToken();
  const showLogout = !csrf.isError;

  function handleLogout() {
    logout.mutate(undefined, {
      onSuccess: () => navigate("/login", { replace: true }),
    });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white"
              aria-hidden="true"
            >
              D
            </div>
            <div>
              <p className="text-sm font-semibold leading-tight text-slate-900">Domain Dashboard</p>
              <p className="text-xs leading-tight text-slate-500">本地单用户域名面板</p>
            </div>
          </div>
          <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-100"}`
              }
            >
              总览
            </NavLink>
            <NavLink
              to="/domains"
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-100"}`
              }
            >
              域名
            </NavLink>
          </nav>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
              只读优先
            </span>
            {showLogout ? (
              <button
                type="button"
                onClick={handleLogout}
                disabled={logout.isPending || csrf.isPending}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                {logout.isPending ? "退出中…" : "退出登录"}
              </button>
            ) : null}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        <Outlet />
      </main>
    </div>
  );
}
