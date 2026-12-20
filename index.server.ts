import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  credentialStatusRpc,
  sub2apiSettings,
  testConnectionRpc,
} from "./shared/contracts.js";
import { listAllAccounts, resolveConfig } from "./server/sub2api.js";
import { createSub2ApiUsageSource } from "./server/usage.js";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(sub2apiSettings);

  server.registerUsageSource(createSub2ApiUsageSource(settings));

  server.handle(credentialStatusRpc, async () => {
    const cfg = await resolveConfig(settings);
    return { source: cfg.source, baseUrl: cfg.baseUrl };
  });

  server.handle(testConnectionRpc, async (input) => {
    const cfg = await resolveConfig(settings, input);
    if (!cfg.adminApiKey) {
      return {
        ok: false,
        message: "Enter an Admin API Key for this Sub2API URL.",
      };
    }
    try {
      const accounts = await listAllAccounts(cfg.baseUrl, cfg.adminApiKey);
      const openAi = accounts.filter((a) => a.platform === "openai");
      const active = openAi.filter((a) => a.status === "active" && a.schedulable);
      const paused = openAi.length - active.length;
      return {
        ok: true,
        message: `Connected to ${cfg.baseUrl}: ${active.length} active schedulable, ${paused} paused (${openAi.length} OpenAI accounts total).`,
        totalOpenAiAccounts: openAi.length,
        activeSchedulableAccounts: active.length,
        pausedAccounts: paused,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  });

  return () => {};
}
