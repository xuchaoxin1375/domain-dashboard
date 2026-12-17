export function resolveRestartPollState(input: {
  healthy: boolean;
  startedAt: string | null;
  previousStartedAt: string | null;
  downSeen: boolean;
  elapsedMs: number;
}): { reload: boolean; downSeen: boolean } {
  const downSeen = input.downSeen || !input.healthy;
  if (!input.healthy) return { reload: false, downSeen };
  const previous = input.previousStartedAt;
  if (typeof previous === "string" && previous.length > 0) {
    const changed =
      typeof input.startedAt === "string" &&
      input.startedAt.length > 0 &&
      input.startedAt !== previous;
    return { reload: changed, downSeen };
  }
  return { reload: downSeen || input.elapsedMs >= 5000, downSeen };
}
