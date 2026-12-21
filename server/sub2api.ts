import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { PluginSettings } from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  normalizeBaseUrl,
  normalizeLinkedProviders,
  type sub2apiSettings,
} from "../shared/contracts.js";

const localCredentialsSchema = z.object({
  baseUrl: z.string().optional(),
  adminApiKey: z.string().optional(),
});

const accountSchema = z.object({
  id: z.number(),
  name: z.string().default(""),
  platform: z.string().default(""),
  type: z.string().default(""),
  status: z.string().default(""),
  schedulable: z.boolean().default(false),
  priority: z.number().optional(),
});

const accountsPageSchema = z.object({
  code: z.number().optional(),
  data: z
    .object({
      items: z.array(accountSchema).default([]),
      total: z.number().optional(),
      pages: z.number().optional(),
    })
    .optional(),
  message: z.string().optional(),
});

const quotaWindowSchema = z.object({
  used_percent: z.number().nullable().optional(),
  limit_window_seconds: z.number().nullable().optional(),
  reset_after_seconds: z.number().nullable().optional(),
  reset_at: z.number().nullable().optional(),
});

const claudeWindowSchema = z.object({
  utilization: z.number().nullish(),
  utilization_unknown: z.boolean().optional(),
  resets_at: z.string().nullish(),
});

const claudeUsageSchema = z.object({
  data: z.object({
    five_hour: claudeWindowSchema.nullish(),
    seven_day: claudeWindowSchema.nullish(),
  }).nullish(),
});

const quotaResponseSchema = z.object({
  code: z.number().optional(),
  data: z
    .object({
      plan_type: z.string().nullable().optional(),
      rate_limit: z
        .object({
          allowed: z.boolean().optional(),
          limit_reached: z.boolean().optional(),
          primary_window: quotaWindowSchema.nullish(),
          secondary_window: quotaWindowSchema.nullish(),
        })
        .nullish(),
      rate_limit_reset_credits: z
        .object({
          available_count: z.number().nullable().optional(),
        })
        .nullish(),
      credits: z
        .object({
          has_credits: z.boolean().optional(),
          unlimited: z.boolean().optional(),
          balance: z.union([z.number(), z.string()]).nullish(),
        })
        .nullish(),
      fetched_at: z.number().nullable().optional(),
    })
    .optional(),
  message: z.string().optional(),
});

const todayStatsResponseSchema = z.object({
  code: z.number().optional(),
  data: z
    .object({
      stats: z
        .record(
          z.string(),
          z.object({
            requests: z.number().default(0),
            tokens: z.number().default(0),
            cost: z.number().default(0),
          }),
        )
        .default({}),
    })
    .optional(),
});

export type Sub2ApiAccount = z.infer<typeof accountSchema>;
export type Sub2ApiQuotaWindow = z.infer<typeof quotaWindowSchema>;
export type Sub2ApiQuotaData = NonNullable<z.infer<typeof quotaResponseSchema>["data"]>;
export type Sub2ApiTodayStat = { requests: number; tokens: number; cost: number };

export function supportsQuota(account: Sub2ApiAccount): boolean {
  if (account.platform === "openai") return true;
  return account.platform === "anthropic" &&
    (account.type === "oauth" || account.type === "setup-token");
}

export function isActive(account: Sub2ApiAccount): boolean {
  return account.status === "active" && account.schedulable;
}

export interface ResolvedConfig {
  baseUrl: string;
  adminApiKey: string;
  source: "settings" | "file" | "env" | "none";
  linkedProviders: string[];
  onlySchedulable: boolean;
  showPerAccountWindows: boolean;
}

export async function readLinkedProviders(
  settings: PluginSettings<typeof sub2apiSettings.schema>,
): Promise<string[]> {
  try {
    const state = await settings.read();
    return state.status === "ready"
      ? normalizeLinkedProviders(state.values.linkedProviders)
      : [];
  } catch {
    return [];
  }
}

export class Sub2ApiAuthError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function localCredentialsPath(): string {
  const paseoHome = process.env.PASEO_HOME?.trim() || path.join(homedir(), ".paseo");
  return path.join(paseoHome, "plugin-data", "sub2api-usage", "credentials.json");
}

