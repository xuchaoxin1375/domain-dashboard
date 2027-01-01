export {
  isListViewMode,
  type ListViewMode,
  readStoredListViewMode,
  resolveListViewMode,
  type ViewModeStorage,
  writeStoredListViewMode,
} from "@table-kit/core";

export const DOMAINS_VIEW_MODE_STORAGE_KEY = "domain-dashboard.domains-view-mode.v1";
export const ACCOUNTS_VIEW_MODE_STORAGE_KEY = "domain-dashboard.accounts-view-mode.v1";
