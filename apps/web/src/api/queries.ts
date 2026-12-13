import type {
  AccountSummary,
  DomainDetail,
  DomainListResponse,
  DomainSummary,
  StatsSummary,
} from "@domain-dashboard/shared";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

export const authStatusQueryOptions = queryOptions({
  queryKey: ["auth", "status"],
  queryFn: () => api.get<{ setupRequired: boolean; authenticated: boolean }>("/api/v1/auth/status"),
  staleTime: 10_000,
});

export const csrfTokenQueryOptions = queryOptions({
  queryKey: ["auth", "me"],
  queryFn: () => api.get<{ authenticated: boolean; csrfToken: string }>("/api/v1/auth/me"),
  staleTime: 30_000,
  retry: false,
});

export function useAuthStatus() {
  return useQuery(authStatusQueryOptions);
}

export function useCsrfToken() {
  return useQuery(csrfTokenQueryOptions);
}

export const statsQueryOptions = (filters: URLSearchParams) =>
  queryOptions({
    queryKey: ["stats", "summary", filters.toString()],
    queryFn: () => api.get<StatsSummary>(`/api/v1/domains/stats/summary?${filters.toString()}`),
    staleTime: 30_000,
  });

export function useStatsSummary(filters: URLSearchParams) {
  return useQuery(statsQueryOptions(filters));
}

export const domainsQueryOptions = (params: URLSearchParams) =>
  queryOptions({
    queryKey: ["domains", params.toString()],
    queryFn: () => api.get<DomainListResponse>(`/api/v1/domains?${params.toString()}`),
    staleTime: 30_000,
  });

export function useDomains(params: URLSearchParams) {
  return useQuery(domainsQueryOptions(params));
}

export function useDomainDetail(id: string | null) {
  return useQuery({
    queryKey: ["domains", id],
    queryFn: () => api.get<DomainDetail>(`/api/v1/domains/${encodeURIComponent(id ?? "")}`),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
}

export function useAccounts() {
  return useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.get<AccountSummary[]>("/api/v1/accounts"),
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api.post<{ ok: boolean }>("/api/v1/auth/login", { password }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
    },
  });
}

export function useSetup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api.post<{ ok: boolean }>("/api/v1/auth/setup", { password }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const token = queryClient.getQueryData<{ csrfToken: string }>(["auth", "me"])?.csrfToken;
      await api.post("/api/v1/auth/logout", undefined, token);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      await queryClient.removeQueries({ queryKey: ["domains"] });
    },
  });
}

export type { DomainDetail, DomainListResponse, DomainSummary };
