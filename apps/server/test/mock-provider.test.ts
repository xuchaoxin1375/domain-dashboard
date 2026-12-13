import { describe, expect, it } from "vitest";
import { MOCK_ACCOUNTS } from "../src/providers/mock/config.js";
import { MockNameAllocator, MockProvider } from "../src/providers/mock/mock.js";

const FQDN = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*$/;

describe("MockProvider", () => {
  it("generates 1,000 deterministic domains across the mock accounts", async () => {
    const allocator = new MockNameAllocator();
    const names = new Set<string>();
    let count = 0;
    for (const account of MOCK_ACCOUNTS) {
      const provider = new MockProvider(account, allocator);
      for await (const domain of provider.listDomains({ accountKey: account.key })) {
        expect(names.has(domain.name)).toBe(false);
        names.add(domain.name);
        expect(domain.provider).toBe(account.provider);
        expect(domain.tld).toMatch(/^[a-z]{2,}$/);
        expect(domain.nameservers.length).toBeGreaterThanOrEqual(2);
        for (const nameserver of domain.nameservers) {
          expect(nameserver.host).toMatch(FQDN);
        }
        count += 1;
      }
    }
    expect(count).toBe(1000);
  });

  it("returns stable details and nameserver reads", async () => {
    const allocator = new MockNameAllocator();
    const account = MOCK_ACCOUNTS[0];
    if (!account) throw new Error("Missing mock account");
    const provider = new MockProvider(account, allocator);
    const firstDomain = provider.snapshot()[0];
    expect(firstDomain).toBeDefined();
    if (!firstDomain) throw new Error("Missing generated domain");
    const first = await provider.getDomain({ accountKey: account.key }, firstDomain.name);
    const second = await provider.getDomain({ accountKey: account.key }, firstDomain.name);
    expect(second).toEqual(first);
    const state = await provider.nameservers?.read?.({ accountKey: account.key }, first.name);
    expect(state?.hosts).toEqual(first.nameservers.map((nameserver) => nameserver.host));
  });

  it("reports a healthy mock connection without network access", async () => {
    const allocator = new MockNameAllocator();
    const account = MOCK_ACCOUNTS[0];
    if (!account) throw new Error("Missing mock account");
    const provider = new MockProvider(account, allocator);
    const result = await provider.testConnection({ accountKey: account.key });
    expect(result.ok).toBe(true);
    expect(result.detail).toContain("Mock");
  });
});
