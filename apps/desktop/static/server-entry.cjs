"use strict";

const { pathToFileURL } = require("node:url");

const entry = process.env.DD_DESKTOP_SERVER_ENTRY;
if (!entry) {
  console.error("DD_DESKTOP_SERVER_ENTRY is missing");
  process.exit(1);
}
delete process.env.DD_DESKTOP_SERVER_ENTRY;

import(pathToFileURL(entry).href).catch((error) => {
  console.error("Failed to load Domain Dashboard server entry", error);
  process.exit(1);
});
