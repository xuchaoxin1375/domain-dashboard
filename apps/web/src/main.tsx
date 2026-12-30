import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App.js";
import { PageErrorBoundary } from "./components/PageErrorBoundary.js";
import { ToastProvider } from "./components/ToastProvider.js";
import { installVitePreloadRecovery } from "./lib/chunk-recovery.js";
import { initializeTheme } from "./lib/theme.js";
import "./styles.css";

initializeTheme();
installVitePreloadRecovery(window);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <PageErrorBoundary variant="root">
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </PageErrorBoundary>
  </React.StrictMode>,
);
