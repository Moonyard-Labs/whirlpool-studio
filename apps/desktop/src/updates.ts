/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { app, autoUpdater, dialog, net, shell } from "electron";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { releasesApi, selectUpdate } from "./release-feed";

const CHECK_INTERVAL = 15 * 60_000;

export function startUpdates(visible: () => boolean) {
  if (!app.isPackaged || !["darwin-arm64", "win32-x64"].includes(`${process.platform}-${process.arch}`)) return;
  const native = existsSync(join(app.getAppPath(), "dist", "signed-updates")) &&
    (process.platform !== "win32" || existsSync(join(dirname(process.execPath), "..", "Update.exe")));
  let checking = false;
  let downloading = false;
  let downloaded = false;
  let offered = "";
  let pending: { version: string; install: () => void; native: boolean } | null = null;

  function offer() {
    if (!pending || !visible()) return;
    const update = pending;
    pending = null;
    offered = update.version;
    void dialog.showMessageBox({
      type: "info",
      title: "Whirlpool Studio update",
      message: `Whirlpool Studio ${update.version} is available`,
      detail: update.native ? "The update is downloaded. Restart to install it." : "Download the installer from GitHub to update this build.",
      buttons: [update.native ? "Restart" : "Open GitHub", "Later"],
      defaultId: 0,
      cancelId: 1,
    }).then(({ response }) => { if (response === 0) update.install(); })
      .catch((error) => console.warn("Could not offer Whirlpool update", error));
  }

  let downloadingVersion = "";
  if (native) {
    autoUpdater.on("error", (error) => {
      downloading = false;
      console.warn("Whirlpool updater", error);
    });
    autoUpdater.on("update-not-available", () => { downloading = false; });
    autoUpdater.on("update-downloaded", () => {
      downloading = false;
      downloaded = true;
      pending = { version: downloadingVersion, native: true, install: () => autoUpdater.quitAndInstall() };
      offer();
    });
  }

  async function check() {
    if (checking || downloading || downloaded) return;
    checking = true;
    try {
      const response = await net.fetch(releasesApi, {
        headers: { Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`GitHub releases returned ${response.status}`);
      const update = selectUpdate(await response.json(), app.getVersion(), process.platform, process.arch);
      if (!update) {
        pending = null;
        return;
      }
      if (native && update.feedUrl) {
        pending = null;
        downloadingVersion = update.version;
        autoUpdater.setFeedURL({ url: update.feedUrl, serverType: process.platform === "darwin" ? "json" : "default" });
        downloading = true;
        autoUpdater.checkForUpdates();
      } else if (update.version !== offered) {
        pending = { version: update.version, native: false, install: () => { void shell.openExternal(update.releaseUrl); } };
        offer();
      }
    } catch (error) {
      downloading = false;
      console.warn("Could not check for Whirlpool updates", error);
    } finally {
      checking = false;
    }
  }

  // Squirrel holds an installer lock during its first-run launch.
  setTimeout(() => void check(), process.argv.includes("--squirrel-firstrun") ? 10_000 : 0).unref();
  setInterval(() => void check(), CHECK_INTERVAL).unref();
  return offer;
}
