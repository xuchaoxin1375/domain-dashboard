import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { useAuthStatus } from "./api/queries.js";
import { AppShell } from "./components/AppShell.js";
import { Icon } from "./lib/icons.js";
import { LoginPage } from "./pages/LoginPage.js";

const DashboardPage = lazy(() =>
  import("./pages/DashboardPage.js").then((module) => ({ default: module.DashboardPage })),
);
const DomainsPage = lazy(() =>
  import("./pages/DomainsPage.js").then((module) => ({ default: module.DomainsPage })),
);
const AccountsPage = lazy(() =>
  import("./pages/AccountsPage.js").then((module) => ({ default: module.AccountsPage })),
);
const NameserverWizardPage = lazy(() =>
  import("./pages/NameserverWizardPage.js").then((module) => ({
    default: module.NameserverWizardPage,
  })),
);
const NameserverBatchesPage = lazy(() =>
  import("./pages/NameserverBatchesPage.js").then((module) => ({
    default: module.NameserverBatchesPage,
  })),
);
const NameserverBatchPage = lazy(() =>
  import("./pages/NameserverBatchPage.js").then((module) => ({
    default: module.NameserverBatchPage,
  })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage.js").then((module) => ({ default: module.SettingsPage })),
);
const WhoisToolPage = lazy(() =>
  import("./pages/WhoisToolPage.js").then((module) => ({ default: module.WhoisToolPage })),
);
const TableLabPage = lazy(() =>
  import("./pages/TableLabPage.js").then((module) => ({ default: module.TableLabPage })),
);

export function App() {
  const auth = useAuthStatus();

  if (auth.isPending) {
    return (
      <div className="loader-screen">
        <Icon name="loader" size={20} className="spin" />
        正在加载本地控制台…
      </div>
    );
  }

  if (auth.isError) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <div className="alert alert-danger">
            <Icon name="alertCircle" size={16} />
            <div>
              <strong>无法连接本地服务</strong>
              <br />
              请确认服务正在运行，且当前地址和端口可访问。
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (auth.data?.authMode !== "off" && (!auth.data?.authenticated || auth.data?.setupRequired)) {
    return (
      <LoginPage
        setupRequired={Boolean(auth.data?.setupRequired)}
        setupAllowed={Boolean(auth.data?.setupAllowed)}
      />
    );
  }

  return (
    <Routes>
      <Route
        path="design/table-lab"
        element={
          <Suspense
            fallback={
              <div className="loader-screen">
                <Icon name="loader" size={20} className="spin" />
                正在加载表格实验…
              </div>
            }
          >
            <TableLabPage />
          </Suspense>
        }
      />
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="domains" element={<DomainsPage />} />
        <Route path="accounts" element={<AccountsPage />} />
        <Route path="nameservers/change" element={<NameserverWizardPage />} />
        <Route path="nameservers/batches" element={<NameserverBatchesPage />} />
        <Route path="nameservers/batches/:id" element={<NameserverBatchPage />} />
        <Route path="whois" element={<WhoisToolPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
