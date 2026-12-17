const fs = require("fs");
const path = require("path");
const {app, ipcMain} = require("electron");
const {autoUpdater} = require("electron-updater");
const oldVersion = require("../../../package.json").version;

module.exports = function autoUpdateInit() {
  const hasUpdateConfig =
    app.isPackaged &&
    fs.existsSync(path.join(process.resourcesPath, "app-update.yml"));

  if (!hasUpdateConfig) {
    ipcMain.on("check-for-updates", () => {});
    ipcMain.on("downloadAutoUpdate", () => {});
    return;
  }

  autoUpdater.on("error", err => {
    console.warn("Auto-updater error:", err.message);
  });

  ipcMain.on("check-for-updates", async event => {
    autoUpdater.removeAllListeners("update-available");
    autoUpdater.once("update-available", info => {
      event.sender.send("has-updates", {oldVersion, newVersion: info.version});
    });
    autoUpdater.checkForUpdates().catch(err => {
      console.warn("Update check failed:", err.message);
    });
  });
  ipcMain.on("downloadAutoUpdate", async event => {
    autoUpdater.removeAllListeners("download-progress");
    autoUpdater.removeAllListeners("update-downloaded");
    autoUpdater.on("download-progress", progressObj => {
      event.sender.send("download-progress", progressObj.percent);
    });
    autoUpdater.once("update-downloaded", () => {
      event.sender.send("download-complete", {});
    });
    autoUpdater.downloadUpdate().catch(err => {
      console.warn("Update download failed:", err.message);
    });
  });
};
