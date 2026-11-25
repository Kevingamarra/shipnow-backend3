import fs from "node:fs/promises";
import path from "node:path";

import { createHttpError } from "../utils/httpError.js";

import { UPLOADS_ROOT } from "../config/uploads.config.js";

export const DOCUMENT_TYPES = Object.freeze([
  "DNI",
  "LICENSE",
  "OTHER"
]);

export const validateDocumentType = (documentType) => {
  if (!DOCUMENT_TYPES.includes(documentType)) {
    throw createHttpError(
      400,
      "Tipo de documento inválido",
      "INVALID_DOCUMENT_TYPE"
    );
  }
};

export const validateRequiredFile = (file) => {
  if (!file) {
    throw createHttpError(
      400,
      "Debés adjuntar un archivo",
      "FILE_REQUIRED"
    );
  }
};

const getStorageRelativePath = (filePath) => {
  if (typeof filePath !== "string" || !filePath.trim()) {
    throw createHttpError(
      500,
      "Ruta de archivo no permitida",
      "FILE_SAVE_ERROR"
    );
  }

  const resolvedPath = path.resolve(filePath);
  const relativePath = path.relative(UPLOADS_ROOT, resolvedPath);

  if (
    !relativePath ||
    relativePath === ".." ||
    relativePath.startsWith(".." + path.sep) ||
    path.isAbsolute(relativePath)
  ) {
    throw createHttpError(
      500,
      "Ruta de archivo no permitida",
      "FILE_SAVE_ERROR"
    );
  }

  return relativePath;
};

export const createFileMetadata = (file, documentType) => {
  validateRequiredFile(file);

  return {
    originalName: file.originalname,
    filename: file.filename,
    path: getStorageRelativePath(file.path).split(path.sep).join("/"),
    mimeType: file.mimetype,
    size: file.size,
    documentType,
    uploadedAt: new Date()
  };
};

export const deleteUploadedFile = async (file) => {
  if (!file?.path) return;

  const relativePath = getStorageRelativePath(file.path);
  const resolvedPath = path.join(UPLOADS_ROOT, relativePath);

  try {
    const realRoot = await fs.realpath(UPLOADS_ROOT);
    const realParent = await fs.realpath(path.dirname(resolvedPath));
    const relativeParent = path.relative(realRoot, realParent);

    if (
      relativeParent === ".." ||
      relativeParent.startsWith(".." + path.sep) ||
      path.isAbsolute(relativeParent)
    ) {
      throw createHttpError(
        500,
        "Ruta de archivo no permitida",
        "FILE_SAVE_ERROR"
      );
    }
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  try {
    await fs.unlink(resolvedPath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
};
