import type { Line } from "@prisma/client";
import { db } from "./db";
import { hookKey } from "./auth";
import { Problem, setting } from "./http";

export async function remote(path: string, body?: object) {
  let response: Response;
  try {
    response = await fetch(setting("EVOLUTION_URL").replace(/\/$/, "") + path, {
      method: body ? "POST" : "GET",
      headers: {
        apikey: setting("EVOLUTION_API_KEY"),
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(18000),
    });
  } catch (err) {
    if (err instanceof Problem) throw err;
    throw new Problem(
      502,
      "A Evolution API não respondeu. Confira o status antes de repetir o envio.",
    );
  }
  if (!response.ok)
    throw new Problem(
      response.status === 404 ? 404 : 502,
      "Evolution API retornou HTTP " + response.status + ".",
    );
  return response.json();
}
export function webhookConfig(id: string) {
  return {
    enabled: true,
    url: new URL("/api/webhook/" + id, setting("WEBHOOK_BASE_URL")).href,
    headers: { "x-webhook-token": hookKey(id) },
    byEvents: false,
    base64: false,
    events: ["MESSAGES_UPSERT", "SEND_MESSAGE", "CONNECTION_UPDATE"],
  };
}
export function stateOf(raw: unknown) {
  return raw === "open"
    ? "open"
    : raw === "connecting"
      ? "connecting"
      : "close";
}
export async function refresh(line: Line) {
  const result = await remote("/instance/connectionState/" + line.id);
  const state = stateOf(result.instance?.state);
  await db.line.update({ where: { id: line.id }, data: { state } });
  return state;
}
export async function connect(line: Line) {
  let state: string;
  try {
    state = await refresh(line);
  } catch (error) {
    if (!(error instanceof Problem) || error.status !== 404) throw error;
    await remote("/instance/create", {
      instanceName: line.id,
      integration: "WHATSAPP-BAILEYS",
      qrcode: false,
      readMessages: false,
      readStatus: false,
      webhook: webhookConfig(line.id),
    });
    state = "connecting";
  }
  // Reapply the callback after a domain or secret rotation.
  await remote("/webhook/set/" + line.id, { webhook: webhookConfig(line.id) });
  if (state === "open") return { state, qr: null };
  const result = await remote("/instance/connect/" + line.id);
  state = stateOf(result.instance?.state ?? "connecting");
  await db.line.update({ where: { id: line.id }, data: { state } });
  const qr =
    typeof result.base64 === "string" &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(result.base64)
      ? result.base64
      : null;
  return { state, qr };
}
export async function sendText(lineId: string, peer: string, body: string) {
  const result = await remote("/message/sendText/" + lineId, {
    number: peer,
    text: body,
  });
  const remoteId = result.key?.id;
  if (typeof remoteId !== "string")
    throw new Problem(
      502,
      "Envio sem confirmação. Consulte a conversa antes de repetir.",
    );
  await db.message.upsert({
    where: { lineId_jid_remoteId: { lineId, jid: peer, remoteId } },
    update: {},
    create: {
      lineId,
      jid: peer,
      remoteId,
      body,
      outgoing: true,
      sentAt: new Date(),
    },
  });
  return { id: remoteId };
}
export async function joinGroup(lineId: string, code: string) {
  return remote(
    "/group/acceptInviteCode/" +
      lineId +
      "?inviteCode=" +
      encodeURIComponent(code),
  );
}
