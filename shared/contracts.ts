import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const defaultBaseUrl = "http://127.0.0.1:28080";

export function normalizeBaseUrl(raw?: string): string {
  const trimmed = raw?.trim().replace(/\/+$/, "") || defaultBaseUrl;
  return trimmed.replace(/\/v1$/i, "");
}

export const sub2apiSettings = defineSettings({
  id: "config",
  scope: "host",
  version: 1,
  schema: z.object({
    baseUrl: z.string().default(""),
    adminApiKey: z.string().default(""),
    onlySchedulable: z.boolean().default(true),
    showPerAccountWindows: z.boolean().default(false),
  }),
});

export const credentialStatusRpc = defineRpc({
  name: "sub2api.credential_status",
  input: z.object({}),
  output: z.object({
    source: z.enum(["settings", "file", "env", "none"]),
    baseUrl: z.string(),
  }),
});

export const testConnectionRpc = defineRpc({
  name: "sub2api.test_connection",
  input: z.object({
    baseUrl: z.string().optional(),
    adminApiKey: z.string().optional(),
  }),
  output: z.object({
    ok: z.boolean(),
    message: z.string(),
    totalOpenAiAccounts: z.number().optional(),
    activeSchedulableAccounts: z.number().optional(),
    pausedAccounts: z.number().optional(),
  }),
});