async function readLocalCredentialsFile(): Promise<z.infer<typeof localCredentialsSchema> | null> {
  try {
    const raw = await readFile(localCredentialsPath(), "utf8");
    const parsed = localCredentialsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function resolveConfig(
  settings: PluginSettings<typeof sub2apiSettings.schema>,
  overrides?: { baseUrl?: string; adminApiKey?: string },
): Promise<ResolvedConfig> {
  const state = await settings.read();
  const saved = state.status === "ready" ? state.values : undefined;
  let adminApiKey = saved?.adminApiKey.trim() ?? "";
  let credentialUrl = saved?.baseUrl;
  let source: ResolvedConfig["source"] = "settings";
  if (!adminApiKey) {
    const file = await readLocalCredentialsFile();
    adminApiKey = file?.adminApiKey?.trim() ?? "";
    credentialUrl = file?.baseUrl;
    source = "file";
  }
  if (!adminApiKey) {
    adminApiKey = process.env.SUB2API_ADMIN_API_KEY?.trim() ?? "";
    credentialUrl = process.env.SUB2API_BASE_URL;
    source = "env";
  }

  // A draft or saved URL alone must never redirect an existing credential.
  const baseUrl = normalizeBaseUrl(
    overrides?.baseUrl?.trim() || saved?.baseUrl.trim() || credentialUrl,
  );
  const draftKey = overrides?.adminApiKey?.trim();
  if (draftKey && draftKey !== adminApiKey) {
    adminApiKey = draftKey;
    source = "settings";
  } else if (baseUrl !== normalizeBaseUrl(credentialUrl)) {
    adminApiKey = "";
  }

  return {
    baseUrl,
    adminApiKey,
    source: adminApiKey ? source : "none",
    linkedProviders: normalizeLinkedProviders(saved?.linkedProviders),
    onlySchedulable: saved?.onlySchedulable ?? true,
    showPerAccountWindows: saved?.showPerAccountWindows ?? false,
  };
}

async function fetchJson(
  url: string,
  adminApiKey: string,
  init: RequestInit = {},
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      ...init,
      redirect: "error",
      headers: {
        "x-api-key": adminApiKey,
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
    text = await response.text();
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Sub2ApiAuthError(response.status, `Sub2API returned HTTP ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(`Sub2API returned HTTP ${response.status}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Sub2API returned non-JSON response");
  }
}

export async function listAllAccounts(
  baseUrl: string,
  adminApiKey: string,
): Promise<Sub2ApiAccount[]> {
  const all: Sub2ApiAccount[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const json = await fetchJson(
      `${baseUrl}/api/v1/admin/accounts?page=${page}&page_size=100`,
      adminApiKey,
    );
    const parsed = accountsPageSchema.parse(json);
    const items = parsed.data?.items ?? [];
    all.push(...items);
    const pages = parsed.data?.pages ?? 1;
    if (page >= pages || items.length === 0) break;
  }
  return all;
}

function claudeWindow(
  window: z.infer<typeof claudeWindowSchema> | null | undefined,
  duration: number,
): Sub2ApiQuotaWindow | null {
  if (window?.utilization == null || window.utilization_unknown) return null;
  const reset = Date.parse(window.resets_at ?? "");
  return {
    used_percent: window.utilization,
    limit_window_seconds: duration,
    reset_at: Number.isFinite(reset) ? reset / 1000 : null,
  };
}

export async function fetchAccountQuota(
  baseUrl: string,
  adminApiKey: string,
  account: Sub2ApiAccount,
): Promise<Sub2ApiQuotaData | null> {
  if (account.platform === "anthropic") {
    const json = await fetchJson(
      `${baseUrl}/api/v1/admin/accounts/${account.id}/usage?source=passive`,
      adminApiKey,
    );
    const { data } = claudeUsageSchema.parse(json);
    const primary_window = claudeWindow(data?.five_hour, 18_000);
    const secondary_window = claudeWindow(data?.seven_day, 604_800);
    if (!primary_window && !secondary_window) return null;
    return { rate_limit: { primary_window, secondary_window } };
  }
  const json = await fetchJson(
    `${baseUrl}/api/v1/admin/openai/accounts/${account.id}/quota`,
    adminApiKey,
  );
  const parsed = quotaResponseSchema.parse(json);
  return parsed.data ?? null;
}

export async function fetchTodayStatsBatch(
  baseUrl: string,
  adminApiKey: string,
  accountIds: number[],
): Promise<Record<string, Sub2ApiTodayStat>> {
  if (accountIds.length === 0) return {};
  try {
    const json = await fetchJson(`${baseUrl}/api/v1/admin/accounts/today-stats/batch`, adminApiKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account_ids: accountIds }),
    });
    const parsed = todayStatsResponseSchema.safeParse(json);
    return parsed.success ? (parsed.data.data?.stats ?? {}) : {};
  } catch {
    // Today stats are optional; missing accounts.stats.read must not break quota reporting.
    return {};
  }
}
