import type { PluginClientContext } from "@getpaseo/plugin/client";
import { messages } from "./client/messages";
import { Sub2ApiSettingsScreen } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "settings",
    title: messages.message("settingsTitle"),
    icon: "Gauge",
    Component: Sub2ApiSettingsScreen,
  });
  return () => {};
}
