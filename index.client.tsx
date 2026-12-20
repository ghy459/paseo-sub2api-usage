import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Sub2ApiSettingsScreen } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "settings",
    title: "Sub2API Usage",
    icon: "Gauge",
    Component: Sub2ApiSettingsScreen,
  });
  return () => {};
}
