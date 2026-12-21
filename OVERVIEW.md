# Sub2API Usage

The Sub2API card in Paseo Usage shows separate Codex and Claude quota pools. The same report is available in `paseo usage`.

## How it works

The plugin groups active, schedulable accounts by platform. OpenAI accounts contribute to Codex Pool. Anthropic OAuth and setup-token accounts contribute to Claude Pool using five-hour and weekly usage samples collected by Sub2API. Windows with unknown utilization are skipped. Each window averages the reporting accounts in its pool with equal weight. The reset time is the earliest reported reset among accounts with usage, falling back to all accounts in that window. Today's totals cover both pools.

## Setup

Use Paseo 0.20.3 or later with a Sub2API instance reachable from the daemon. Enable plugins on that host. In **Settings → Plugins → Sub2API Usage**, enter the Sub2API base URL and a scoped read-only Admin API Key. Grant `accounts.read` for the account list, `openai.quota.read` for Codex and `accounts.usage.read` for Claude. Add `accounts.stats.read` for today's request and token totals.

Select **Test connection** to check account listing, then **Save connection** and refresh Usage. To associate Sub2API with chat usage popovers and `paseo usage --agent`, select the exact Paseo provider(s) routed through this Sub2API instance under **Linked Providers**. Session association is disabled when no provider is selected, and the plugin never guesses by base URL or provider name. Newly added providers apply to newly opened or reopened sessions, while unselecting takes effect immediately. Turn on **Show per-account rows** to see account names and individual limits. Turn off **Only schedulable accounts** to include paused and inactive accounts.

## Credentials and data access

The daemon uses the first configured key in this order, paired with its server URL.

1. Paseo host settings.
2. `$PASEO_HOME/plugin-data/sub2api-usage/credentials.json` with fields `baseUrl` and `adminApiKey`. The default home is `~/.paseo`.
3. The daemon environment variables `SUB2API_BASE_URL` and `SUB2API_ADMIN_API_KEY`.

The default URL is `http://127.0.0.1:28080` on the daemon host. Use HTTPS for a remote instance. The daemon sends the key in the `x-api-key` header to the configured Sub2API Admin API. Refreshes read account details and quotas and send selected account IDs to the daily stats endpoint. The plugin rejects redirects and caches reports through Paseo for five minutes. For sessions opened with a selected provider, an `agent.open.before` hook sets the non-sensitive `PASEO_SUB2API_USAGE_PROVIDER` environment variable so session usage discovery matches only explicitly linked providers.
