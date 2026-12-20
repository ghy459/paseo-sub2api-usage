# Sub2API 用量

在 Paseo 的 Usage 面板中，Codex 卡片展示自建 Sub2API 的 OpenAI 账号池剩余额度。也可以通过 `paseo usage` 查看。

## 统计方式

默认只统计状态为活跃且已开启调度的账号。每个时间窗口对成功返回该窗口的账号取百分比平均值，不同套餐权重相同。重置时间优先取已有消耗的账号中最早的时间。若该窗口没有消耗，则取所有账号中最早的重置时间。请求失败的账号另行计数。

## 配置

使用 Paseo 0.20.3 或更高版本，在运行插件的主机上启用插件。打开 **Settings → Plugins → Sub2API Usage**，填写该主机可访问的 Sub2API 地址和只读管理密钥。需要 `accounts.read` 和 `openai.quota.read`，如需今日请求数和 Token 总量，再授予 `accounts.stats.read`。

点击 **Test connection** 检查账号列表访问权限，再点 **Save connection**，然后刷新 Usage。开启 **Show per-account rows** 可查看账号名称和单号额度。关闭 **Only schedulable accounts** 可将已暂停或不活跃的 OpenAI 账号纳入统计。

## 凭据和数据访问

插件按以下顺序选用第一组已配置密钥的连接信息，地址和密钥配对使用。

1. Paseo 主机的插件设置。
2. `$PASEO_HOME/plugin-data/sub2api-usage/credentials.json`，字段为 `baseUrl` 和 `adminApiKey`。`PASEO_HOME` 默认为 `~/.paseo`。
3. 守护进程的环境变量 `SUB2API_BASE_URL` 和 `SUB2API_ADMIN_API_KEY`。

默认地址为守护进程所在主机的 `http://127.0.0.1:28080`。远程实例请使用 HTTPS。插件通过 `x-api-key` 请求头向配置的 Sub2API 管理接口发送密钥。刷新时会读取账号信息和额度，并将选中的账号 ID 发送至该实例的今日统计接口。插件拒绝跟随重定向，用量报告由 Paseo 缓存五分钟。
