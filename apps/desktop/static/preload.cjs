"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ddDesktop", {
  host: "electron",
  quitApp: (options) => ipcRenderer.invoke("dd:quitApp", options ?? {}),
  restartService: (options) => ipcRenderer.invoke("dd:restartService", options ?? {}),
  retryStart: () => ipcRenderer.invoke("dd:retryStart"),
  selectDirectory: (options) => ipcRenderer.invoke("dd:selectDirectory", options ?? {}),
});
