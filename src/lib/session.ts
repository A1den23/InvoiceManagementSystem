// 会话令牌：在 proxy（请求入口）与服务端代码之间共享，不依赖 next/headers
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "invoice_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 天

async function secretKey(): Promise<Uint8Array> {
  const secret = process.env.AUTH_SECRET;
  if (secret) return new TextEncoder().encode(secret);
  const password = process.env.APP_PASSWORD;
  if (!password) throw new Error("未配置 APP_PASSWORD");
  // 未设置 AUTH_SECRET 时由密码派生密钥：修改密码即让旧会话失效
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`invoice-app:${password}`),
  );
  return new Uint8Array(digest);
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(await secretKey());
}

export async function verifySessionToken(token?: string): Promise<boolean> {
  if (!token) return false;
  try {
    await jwtVerify(token, await secretKey(), { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}
