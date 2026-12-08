import type { Grant } from "@prisma/client";
import { z } from "zod";
import { remote } from "./evolution";
import { Problem } from "./http";
export const chatId = z
  .string()
  .regex(/^(?:\d{5,20}@(s\.whatsapp\.net|lid)|\d{5,24}(?:-\d{1,20})?@g\.us)$/);
export const chatSchema = z.object({
  chat_id: chatId,
  name: z.string().nullable(),
  masked_phone: z.string().nullable(),
  last_message: z.string().nullable(),
  timestamp: z.string().nullable(),
  unread_count: z.number().int(),
  is_group: z.boolean(),
});
export const messageSchema = z.object({
  message_id: z.string(),
  chat_id: chatId,
  sender: z.string().nullable(),
  sender_name: z.string().nullable(),
  text: z.string().nullable(),
  media_type: z.string().nullable(),
  timestamp: z.string(),
  direction: z.enum(["received", "sent"]),
  status: z.string().nullable(),
});
const incoming = z.object({
  key: z.object({
    id: z.string(),
    remoteJid: z.string(),
    participant: z.string().nullish(),
    fromMe: z.boolean(),
  }),
  pushName: z.string().nullish(),
  messageType: z.string().nullish(),
  message: z.record(z.string(), z.unknown()).nullish(),
  messageTimestamp: z.coerce.number(),
  status: z.string().nullish(),
  MessageUpdate: z.array(z.object({ status: z.string() })).optional(),
});
const sourceChat = z.object({
  remoteJid: z.string(),
  pushName: z.string().nullish(),
  updatedAt: z.string().nullish(),
  unreadCount: z.number().nullish(),
  lastMessage: z.unknown(),
});
function allowed(grant: Grant, peer: string) {
  return (
    chatId.safeParse(peer).success &&
    grant.scopes.includes(
      peer.endsWith("@g.us") ? "ler_grupo" : "ler_conversa",
    ) &&
    (!grant.peers.length || grant.peers.includes(peer))
  );
}
export function ensureRead(grant: Grant, peer: string) {
  if (!allowed(grant, peer))
    throw new Problem(403, "Conversa fora do escopo da credencial.");
}
function normalize(row: z.infer<typeof incoming>) {
  const content = row.message ?? {},
    type = row.messageType ?? Object.keys(content)[0] ?? "";
  const inner = content[type] as { caption?: unknown; text?: unknown } | null;
  const text = content.conversation ?? inner?.text ?? inner?.caption;
  return messageSchema.parse({
    message_id: row.key.id,
    chat_id: row.key.remoteJid,
    sender: row.key.participant ?? (row.key.fromMe ? null : row.key.remoteJid),
    sender_name: row.pushName ?? null,
    text: typeof text === "string" ? text : null,
    media_type: /image|video|audio|document|sticker/i.test(type) ? type : null,
    timestamp: new Date(row.messageTimestamp * 1000).toISOString(),
    direction: row.key.fromMe ? "sent" : "received",
    status: row.MessageUpdate?.at(-1)?.status ?? row.status ?? null,
  });
}
export async function* chats(grant: Grant, onlyUnread: boolean, peer?: string) {
  if (peer) ensureRead(grant, peer);
  for (let skip = 0; skip < 50000; skip += 100) {
    const rows = z
      .array(sourceChat)
      .parse(
        await remote("/chat/findChats/" + grant.lineId, {
          take: 100,
          skip,
          where: peer ? { remoteJid: peer } : {},
        }),
      );
    for (const row of rows) {
      if (
        !allowed(grant, row.remoteJid) ||
        (peer && row.remoteJid !== peer) ||
        (onlyUnread && !row.unreadCount)
      )
        continue;
      const last = incoming.safeParse(row.lastMessage),
        group = row.remoteJid.endsWith("@g.us");
      yield chatSchema.parse({
        chat_id: row.remoteJid,
        name: row.pushName ?? null,
        masked_phone: row.remoteJid.endsWith("@s.whatsapp.net")
          ? "•••• " + row.remoteJid.split("@")[0].slice(-4)
          : null,
        last_message: last.success ? normalize(last.data).text : null,
        timestamp: row.updatedAt ?? null,
        unread_count: row.unreadCount ?? 0,
        is_group: group,
      });
    }
    if (rows.length < 100) return;
  }
  throw new Problem(422, "Consulta ampla demais. Restrinja os destinatários.");
}
export async function* messages(grant: Grant, peer?: string) {
  if (peer) ensureRead(grant, peer);
  for (let page = 1; page <= 500; page++) {
    const res = z
      .object({
        messages: z.object({ pages: z.number(), records: z.array(incoming) }),
      })
      .parse(
        await remote("/chat/findMessages/" + grant.lineId, {
          where: peer ? { key: { remoteJid: peer } } : {},
          offset: 100,
          page,
        }),
      );
    for (const row of res.messages.records)
      if (
        allowed(grant, row.key.remoteJid) &&
        (!peer || peer === row.key.remoteJid)
      )
        yield normalize(row);
    if (page >= res.messages.pages || !res.messages.records.length) return;
  }
  throw new Problem(422, "Pesquisa ampla demais. Informe uma conversa.");
}
