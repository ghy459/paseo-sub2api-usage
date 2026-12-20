import type { PluginSettings } from "@getpaseo/plugin/server";
import {
  balanceToneFromRemaining,
  hashAccountKey,
  toneFromUsedPct,
  unavailable,
  windowFromUsedPct,
  type UsageAccount,
  type UsageBalance,
  type UsageDetail,
  type UsageReport,
  type UsageScope,
  type UsageSourceRegistration,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";
import { z } from "zod";
import { normalizeBaseUrl, type sub2apiSettings } from "../shared/contracts.js";
import {
  fetchAccountQuota,
  fetchTodayStatsBatch,
  isActive,
  listAllAccounts,
  resolveConfig,
  Sub2ApiAuthError,
  supportsQuota,
  type Sub2ApiAccount,
  type Sub2ApiQuotaData,
  type Sub2ApiQuotaWindow,
} from "./sub2api.js";

const usageInputSchema = z.strictObject({
  target: z.literal("pool"),
});

interface WindowBucketMeta {
  key: string;
  label: string;
  shortLabel: string;
  durationSeconds?: number;
  order: number;
}

interface AccountQuotaResult {
  account: Sub2ApiAccount;
  quota: Sub2ApiQuotaData | null;
  error?: string;
}

function classifyWindow(
  win: Sub2ApiQuotaWindow,
  slot: "primary" | "secondary",
): WindowBucketMeta {
  const sec = win.limit_window_seconds ?? null;
  if (sec === 18_000) {
    return { key: "5h", label: "5h", shortLabel: "5h", durationSeconds: 18_000, order: 1 };
  }
  if (sec === 604_800) {
    return { key: "7d", label: "Weekly", shortLabel: "wk", durationSeconds: 604_800, order: 2 };
  }
  if (sec === 2_592_000) {
    return { key: "30d", label: "Monthly", shortLabel: "mo", durationSeconds: 2_592_000, order: 3 };
  }
  if (sec && sec > 0) {
    if (sec >= 86_400 && sec % 86_400 === 0) {
      const days = sec / 86_400;
      return {
        key: `${days}d`,
        label: `${days}d`,
        shortLabel: `${days}d`,
        durationSeconds: sec,
        order: 10 + days,
      };
    }
    const hours = Math.max(1, Math.round(sec / 3600));
    return {
      key: `${hours}h`,
      label: `${hours}h`,
      shortLabel: `${hours}h`,
      durationSeconds: sec,
      order: 5 + hours / 100,
    };
  }
  return {
    key: slot,
    label: slot === "primary" ? "Primary" : "Secondary",
    shortLabel: slot === "primary" ? "1st" : "2nd",
    order: slot === "primary" ? 50 : 51,
  };
}

function toIsoReset(resetAt: number | null | undefined): string | null {
  if (resetAt == null || !Number.isFinite(resetAt) || resetAt <= 0) return null;
  return new Date(resetAt * 1000).toISOString();
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000_000) return `${(tokens / 1_000_000_000).toFixed(2)}B`;
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return String(tokens);
}

function accountDisplayName(account: Sub2ApiAccount): string {
  const name = account.name.trim();
  const base = name || `Account #${account.id}`;
  return isActive(account) ? base : `${base} [paused]`;
}

function parseNumericBalance(value: number | string | null | undefined): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const num = Number(value);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

