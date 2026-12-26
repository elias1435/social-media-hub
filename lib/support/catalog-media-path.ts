export type CatalogMediaKind = "image" | "video";

/** Uploaded catalog files are saved on an item as "/catalog-media/<id>.jpg" or ".mp4" (no domain, so a domain change is harmless). */
const PATHS: Record<CatalogMediaKind, RegExp> = {
  image: /^\/catalog-media\/([0-9a-f]{32})\.jpg$/,
  video: /^\/catalog-media\/([0-9a-f]{32})\.mp4$/,
};

export const mediaPath = (id: string, kind: CatalogMediaKind) => `/catalog-media/${id}.${kind === "video" ? "mp4" : "jpg"}`;

export const isUploadedMediaPath = (path: string, kind: CatalogMediaKind) => PATHS[kind].test(path);

export function uploadedMediaId(path: unknown): string | null {
  if (typeof path !== "string") return null;
  return (PATHS.image.exec(path) ?? PATHS.video.exec(path))?.[1] ?? null;
}

export function absoluteMediaUrl(path: string): string {
  if (!uploadedMediaId(path)) return path;
  return (process.env.AUTH_URL || "https://social.ashikinternational.com").replace(/\/+$/, "") + path;
}
