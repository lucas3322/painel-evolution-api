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
    remoteJidAlt: z.string().nullish(),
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
export function foldName(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/gu, " ");
}

const contactsSchema = z.array(z.object({
  remoteJid: z.string(),
  pushName: z.string().nullish(),
}));

async function contactNames(lineId: string, peer?: string) {
  const names = new Map<string, string>();
  for (let page = 1; page <= 200; page++) {
    const rows = contactsSchema.parse(await remote("/chat/findContacts/" + lineId, {
      where: peer ? { remoteJid: peer } : {}, offset: 500, page,
    }));
    for (const row of rows) {
      const name = row.pushName?.trim();
      if (name && name !== row.remoteJid.split("@")[0]) names.set(row.remoteJid, name);
    }
    if (rows.length < 500) return names;
  }
  throw new Problem(422, "Agenda muito extensa para consultar por nome.");
}

export async function* chats(grant: Grant, onlyUnread: boolean, peer?: string, query?: string) {
  if (peer) ensureRead(grant, peer);
  const term = query === undefined ? undefined : foldName(query);
  let names: Map<string, string> | undefined;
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
      const message = last.success && last.data.key.remoteJid === row.remoteJid ? last.data : undefined;
      const alt = message?.key.remoteJidAlt;
      const privateAlias = !group && alt && chatId.safeParse(alt).success &&
        !alt.endsWith("@g.us") && alt.endsWith("@lid") !== row.remoteJid.endsWith("@lid") ? alt : undefined;
      if (!group && !names) {
        try {
          names = await contactNames(grant.lineId, peer && !privateAlias ? peer : undefined);
        } catch (err) {
          if (term !== undefined) throw err;
          names = new Map();
        }
      }
      const senderName = !group && message?.key.fromMe === false ? message.pushName?.trim() : undefined;
      const name = (!group && (names?.get(row.remoteJid) || (privateAlias && names?.get(privateAlias)))) ||
        row.pushName?.trim() || senderName || null;
      if (term !== undefined && (!name || !foldName(name).includes(term))) continue;
      yield chatSchema.parse({
        chat_id: row.remoteJid,
        name,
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

export async function privateChatByName(grant: Grant, name: string) {
  let match: string | undefined;
  const term = foldName(name);
  for await (const chat of chats(grant, false, undefined, name)) {
    if (chat.is_group || !chat.name || foldName(chat.name) !== term) continue;
    if (match && match !== chat.chat_id)
      throw new Problem(409, "Há mais de uma conversa com esse nome. Use list_chats com query e confirme o chat_id com o usuário.");
    match = chat.chat_id;
  }
  if (!match) throw new Problem(404, "Nome não encontrado nas conversas permitidas. Use list_chats com parte do nome ou informe o telefone com DDI ou chat_id.");
  return match;
}

export async function messageSlice(grant: Grant, peer: string, limit: number, before?: string) {
  const rows = [];
  let found = before === undefined;
  for await (const message of messages(grant, peer)) {
    if (!found) {
      found = message.message_id === before;
      continue;
    }
    rows.push(message);
    if (rows.length === limit) break;
  }
  if (!found) throw new Problem(400, "Cursor não encontrado na conversa.");
  return rows;
}