export function createSub2ApiUsageSource(
  settings: PluginSettings<typeof sub2apiSettings.schema>,
): UsageSourceRegistration {
  return {
    id: "sub2api",
    label: "Sub2API",
    icon: "icon.svg",
    providers: ["sub2api", "codex", "claude"],
    input: usageInputSchema,
    refresh: "automatic",
    cacheTtlMs: 300_000,

    async discover(scope: UsageScope): Promise<UsageAccount[]> {
      const cfg = await resolveConfig(settings);
      if (scope.kind === "session") {
        if (!cfg.adminApiKey) return [];
        const sessionBaseUrl = (scope.provider === "claude"
          ? scope.env.ANTHROPIC_BASE_URL
          : scope.env.OPENAI_BASE_URL)?.trim();
        const matchesSub2ApiBase =
          Boolean(sessionBaseUrl) && normalizeBaseUrl(sessionBaseUrl) === cfg.baseUrl;
        const matchesProvider =
          scope.provider === "sub2api" ||
          ((scope.provider === "codex" || scope.provider === "claude") && matchesSub2ApiBase);
        if (!matchesProvider) return [];
      }
      const key = `sub2api-${hashAccountKey(cfg.baseUrl).slice(0, 16)}`;
      return [
        {
          key,
          provider: "sub2api",
          input: { target: "pool" },
        },
      ];
    },

    async fetch(rawInput: unknown): Promise<UsageReport> {
      usageInputSchema.parse(rawInput);
      const cfg = await resolveConfig(settings);
      if (!cfg.adminApiKey) {
        return unavailable({
          kind: "no_quota",
          detail:
            "Set a Sub2API Admin API Key in Settings → Plugins → Sub2API Usage.",
        });
      }

      let allAccounts: Sub2ApiAccount[];
      try {
        allAccounts = await listAllAccounts(cfg.baseUrl, cfg.adminApiKey);
      } catch (error) {
        if (error instanceof Sub2ApiAuthError) {
          return unavailable({ kind: "rejected", status: error.status, refreshedBy: "Sub2API" });
        }
        return {
          status: "error",
          error: error instanceof Error ? error.message : String(error),
        };
      }

      const supported = allAccounts
        .filter(supportsQuota)
        .sort((a, b) => a.id - b.id);
      const active = supported.filter(isActive);
      const selected = cfg.onlySchedulable ? active : supported;
      if (selected.length === 0) {
        return unavailable({
          kind: "no_quota",
          detail: cfg.onlySchedulable
            ? "No schedulable Codex or Claude accounts in Sub2API."
            : "No supported Codex or Claude accounts found in Sub2API.",
        });
      }

      const [quotaSettled, todayStats] = await Promise.all([
        Promise.allSettled(
          selected.map(async (account): Promise<AccountQuotaResult> => {
            const quota = await fetchAccountQuota(cfg.baseUrl, cfg.adminApiKey, account);
            return quota ? { account, quota } : { account, quota, error: "No quota data available" };
          }),
        ),
        fetchTodayStatsBatch(
          cfg.baseUrl,
          cfg.adminApiKey,
          selected.map((account) => account.id),
        ),
      ]);

      const results: AccountQuotaResult[] = quotaSettled.map((entry, index) => {
        const account = selected[index]!;
        if (entry.status === "fulfilled") return entry.value;
        const errMsg =
          entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
        return { account, quota: null, error: errMsg };
      });

      const succeeded = results.filter((item) => item.quota !== null);
      const failed = results.filter((item) => item.quota === null);

      if (succeeded.length === 0) {
        const firstErr = failed[0]?.error ?? "Failed to query account quotas from Sub2API.";
        return { status: "error", error: firstErr };
      }

      // Group IDs describe routing. Each account contributes once to its platform's pool.
      const buckets = new Map<
        string,
        {
          pool: "Codex" | "Claude";
          meta: WindowBucketMeta;
          entries: Array<{ usedPct: number; resetAt: number | null }>;
        }
      >();

      const perAccountWindows: UsageWindow[] = [];
      let totalResetCredits = 0;
      let hasResetCreditsField = false;
      let totalCreditsBalance = 0;
      let hasPositiveCredits = false;

      for (const item of succeeded) {
        const quota = item.quota!;
        const pool = item.account.platform === "anthropic" ? "Claude" : "Codex";

        if (quota.rate_limit_reset_credits?.available_count != null) {
          hasResetCreditsField = true;
          totalResetCredits += quota.rate_limit_reset_credits.available_count;
        }
        const creditBal = parseNumericBalance(quota.credits?.balance);
        if (creditBal !== null && creditBal > 0) {
          hasPositiveCredits = true;
          totalCreditsBalance += creditBal;
        }

        const acctLabel = accountDisplayName(item.account);
        const slots: Array<["primary" | "secondary", Sub2ApiQuotaWindow | null | undefined]> = [
          ["primary", quota.rate_limit?.primary_window],
          ["secondary", quota.rate_limit?.secondary_window],
        ];

        for (const [slot, win] of slots) {
          if (!win || win.used_percent == null || !Number.isFinite(win.used_percent)) continue;
          const meta = classifyWindow(win, slot);
          const resetAt =
            win.reset_at != null && Number.isFinite(win.reset_at) && win.reset_at > 0
              ? win.reset_at
              : null;

          const bucketKey = `${pool}:${meta.key}`;
          const existing = buckets.get(bucketKey);
          if (existing) {
            existing.entries.push({ usedPct: win.used_percent, resetAt });
          } else {
            buckets.set(bucketKey, {
              pool,
              meta,
              entries: [{ usedPct: win.used_percent, resetAt }],
            });
          }

          if (cfg.showPerAccountWindows) {
            perAccountWindows.push(
              windowFromUsedPct({
                id: `acct_${item.account.id}_${meta.key}`,
                label: `${acctLabel} · ${meta.label}`,
                shortLabel: `${acctLabel} ${meta.shortLabel}`,
                summary: false,
                utilizationPct: round1(win.used_percent),
                durationSeconds: meta.durationSeconds,
                resetsAt: toIsoReset(resetAt),
                tone: toneFromUsedPct(win.used_percent),
              }),
            );
          }
        }
      }

      const sortedBuckets = [...buckets.values()].sort((a, b) => {
        if (a.pool !== b.pool) return a.pool === "Codex" ? -1 : 1;
        return a.meta.order - b.meta.order;
      });
      const multiplePools = new Set(sortedBuckets.map((bucket) => bucket.pool)).size > 1;
      const poolWindows: UsageWindow[] = sortedBuckets.map(({ pool, meta, entries }) => {
        const avgUsed = round1(
          entries.reduce((sum, entry) => sum + entry.usedPct, 0) / entries.length,
        );
        const withUsageResets = entries
          .filter((entry) => entry.usedPct > 0 && entry.resetAt != null)
          .map((entry) => entry.resetAt!);
        const allResets = entries
          .filter((entry) => entry.resetAt != null)
          .map((entry) => entry.resetAt!);
        const candidateResets = withUsageResets.length > 0 ? withUsageResets : allResets;
        const earliestReset =
          candidateResets.length > 0 ? Math.min(...candidateResets) : null;

        return windowFromUsedPct({
          id: pool === "Codex" ? `pool_${meta.key}` : `claude_pool_${meta.key}`,
          label: `${pool} Pool · ${meta.label}`,
          shortLabel: multiplePools ? `${pool} ${meta.shortLabel}` : meta.shortLabel,
          summary: true,
          utilizationPct: avgUsed,
          durationSeconds: meta.durationSeconds,
          resetsAt: toIsoReset(earliestReset),
          tone: toneFromUsedPct(avgUsed),
        });
      });

      const windows = [...poolWindows, ...perAccountWindows];
      if (windows.length === 0) {
        return unavailable({
          kind: "no_quota",
          detail: "Sub2API returned no quota windows for the selected accounts.",
        });
      }

      const balances: UsageBalance[] = [];
      if (hasResetCreditsField && totalResetCredits > 0) {
        balances.push({
          id: "reset_credits",
          label: "Reset credits",
          shortLabel: "reset",
          remaining: totalResetCredits,
          unit: "credits",
          tone: balanceToneFromRemaining(totalResetCredits),
        });
      }
      if (hasPositiveCredits) {
        balances.push({
          id: "credits",
          label: "Credits",
          shortLabel: "cr",
          remaining: totalCreditsBalance,
          unit: "credits",
          tone: balanceToneFromRemaining(totalCreditsBalance),
        });
      }

      const details: UsageDetail[] = [];

      const statsEntries = Object.values(todayStats);
      if (statsEntries.length > 0) {
        const totalReqs = statsEntries.reduce((sum, s) => sum + s.requests, 0);
        const totalTokens = statsEntries.reduce((sum, s) => sum + s.tokens, 0);
        details.push({
          id: "today_usage",
          label: "Today",
          value: `${totalReqs} reqs · ${formatCompactTokens(totalTokens)} tokens`,
        });
      }

      if (failed.length > 0) {
        details.push({
          id: "quota_errors",
          label: "Partial failures",
          value: cfg.showPerAccountWindows
            ? failed.map((f) => `${accountDisplayName(f.account)}: ${f.error}`).join("; ")
            : `${failed.length} of ${selected.length} quota requests failed`,
          tone: "warning",
        });
      }

      const planLabel = `${active.length} ${active.length === 1 ? "account" : "accounts"} active`;

      return {
        status: "available",
        planLabel,
        windows,
        ...(balances.length > 0 ? { balances } : {}),
        ...(details.length > 0 ? { details } : {}),
      };
    },
  };
}
