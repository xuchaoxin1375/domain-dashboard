import type {
  AccountCreate,
  AccountUpdate,
  DomainListQuery,
  DomainMatchRequest,
  NameserverApplyRequest,
  NameserverPreviewRequest,
} from "@domain-dashboard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyNameservers,
  createAccount,
  exportDomains,
  getAccounts,
  getAuthStatus,
  getDomain,
  getDomains,
  getOperation,
  getStats,
  matchDomains,
  previewNameservers,
  syncAccount,
  testAccount,
  updateAccount,
} from "./client.js";

export function useAuthStatus() {
  return useQuery({
    queryKey: ["auth"],
    queryFn: getAuthStatus,
    retry: false,
    staleTime: 30_000,
  });
}

export function useAccounts() {
  return useQuery({ queryKey: ["accounts"], queryFn: getAccounts });
}

export function useDomains(filters: DomainListQuery) {
  return useQuery({
    queryKey: ["domains", filters],
    queryFn: () => getDomains(filters),
    placeholderData: (previous) => previous,
  });
}

export function useStats(filters: Partial<DomainListQuery>) {
  return useQuery({
    queryKey: ["stats", filters],
    queryFn: () => getStats(filters),
  });
}

export function useDomain(id: string | null) {
  return useQuery({
    queryKey: ["domain", id],
    queryFn: () => getDomain(id as string),
    enabled: Boolean(id),
  });
}

export function useCreateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountCreate) => createAccount(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AccountUpdate }) => updateAccount(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useTestAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => testAccount(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
  });
}

export function useSyncAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => syncAccount(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function usePreviewNameservers() {
  return useMutation({
    mutationFn: (input: NameserverPreviewRequest) => previewNameservers(input),
  });
}

export function useMatchDomains() {
  return useMutation({
    mutationFn: (input: DomainMatchRequest) => matchDomains(input),
  });
}

export function useApplyNameservers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: NameserverApplyRequest; key: string }) =>
      applyNameservers(input, key),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["domain"] });
      void queryClient.invalidateQueries({ queryKey: ["domains"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useOperation(id: string | null) {
  return useQuery({
    queryKey: ["operation", id],
    queryFn: () => getOperation(id as string),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && ["succeeded", "partial", "failed", "interrupted"].includes(status)
        ? false
        : 1000;
    },
  });
}

export function useExportDomains() {
  return useMutation({
    mutationFn: (
      filters: Partial<DomainListQuery> & { scope?: "filtered" | "selected"; ids?: string },
    ) => exportDomains(filters),
  });
}
