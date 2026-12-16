import type { ActiveService, OpsRuntimeHelpers, RuntimeConfig } from "./types.js";

export async function findLocalActiveService(
  helpers: OpsRuntimeHelpers,
  config: RuntimeConfig,
): Promise<ActiveService | null> {
  const record = helpers.readRuntimeRecord(config.dataDir);
  if (!record || !helpers.isProcessAlive(record.pid)) return null;
  try {
    const health = await helpers.fetchHealth({ host: record.host, port: record.port }, 1500);
    if (!health.ok) return null;
    return {
      health,
      config: { ...config, host: record.host, port: record.port },
      record,
    };
  } catch {
    return null;
  }
}
