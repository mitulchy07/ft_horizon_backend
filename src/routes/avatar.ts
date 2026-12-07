import type { Request, Response } from "express";
import { ApiError } from "../middleware/errors";
import { avatarSizes, type AvatarSize } from "../services/avatar-image";
import { createAvatarRateLimit } from "../services/avatar-rate-limit";
import type { Client42 } from "../services/intra42";
import type { Redis } from "../services/redis";

export function createAvatarHandler(client: Client42, redis?: Redis) {
  const limit = createAvatarRateLimit(redis);
  return async (req: Request<{ login: string }>, res: Response) => {
    const user = req.session.user;
    if (!user) throw new ApiError(401, "Not authenticated");
    const { login } = req.params;
    if (!/^[a-zA-Z0-9_-]{1,50}$/.test(login)) throw new ApiError(400, "Invalid login");
    const verifiedLogin = user.accountId === undefined ? user.login : user.intraLogin;
    if (verifiedLogin !== login) throw new ApiError(403, "Avatar is available only to its owner");
    const size = req.query.size ?? "medium";
    if (!avatarSizes.some(allowed => allowed === size)) throw new ApiError(400, "Invalid avatar size");

    await limit(user.id);
    const image = await client.get42StudentAvatar(login, user.id, size as AvatarSize);
    res.set({ "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" });
    // Avoid Express's automatic ETag and send the private response without storing it.
    res.set("Content-Length", String(image.byteLength)).end(image);
  };
}
