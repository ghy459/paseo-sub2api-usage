import { defineTranslations } from "@getpaseo/plugin/client";

const en = {
  settingsTitle: "Sub2API Usage",
  connection: {
    section: "Sub2API Connection",
    invalid: "Settings invalid",
    resetLabel: "Reset settings",
    resetHint: "Restore default plugin settings",
    resetAction: "Reset",
    baseUrlLabel: "Base URL",
    baseUrlHint: "Sub2API origin URL as seen by the Paseo daemon",
    apiKeyLabel: "Admin API Key",
    apiKeyHintDefault:
      "Use accounts.read plus openai.quota.read for Codex or accounts.usage.read for Claude.",
    apiKeyHintUrlChanged:
      "The URL changed. Clear the saved key or enter a new key for this server.",
    apiKeyHintFile: "Using the daemon credentials file. Enter a key here to override.",
    apiKeyHintEnv: "Using SUB2API_ADMIN_API_KEY. Enter a key here to override.",
    saveLabel: "Save connection",
    saveHint: "Save URL and Admin API Key on this host",
    saveAction: "Save",
    savingAction: "Saving...",
    savedToast: "Sub2API settings saved",
    testLabel: "Test connection",
    testHint: "Verify key permissions and inspect account counts",
    testAction: "Test",
    testingAction: "Testing...",
    testMissingKey: "Enter an Admin API Key for this Sub2API URL.",
    testConnected:
      "Connected to {{baseUrl}}. Active: {{active}}. Paused or inactive: {{paused}}.",
  },
  linkedProviders: {
    section: "Linked Providers",
    statusLabel: "Session usage association",
    statusHintEnabled:
      "Only selected providers link to Sub2API in chat usage popovers. Start a new session or reopen existing ones after adding a provider.",
    statusHintDisabled:
      "Disabled until you select at least one provider below. The plugin never guesses by URL.",
    loadingLabel: "Loading providers",
    loadingHint: "Checking installed providers on this host...",
    errorLabel: "Could not load providers",
    emptyLabel: "No installed providers",
    emptyHint: "Install and enable a provider in Settings → Providers first, then select it here.",
    tagCustom: "custom",
    tagDisabled: "disabled",
    tagNotInstalled: "not installed",
    tagError: "error",
    notConfiguredHint: "Not currently configured on this host",
  },
  display: {
    section: "Usage Display",
    onlySchedulableLabel: "Only schedulable accounts",
    onlySchedulableHint: "Aggregate only accounts with status=active and schedulable=true",
    showPerAccountLabel: "Show per-account rows",
    showPerAccountHint:
      "Include each account's individual 5h/7d windows below the pool summary",
  },
} as const;

const zhCN = {
  settingsTitle: "Sub2API 用量",
  connection: {
    section: "Sub2API 连接",
    invalid: "设置无效",
    resetLabel: "重置设置",
    resetHint: "恢复插件默认设置",
    resetAction: "重置",
    baseUrlLabel: "服务地址 (Base URL)",
    baseUrlHint: "Paseo 守护进程可访问的 Sub2API 根地址",
    apiKeyLabel: "管理密钥 (Admin API Key)",
    apiKeyHintDefault:
      "需要 accounts.read，Codex 需 openai.quota.read，Claude 需 accounts.usage.read。",
    apiKeyHintUrlChanged: "服务地址已变更，请清空已保存的密钥或输入新服务器的密钥。",
    apiKeyHintFile: "当前使用守护进程凭据文件，在此输入密钥可覆盖。",
    apiKeyHintEnv: "当前使用环境变量 SUB2API_ADMIN_API_KEY，在此输入密钥可覆盖。",
    saveLabel: "保存连接",
    saveHint: "将地址和管理密钥保存到当前主机",
    saveAction: "保存",
    savingAction: "保存中...",
    savedToast: "Sub2API 设置已保存",
    testLabel: "测试连接",
    testHint: "验证密钥权限并检查账号数量",
    testAction: "测试",
    testingAction: "测试中...",
    testMissingKey: "请先为该 Sub2API 地址输入 Admin API Key。",
    testConnected:
      "已连接到 {{baseUrl}}。活跃账号：{{active}}，已暂停或不活跃：{{paused}}。",
  },
  linkedProviders: {
    section: "关联的 Provider",
    statusLabel: "会话级用量关联",
    statusHintEnabled:
      "聊天窗口的用量弹窗仅关联已勾选的 Provider。新增勾选后，需要新开或重开对应会话才生效。",
    statusHintDisabled: "未勾选任何 Provider 时不启用会话关联，插件不会按 URL 猜测。",
    loadingLabel: "正在加载 Provider",
    loadingHint: "正在检查当前主机已安装的 Provider...",
    errorLabel: "无法加载 Provider 列表",
    emptyLabel: "未检测到已安装的 Provider",
    emptyHint: "请先在「设置 → Providers」中安装并启用 Provider，再回到这里勾选。",
    tagCustom: "自定义",
    tagDisabled: "已停用",
    tagNotInstalled: "未安装",
    tagError: "异常",
    notConfiguredHint: "当前主机未配置此 Provider",
  },
  display: {
    section: "用量展示",
    onlySchedulableLabel: "仅统计可调度账号",
    onlySchedulableHint: "仅汇总状态为活跃（active）且开启调度（schedulable）的账号",
    showPerAccountLabel: "展开单账号明细",
    showPerAccountHint: "在账号池汇总下方显示每个账号各自的 5 小时和每周额度",
  },
} as const;

export const messages = defineTranslations({
  resources: {
    en,
    zh: zhCN,
    "zh-CN": zhCN,
  },
});
