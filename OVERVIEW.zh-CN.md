# Sub2API 用量

在 Paseo 的 Usage 面板中，Sub2API 卡片分别展示 Codex 和 Claude 账号池的剩余额度。也可以通过 `paseo usage` 查看。

## 统计方式

默认按平台汇总活跃且已开启调度的账号。OpenAI 账号归入 Codex Pool，Anthropic 的 OAuth 和 setup-token 账号归入 Claude Pool。Claude 使用 Sub2API 已采集的 5 小时和每周数据，跳过使用率未知的窗口。各池独立计算每个窗口的百分比平均值，不同套餐权重相同。重置时间优先取已有消耗的账号中最早的时间。今日用量合计涵盖两个池。

## 配置

使用 Paseo 0.20.3 或更高版本，在运行插件的主机上启用插件。打开 **Settings → Plugins → Sub2API Usage**，填写该主机可访问的 Sub2API 地址和只读管理密钥。账号列表需要 `accounts.read`，Codex 需要 `openai.quota.read`，Claude 需要 `accounts.usage.read`。如需今日请求数和 Token 总量，再授予 `accounts.stats.read`。

点击 **Test connection** 检查账号列表访问权限，再点 **Save connection**，然后刷新 Usage 即可查看全局额度卡片。如需在聊天窗口用量弹窗和 `paseo usage --agent` 中关联此 Sub2API，请在 **Linked Providers** 中手动勾选实际走该 Sub2API 的 Paseo Provider。未勾选任何 Provider 时不启用会话级关联，插件不会按 URL 或 Provider 名称猜测；勾选后严格只关联选中的 Provider，新增勾选对新开或重开的会话生效，取消勾选立即生效。开启 **Show per-account rows** 可查看账号名称和单号额度。关闭 **Only schedulable accounts** 可将已暂停或不活跃的账号纳入统计。

## 凭据和数据访问

插件按以下顺序选用第一组已配置密钥的连接信息，地址和密钥配对使用。

1. Paseo 主机的插件设置。
2. `$PASEO_HOME/plugin-data/sub2api-usage/credentials.json`，字段为 `baseUrl` 和 `adminApiKey`。`PASEO_HOME` 默认为 `~/.paseo`。
3. 守护进程的环境变量 `SUB2API_BASE_URL` 和 `SUB2API_ADMIN_API_KEY`。

默认地址为守护进程所在主机的 `http://127.0.0.1:28080`。远程实例请使用 HTTPS。插件通过 `x-api-key` 请求头向配置的 Sub2API 管理接口发送密钥。刷新时会读取账号信息和额度，并将选中的账号 ID 发送至该实例的今日统计接口。插件拒绝跟随重定向，用量报告由 Paseo 缓存五分钟。对于已勾选的 Provider，插件通过 `agent.open.before` 钩子为会话注入不含敏感信息的 `PASEO_SUB2API_USAGE_PROVIDER` 环境变量，使会话级用量发现严格只匹配用户指定的 Provider。
