import { ApiError } from "../middleware/errors";

export const avatarSizes = ["large", "medium", "small", "micro"] as const;
export type AvatarSize = typeof avatarSizes[number];

const cdnOrigin = "https://cdn.intra.42.fr";
const maxAvatarBytes = 2 * 1024 * 1024;

export async function fetchAvatarImage(url: string, getToken: () => Promise<string>) {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new ApiError(502, "Invalid 42 avatar URL");
  }
  if (target.origin !== cdnOrigin || target.username || target.password) {
    throw new ApiError(502, "Invalid 42 avatar URL");
  }

  const signal = AbortSignal.timeout(5000);
  try {
    const token = await getToken();
    signal.throwIfAborted();
    const response = await fetch(target, {
      redirect: "manual",
      signal,
      headers: { Accept: "image/jpeg", Authorization: `Bearer ${token}` }
    });
    if (!response.ok || response.status !== 200) {
      await response.body?.cancel();
      if (response.status === 404) throw new ApiError(404, "Avatar not found");
      if (response.status === 429 || response.status === 503) {
        throw new ApiError(503, "42 avatars temporarily unavailable");
      }
      throw new ApiError(502, "42 avatar unavailable");
    }

    const type = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    const length = response.headers.get("content-length");
    if (type !== "image/jpeg" || (length !== null && Number(length) > maxAvatarBytes)) {
      await response.body?.cancel();
      throw new ApiError(502, "Invalid 42 avatar response");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new ApiError(502, "Invalid 42 avatar response");

    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxAvatarBytes) {
          await reader.cancel();
          throw new ApiError(502, "42 avatar exceeds the size limit");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const image = Buffer.concat(chunks, bytes);
    if (image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
      throw new ApiError(502, "Invalid 42 avatar signature");
    }
    return image;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (signal.aborted) throw new ApiError(504, "42 avatar request timed out");
    throw new ApiError(502, "42 avatar unavailable");
  }
}
