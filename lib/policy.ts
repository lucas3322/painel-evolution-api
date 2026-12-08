import { z } from "zod";
import { Problem } from "./http";
export const scopes = [
  "ler_grupo",
  "responder_grupo",
  "ler_conversa",
  "responder_conversa",
  "entrar_grupo",
  "mark_chat_as_read",
] as const;
export type Scope = (typeof scopes)[number];
export const invite = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{16,32}$/);
export const textBody = z.string().trim().min(1).max(4096);
export function jid(value: string) {
  const raw = value.trim();
  if (
    /^[0-9]{5,24}(-[0-9]{1,20})?@g\.us$/.test(raw) ||
    /^\d{5,20}@(lid|s\.whatsapp\.net)$/.test(raw)
  )
    return raw;
  if (/^\+?\d{7,15}$/.test(raw))
    return raw.replace("+", "") + "@s.whatsapp.net";
  throw new Problem(
    400,
    "Informe o telefone com DDI ou o identificador da conversa.",
  );
}
type Access = { scopes: string[]; peers: string[]; invites: string[] };
export function checkScope(access: Access, tool: Scope) {
  if (!access.scopes.includes(tool))
    throw new Problem(403, "Ferramenta sem permissão.");
}
export function allowedPeer(access: Access, tool: Scope, input: string) {
  checkScope(access, tool);
  const peer = jid(input);
  if (peer.endsWith("@g.us") !== tool.endsWith("_grupo"))
    throw new Problem(400, "Tipo de conversa incompatível.");
  if (access.peers.length && !access.peers.includes(peer))
    throw new Problem(403, "Destinatário fora da lista permitida.");
  return peer;
}
