export function accountDataLabel(accounts: Array<{ kind: string }>): string {
  const hasLive = accounts.some((account) => account.kind === "live");
  const hasMock = accounts.some((account) => account.kind === "mock");
  if (hasLive && hasMock) return "真实 + Mock";
  if (hasLive) return "真实数据";
  if (hasMock) return "Mock 数据";
  return "本地数据";
}
