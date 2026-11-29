import path from "node:path";
import fs from "node:fs/promises";
import { constants } from "node:fs";
import env from "./env.config.js";

export const UPLOADS_ROOT = path.resolve(
  process.cwd(),
  env.UPLOADS_DIR
);

export const ensureUploadDirectory = async (folder) => {
  if (!["users", "orders", "deliveries"].includes(folder)) {
    throw new Error("Directorio de uploads no permitido");
  }

  const destination = path.join(UPLOADS_ROOT, folder);

  await fs.mkdir(destination, {
    recursive: true,
    mode: 0o750
  });

  const stats = await fs.lstat(destination);

  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new Error("Directorio de uploads inseguro: " + folder);
  }

  await fs.access(
    destination,
    constants.R_OK | constants.W_OK | constants.X_OK
  );

  return destination;
};

export const initializeUploads = async () => {
  await Promise.all([
    ensureUploadDirectory("users"),
    ensureUploadDirectory("orders"),
    ensureUploadDirectory("deliveries")
  ]);
};
