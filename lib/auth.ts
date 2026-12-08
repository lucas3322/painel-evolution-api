import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { Problem, setting } from "./http";

export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function equal(a: string, b: string) {
  return timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
}
const sign = (input: string) =>
  createHmac("sha256", setting("SESSION_SECRET", 32))
    .update(input)
    .digest("base64url");
export const hookKey = (id: string) => sign("webhook/" + id);
export const newToken = () => "ev_" + randomBytes(32).toString("base64url");
function signature(payload: string) {
  return sign(
    [
      "session",
      setting("ADMIN_EMAIL"),
      setting("ADMIN_PASSWORD", 16),
      payload,
    ].join("\n"),
  );
}
export async function login(email: string, password: string) {
  if (
    !equal(password, setting("ADMIN_PASSWORD", 16)) ||
    !equal(email.toLowerCase(), setting("ADMIN_EMAIL").toLowerCase())
  )
    throw new Problem(401, "E-mail ou senha incorretos.");
  const payload = String(Date.now() + 8 * 3600000);
  (await cookies()).set("ev_session", payload + "." + signature(payload), {
    httpOnly: true,
    secure: new URL(setting("APP_URL")).protocol === "https:",
    sameSite: "strict",
    path: "/",
    maxAge: 28800,
  });
}
export async function isAdmin() {
  const value = (await cookies()).get("ev_session")?.value ?? "";
  const [payload, mac] = value.split(".");
  return (
    !!mac && Number(payload) > Date.now() && equal(signature(payload), mac)
  );
}
export async function admin() {
  if (!(await isAdmin()))
    throw new Problem(401, "Entre para acessar o painel.");
}
export async function authorize(req: Request) {
  const match = /^Bearer (ev_[A-Za-z0-9_-]{43})$/.exec(
    req.headers.get("authorization") ?? "",
  );
  const grant =
    match &&
    (await db.grant.findUnique({ where: { digest: digest(match[1]) } }));
  if (!grant)
    throw new Problem(401, "Credencial de integração inválida ou revogada.");
  return grant;
}
