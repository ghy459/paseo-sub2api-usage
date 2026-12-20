# Sub2API Usage for Paseo

在 Paseo 的 **Usage → Codex** 卡片里查看自建 Sub2API 调度池的剩余额度、重置时间和今日用量。默认只显示汇总，支持按需展开账号明细。

[English guide](OVERVIEW.md) · [中文说明](OVERVIEW.zh-CN.md) · [Releases](https://github.com/ghy459/paseo-sub2api-usage/releases)

## 从 GitHub 安装 / Install

Paseo 0.20.3+ · Git

```sh
paseo plugin add github:ghy459/paseo-sub2api-usage
```

1. 在运行插件的 Paseo 主机上启用插件，打开 **Settings → Plugins → Sub2API Usage**。
2. 填入该主机能访问的 Sub2API **Base URL** 和只读 **Admin API Key**。需要 `accounts.read` 和 `openai.quota.read`，可选的 `accounts.stats.read` 用于今日请求数和 Token 统计。
3. 点击 **Test connection** 验证账号列表访问权限，再点 **Save connection**。打开 **Usage** 刷新，查看额度。

For setup in English, see the [configuration and permissions guide](OVERVIEW.md).

## 更新 / Updates

在 **Settings → Plugins → Installed** 中检查更新，或使用命令行。

```sh
paseo plugin update sub2api-usage --check
paseo plugin update sub2api-usage
```

Git 安装默认跟踪 `main` 的最新提交。指定版本时可运行以下命令，后续常规更新会再次检查默认分支。

```sh
paseo plugin update sub2api-usage --ref v1.0.0
```

## 开发 / Development

`dev` 用于开发，稳定版本合并到 `main` 并打版本标签。Paseo 会编译插件源码，开发环境可按锁文件安装依赖并检查类型。

```sh
npm ci --ignore-scripts
npm run typecheck
```

The Usage icon comes from [Paseo's Codex usage source](https://github.com/getpaseo/paseo/tree/v0.20.3/plugins/codex-usage-source). See [Paseo's license](PASEO-LICENSE.txt).
