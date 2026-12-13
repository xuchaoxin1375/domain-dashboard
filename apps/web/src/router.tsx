import { createBrowserRouter, Navigate } from "react-router";
import { AuthGate } from "./components/AuthGate";
import { RootLayout } from "./components/RootLayout";
import { DashboardPage } from "./pages/DashboardPage";
import { DomainsPage } from "./pages/DomainsPage";
import { LoginPage } from "./pages/LoginPage";
import { SetupPage } from "./pages/SetupPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: (
          <AuthGate>
            <DashboardPage />
          </AuthGate>
        ),
      },
      {
        path: "domains",
        element: (
          <AuthGate>
            <DomainsPage />
          </AuthGate>
        ),
      },
      { path: "login", element: <LoginPage /> },
      { path: "setup", element: <SetupPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
