import {
  type PluginSurfaceProps,
  usePaseo,
  useRpc,
  useSettings,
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

export function Sub2ApiSettingsScreen({ theme }: PluginSurfaceProps) {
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

  const testMutation = useMutation({
    mutationFn: () =>
      testConnection({
        baseUrl: connectionUrl,
        adminApiKey: apiKeyDraft.trim() || undefined,
      }),
    onSuccess: (result) => {
      if (result.ok) {
        toast.show(result.message, { variant: "success" });
      } else {
        toast.error(result.message);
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
      <SettingsSection title="Sub2API Connection">
        <SettingsCard>
          <SettingsRow
            label="Settings invalid"
            error={settings.error}
          />
          <SettingsAction
            label="Reset settings"
            hint="Restore default plugin settings"
            actionLabel="Reset"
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
    if (entry.source === "custom") parts.push("custom");
    if (!entry.enabled) {
      parts.push("disabled");
    } else if (entry.status === "unavailable") {
      parts.push("not installed");
    } else if (entry.status === "error") {
      parts.push("error");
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
      hint: "Not currently configured on this host",
    });
  }

  const changedUrlWithOldKey =
    Boolean(values.adminApiKey.trim()) &&
    values.adminApiKey.trim() === apiKeyDraft.trim() &&
    normalizeBaseUrl(values.baseUrl) !== normalizeBaseUrl(connectionUrl);

  async function saveChanges(next: typeof values) {
    const saved = await settings.save(next, revision);
    if (saved) {
      toast.show("Sub2API settings saved", { variant: "success" });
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

  let keyHint = "Use accounts.read plus openai.quota.read for Codex or accounts.usage.read for Claude.";
  if (changedUrlWithOldKey) {
    keyHint = "The URL changed. Clear the saved key or enter a new key for this server.";
  } else if (credStatus.data?.source === "file") {
    keyHint = "Using the daemon credentials file. Enter a key here to override.";
  } else if (credStatus.data?.source === "env") {
    keyHint = "Using SUB2API_ADMIN_API_KEY. Enter a key here to override.";
  }

  return (
    <View style={{ gap: 16 }}>
      <SettingsSection title="Sub2API Connection">
        <SettingsCard>
          <SettingsInput
            label="Base URL"
            hint="Sub2API origin URL as seen by the Paseo daemon"
            initialValue={values.baseUrl}
            placeholder={credStatus.data?.baseUrl || defaultBaseUrl}
            onChangeText={setBaseUrlDraft}
            disabled={settings.saving}
          />
          <SettingsInput
            label="Admin API Key"
            hint={keyHint}
            initialValue={values.adminApiKey}
            placeholder="adm_sc_..."
            secureTextEntry
            onChangeText={setApiKeyDraft}
            disabled={settings.saving}
          />
          <SettingsAction
            label="Save connection"
            hint={settings.saveError ?? "Save URL and Admin API Key on this host"}
            actionLabel={settings.saving ? "Saving..." : "Save"}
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
            label="Test connection"
            hint={
              testMutation.data
                ? testMutation.data.message
                : "Verify key permissions and inspect account counts"
            }
            actionLabel={testMutation.isPending ? "Testing..." : "Test"}
            disabled={testMutation.isPending || changedUrlWithOldKey}
            onPress={() => {
              testMutation.mutate();
            }}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Linked Providers">
        <SettingsCard>
          <SettingsRow
            label="Session usage association"
            hint={
              linkedProviders.length > 0
                ? "Only selected providers link to Sub2API in chat usage popovers. Start a new session or reopen existing ones after adding a provider."
                : "Disabled until you select at least one provider below. The plugin never guesses by URL."
            }
          />
          {providersQuery.isPending || probingProviders ? (
            <SettingsRow
              label="Loading providers"
              hint="Checking installed providers on this host..."
            />
          ) : null}
          {providersQuery.isError ? (
            <SettingsRow
              label="Could not load providers"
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
              label="No installed providers"
              hint="Install and enable a provider in Settings → Providers first, then select it here."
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

      <SettingsSection title="Usage Display">
        <SettingsCard>
          <SettingsSwitch
            label="Only schedulable accounts"
            hint="Aggregate only accounts with status=active and schedulable=true"
            value={values.onlySchedulable}
            disabled={settings.saving}
            onValueChange={(nextVal) => {
              void saveChanges({ ...values, onlySchedulable: nextVal });
            }}
          />
          <SettingsSwitch
            label="Show per-account rows"
            hint="Include each account's individual 5h/7d windows below the pool summary"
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
