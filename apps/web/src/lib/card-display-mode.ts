export {
  type CardDisplayMode,
  type CardDisplayModeStorage,
  isCardDisplayMode,
  readStoredCardDisplayMode,
  resolveCardDisplayMode,
  writeStoredCardDisplayMode,
} from "@table-kit/core";

export const DOMAINS_CARD_DISPLAY_MODE_STORAGE_KEY =
  "domain-dashboard.domains-card-display-mode.v1";
export const ACCOUNTS_CARD_DISPLAY_MODE_STORAGE_KEY =
  "domain-dashboard.accounts-card-display-mode.v1";
