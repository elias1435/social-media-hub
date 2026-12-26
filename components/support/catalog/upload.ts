export type MediaKind = "image" | "video";

const MAX_SIDE = 1600;
const MAX_VIDEO_BYTES = 16 * 1024 * 1024;

/** WhatsApp takes only JPEG and PNG up to 5 MB, so every photo (WebP and large phone photos too) becomes a JPEG of at most 1600 px. */
async function toJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error(`${file.name} cannot be opened as a photo. Use JPG, PNG or WebP.`);
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const g = canvas.getContext("2d");
    if (!g) throw new Error("This browser cannot prepare photos.");
    g.fillStyle = "#fff"; // transparent areas would turn black in a JPEG
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error(`${file.name} could not be prepared.`);
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function call(url: string, init: RequestInit) {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "The upload failed. Try again.");
  return json;
}

/** Uploads one photo or video in pieces and returns the path to save on the catalog item. */
export async function uploadCatalogMedia(kind: MediaKind, file: File, onProgress: (percent: number) => void): Promise<string> {
  if (kind === "video" && file.size > MAX_VIDEO_BYTES) throw new Error(`${file.name} is ${(file.size / 1024 / 1024).toFixed(0)} MB. Videos can be up to 16 MB (WhatsApp's limit).`);
  const blob = kind === "image" ? await toJpeg(file) : file;
  const { id, chunkBytes } = await call("/api/support/catalog/media", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, size: blob.size, name: file.name }) });
  const pieces = Math.ceil(blob.size / chunkBytes);
  for (let i = 0; i < pieces; i++) {
    const send = () => call(`/api/support/catalog/media/${id}?index=${i}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: blob.slice(i * chunkBytes, (i + 1) * chunkBytes) });
    await send().catch(send); // one retry for a dropped mobile connection
    onProgress(Math.round(((i + 1) / pieces) * 100));
  }
  return (await call(`/api/support/catalog/media/${id}`, { method: "POST" })).path;
}
