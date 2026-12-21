import {
  type PluginSurfaceProps,
  usePaseo,
  useRpc,
  useSettings,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
  Loading,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  credentialStatusRpc,
  defaultBaseUrl,
  normalizeBaseUrl,
  normalizeLinkedProviders,
  sub2apiSettings,
  testConnectionRpc,
} from "../shared/contracts";
import { messages } from "./messages";

export function Sub2ApiSettingsScreen({ theme }: PluginSurfaceProps) {
  const { t } = useTranslation(messages);
  const paseo = usePaseo();
  const settings = useSettings(sub2apiSettings);
  const getCredentialStatus = useRpc(credentialStatusRpc);
  const testConnection = useRpc(testConnectionRpc);
  const toast = useToast();

  const [baseUrlDraft, setBaseUrlDraft] = useState("");
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [initializedRevision, setInitializedRevision] = useState<string | null>(null);

  const credStatus = useQuery({
    queryKey: ["sub2api-usage", "credential-status"],
    queryFn: () => getCredentialStatus({}),
  });
  const providersQuery = useQuery({
    queryKey: ["sub2api-usage", "providers"],
    queryFn: () => paseo.providers.snapshot(),
  });
  const [liveSnapshotEntries, setLiveSnapshotEntries] = useState<
    NonNullable<typeof providersQuery.data>["entries"] | null
  >(null);

  useEffect(() => {
    setLiveSnapshotEntries(null);
    return paseo.providers.subscribe((update) => {
      if (update.cwd == null) {
        setLiveSnapshotEntries(update.entries);
      }
    });
  }, [paseo]);

  const connectionUrl = baseUrlDraft.trim() || credStatus.data?.baseUrl || defaultBaseUrl;

  function formatTestResult(result: {
    ok: boolean;
    code?: "connected" | "missing_key" | "error";
    baseUrl?: string;
    message: string;
    activeSchedulableAccounts?: number;
    pausedAccounts?: number;
  }): string {
    if (result.code === "missing_key") {
      return t("connection.testMissingKey");
    }
    if (
      result.code === "connected" &&
      result.activeSchedulableAccounts !== undefined &&
      result.pausedAccounts !== undefined
    ) {
      return t("connection.testConnected", {
        baseUrl: result.baseUrl ?? connectionUrl,
        active: result.activeSchedulableAccounts,
        paused: result.pausedAccounts,
      });
    }
    return result.message;
  }

  const testMutation = useMutation({
    mutationFn: () =>
      testConnection({
        baseUrl: connectionUrl,
        adminApiKey: apiKeyDraft.trim() || undefined,
      }),
    onSuccess: (result) => {
      const text = formatTestResult(result);
      if (result.ok) {
        toast.show(text, { variant: "success" });
      } else {
        toast.error(text);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : String(err));
    },
  });

  useEffect(() => {
    if (settings.status === "ready" && initializedRevision !== settings.revision) {
      setBaseUrlDraft(settings.values.baseUrl);
      setApiKeyDraft(settings.values.adminApiKey);
      setInitializedRevision(settings.revision);
    }
  }, [settings, initializedRevision]);

  if (settings.status === "loading") {
    return <Loading />;
  }

  if (settings.status === "error") {
    return (
      <View style={{ padding: 16 }}>
        <Text style={{ color: theme.colors.statusDanger }}>{settings.error}</Text>
      </View>
    );
  }

  if (settings.status === "invalid") {
    return (
      <SettingsSection title={t("connection.section")}>
        <SettingsCard>
          <SettingsRow
            label={t("connection.invalid")}
            error={settings.error}
          />
          <SettingsAction
            label={t("connection.resetLabel")}
            hint={t("connection.resetHint")}
            actionLabel={t("connection.resetAction")}
            disabled={settings.saving}
            onPress={() => {
              void settings.reset();
            }}
          />
        </SettingsCard>
      </SettingsSection>
    );
  }

  const values = settings.values;
  const revision = settings.revision;
  const linkedProviders = normalizeLinkedProviders(values.linkedProviders);
  const linkedSet = new Set(linkedProviders);
  const snapshotEntries = liveSnapshotEntries ?? providersQuery.data?.entries ?? [];
  const snapshotById = new Map(snapshotEntries.map((entry) => [entry.provider, entry]));
  const probingProviders = snapshotEntries.some(
    (entry) => entry.enabled && entry.status === "loading",
  );
  const visibleProviders: Array<{ id: string; label: string; hint?: string }> = [];

  for (const entry of snapshotEntries) {
    const isLinked = linkedSet.has(entry.provider);
    const isInstalledAndEnabled =
      entry.enabled && (entry.status === "ready" || entry.status === "error");
    if (!isInstalledAndEnabled && !isLinked) continue;
    const label = entry.label?.trim() || entry.provider;
    const parts: string[] = [];
    if (label !== entry.provider) parts.push(entry.provider);
    if (entry.source === "custom") parts.push(t("linkedProviders.tagCustom"));
    if (!entry.enabled) {
      parts.push(t("linkedProviders.tagDisabled"));
    } else if (entry.status === "unavailable") {
      parts.push(t("linkedProviders.tagNotInstalled"));
    } else if (entry.status === "error") {
      parts.push(t("linkedProviders.tagError"));
    }
    visibleProviders.push({
      id: entry.provider,
      label,
      hint: parts.length > 0 ? parts.join(" · ") : undefined,
    });
  }

  for (const id of linkedProviders) {
    if (snapshotById.has(id)) continue;
    visibleProviders.push({
      id,
      label: id,
      hint: t("linkedProviders.notConfiguredHint"),
    });
  }

  const changedUrlWithOldKey =
    Boolean(values.adminApiKey.trim()) &&
    values.adminApiKey.trim() === apiKeyDraft.trim() &&
    normalizeBaseUrl(values.baseUrl) !== normalizeBaseUrl(connectionUrl);

  async function saveChanges(next: typeof values) {
    const saved = await settings.save(next, revision);
    if (saved) {
      toast.show(t("connection.savedToast"), { variant: "success" });
      void credStatus.refetch();
    } else if (settings.saveError) {
      toast.error(settings.saveError);
    }
  }

  function toggleLinkedProvider(providerId: string, enabled: boolean) {
    const nextLinked = enabled
      ? normalizeLinkedProviders([...linkedProviders, providerId])
      : linkedProviders.filter((id) => id !== providerId);
    void saveChanges({ ...values, linkedProviders: nextLinked });
  }

  let keyHint = t("connection.apiKeyHintDefault");
  if (changedUrlWithOldKey) {
    keyHint = t("connection.apiKeyHintUrlChanged");
  } else if (credStatus.data?.source === "file") {
    keyHint = t("connection.apiKeyHintFile");
  } else if (credStatus.data?.source === "env") {
    keyHint = t("connection.apiKeyHintEnv");
  }

  return (
    <View style={{ gap: 16 }}>
      <SettingsSection title={t("connection.section")}>
        <SettingsCard>
          <SettingsInput
            label={t("connection.baseUrlLabel")}
            hint={t("connection.baseUrlHint")}
            initialValue={values.baseUrl}
            placeholder={credStatus.data?.baseUrl || defaultBaseUrl}
            onChangeText={setBaseUrlDraft}
            disabled={settings.saving}
          />
          <SettingsInput
            label={t("connection.apiKeyLabel")}
            hint={keyHint}
            initialValue={values.adminApiKey}
            placeholder="adm_sc_..."
            secureTextEntry
            onChangeText={setApiKeyDraft}
            disabled={settings.saving}
          />
          <SettingsAction
            label={t("connection.saveLabel")}
            hint={settings.saveError ?? t("connection.saveHint")}
            actionLabel={settings.saving ? t("connection.savingAction") : t("connection.saveAction")}
            disabled={settings.saving || changedUrlWithOldKey}
            onPress={() => {
              void saveChanges({
                ...values,
                baseUrl: connectionUrl,
                adminApiKey: apiKeyDraft.trim(),
              });
            }}
          />
          <SettingsAction
            label={t("connection.testLabel")}
            hint={
              testMutation.data
                ? formatTestResult(testMutation.data)
                : t("connection.testHint")
            }
            actionLabel={
              testMutation.isPending ? t("connection.testingAction") : t("connection.testAction")
            }
            disabled={testMutation.isPending || changedUrlWithOldKey}
            onPress={() => {
              testMutation.mutate();
            }}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("linkedProviders.section")}>
        <SettingsCard>
          <SettingsRow
            label={t("linkedProviders.statusLabel")}
            hint={
              linkedProviders.length > 0
                ? t("linkedProviders.statusHintEnabled")
                : t("linkedProviders.statusHintDisabled")
            }
          />
          {providersQuery.isPending || probingProviders ? (
            <SettingsRow
              label={t("linkedProviders.loadingLabel")}
              hint={t("linkedProviders.loadingHint")}
            />
          ) : null}
          {providersQuery.isError ? (
            <SettingsRow
              label={t("linkedProviders.errorLabel")}
              error={
                providersQuery.error instanceof Error
                  ? providersQuery.error.message
                  : String(providersQuery.error)
              }
            />
          ) : null}
          {!providersQuery.isPending &&
          !probingProviders &&
          !providersQuery.isError &&
          visibleProviders.length === 0 ? (
            <SettingsRow
              label={t("linkedProviders.emptyLabel")}
              hint={t("linkedProviders.emptyHint")}
            />
          ) : null}
          {visibleProviders.map((provider) => (
            <SettingsSwitch
              key={provider.id}
              label={provider.label}
              hint={provider.hint}
              value={linkedSet.has(provider.id)}
              disabled={settings.saving}
              onValueChange={(nextVal) => {
                toggleLinkedProvider(provider.id, nextVal);
              }}
            />
          ))}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("display.section")}>
        <SettingsCard>
          <SettingsSwitch
            label={t("display.onlySchedulableLabel")}
            hint={t("display.onlySchedulableHint")}
            value={values.onlySchedulable}
            disabled={settings.saving}
            onValueChange={(nextVal) => {
              void saveChanges({ ...values, onlySchedulable: nextVal });
            }}
          />
          <SettingsSwitch
            label={t("display.showPerAccountLabel")}
            hint={t("display.showPerAccountHint")}
            value={values.showPerAccountWindows}
            disabled={settings.saving}
            onValueChange={(nextVal) => {
              void saveChanges({ ...values, showPerAccountWindows: nextVal });
            }}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
