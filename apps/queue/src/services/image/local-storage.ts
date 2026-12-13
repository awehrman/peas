import path from "path";

/** Public route the queue serves locally stored images from */
export const LOCAL_IMAGE_ROUTE = "/media/images";

/**
 * Root directory for processed images kept on the queue's disk when they are
 * not uploaded to R2. Kept apart from uploads/images, which CleanupService
 * empties after each import.
 */
export function getLocalImageRoot(): string {
  return (
    process.env.LOCAL_IMAGE_DIR ?? path.join(process.cwd(), "uploads", "media")
  );
}

/** Directory that holds every processed size of one import's images */
export function getLocalImageDir(importId: string): string {
  return path.join(getLocalImageRoot(), toSafePathSegment(importId));
}

/**
 * Builds the public URL for a file under the local image root.
 * IMAGE_BASE_URL must point at the queue's public origin plus
 * LOCAL_IMAGE_ROUTE when the queue is not on localhost.
 */
export function getLocalImageUrl(filePath: string): string {
  const relativePath = path.relative(getLocalImageRoot(), filePath);

  if (
    !filePath ||
    relativePath === "" ||
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error(`Image is outside local image storage: ${filePath}`);
  }

  const baseUrl = (
    process.env.IMAGE_BASE_URL ??
    `http://localhost:${process.env.PORT ?? "3000"}${LOCAL_IMAGE_ROUTE}`
  ).replace(/\/+$/, "");
  const encodedPath = relativePath
    .split(path.sep)
    .map(encodeURIComponent)
    .join("/");

  return `${baseUrl}/${encodedPath}`;
}

/** Strip path separators and other unsafe chars so a value can be a single path segment. */
export function toSafePathSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "_") || "unknown";
}

/**
 * Basename-only filename safe for disk under an upload root.
 * Keeps letters, digits, `.`, `_`, `-` so extensions survive; strips path tricks.
 */
export function toSafeUploadFilename(originalname: string): string {
  const base = path.basename(originalname);
  if (!base || base === "." || base === "..") return "upload.bin";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  if (!cleaned || cleaned === "." || cleaned === "..") return "upload.bin";
  return cleaned;
}

/** Resolve `target` and ensure it stays under `root` (both absolute). */
export function assertPathInsideRoot(root: string, target: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path escapes upload root: ${target}`);
  }
  return resolvedTarget;
}
