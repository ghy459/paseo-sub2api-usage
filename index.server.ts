import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  SUB2API_USAGE_PROVIDER_ENV,
  credentialStatusRpc,
  sub2apiSettings,
  testConnectionRpc,
} from "./shared/contracts.js";
import {
  isActive,
  listAllAccounts,
  readLinkedProviders,
  resolveConfig,
  supportsQuota,
} from "./server/sub2api.js";
import { createSub2ApiUsageSource } from "./server/usage.js";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(sub2apiSettings);

  server.registerUsageSource(createSub2ApiUsageSource(settings));

  server.addHook("agent.open.before", async ({ request }) => {
    const linkedProviders = await readLinkedProviders(settings);
    if (!linkedProviders.includes(request.provider)) {
      if (SUB2API_USAGE_PROVIDER_ENV in request.env) {
        const env = { ...request.env };
        delete env[SUB2API_USAGE_PROVIDER_ENV];
        return { ...request, env };
      }
      return;
    }
    return {
      ...request,
      env: {
        ...request.env,
        [SUB2API_USAGE_PROVIDER_ENV]: request.provider,
      },
    };
  });

  server.handle(credentialStatusRpc, async () => {
    const cfg = await resolveConfig(settings);
    return { source: cfg.source, baseUrl: cfg.baseUrl };
  });

  server.handle(testConnectionRpc, async (input) => {
    const cfg = await resolveConfig(settings, input);
    if (!cfg.adminApiKey) {
      return {
        ok: false,
        code: "missing_key" as const,
        baseUrl: cfg.baseUrl,
        message: "Enter an Admin API Key for this Sub2API URL.",
      };
    }
    try {
      const accounts = (await listAllAccounts(cfg.baseUrl, cfg.adminApiKey)).filter(supportsQuota);
      const active = accounts.filter(isActive);
      const paused = accounts.length - active.length;
      return {
        ok: true,
        code: "connected" as const,
        baseUrl: cfg.baseUrl,
        message: `Connected to ${cfg.baseUrl}. Active: ${active.length}. Paused or inactive: ${paused}.`,
        totalOpenAiAccounts: accounts.filter((account) => account.platform === "openai").length,
        activeSchedulableAccounts: active.length,
        pausedAccounts: paused,
      };
    } catch (error) {
      return {
        ok: false,
        code: "error" as const,
        baseUrl: cfg.baseUrl,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  });

  return () => {};
}
