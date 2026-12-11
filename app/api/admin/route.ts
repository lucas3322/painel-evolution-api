import { z } from "zod";
import { admin, digest, newToken } from "@/lib/auth";
import { db } from "@/lib/db";
import { requestAction, expiry } from "@/lib/approval";
import { connect, refresh } from "@/lib/evolution";
import {
  failure,
  jsonBody,
  label,
  originCheck,
  Problem,
  reply,
} from "@/lib/http";
import { invite, jid, scopes, textBody } from "@/lib/policy";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    await admin();
    const params = new URL(req.url).searchParams;
    if (params.has("approvals"))
      return reply({
        requests: await db.approval.findMany({
          where: { state: "pending", createdAt: { gte: expiry() } },
          orderBy: { createdAt: "asc" },
          include: {
            line: {
              select: { label: true, company: { select: { name: true } } },
            },
          },
        }),
      });
    const lineId = params.get("line");
    if (lineId) {
      const before = params.get("before");
      const messages = await db.message.findMany({
        where: { lineId },
        orderBy: [{ sentAt: "desc" }, { id: "desc" }],
        take: 51,
        ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      });
      return reply({
        messages: messages.slice(0, 50),
        more: messages.length > 50,
      });
    }
    const companies = await db.company.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        lines: {
          orderBy: { createdAt: "asc" },
          include: {
            _count: { select: { messages: true } },
            grants: {
              select: {
                id: true,
                name: true,
                scopes: true,
                chatApproval: true,
                directSend: true,
                peers: true,
                createdAt: true,
              },
              orderBy: { createdAt: "desc" },
            },
          },
        },
      },
    });
    return reply({ companies });
  } catch (err) {
    return failure(err);
  }
}
const common = { lineId: z.string().uuid() };
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("decide"), id: z.string(), allow: z.boolean() }),
  z.object({ action: z.literal("company"), name: label }),
  z.object({
    action: z.literal("line"),
    companyId: z.string(),
    label,
    phone: z.string().regex(/^\+?[1-9]\d{6,14}$/),
  }),
  z.object({ action: z.literal("connect"), ...common }),
  z.object({ action: z.literal("refresh"), ...common }),
  z.object({
    action: z.literal("send"),
    ...common,
    destino: z.string(),
    texto: textBody,
    idempotency_key: z.string().uuid(),
  }),
  z.object({
    action: z.literal("grant"),
    chatApproval: z.boolean().default(false),
    directSend: z.boolean().default(false),
    ...common,
    name: label,
    scopes: z.array(z.enum(scopes)).min(1).max(scopes.length),
    peers: z.array(z.string()).max(200),
    invites: z.array(invite).max(100).default([]),
  }),
  z.object({ action: z.literal("revoke"), ...common, id: z.string() }),
  z.object({ action: z.literal("chatApproval"), ...common, id: z.string(), enabled: z.boolean() }),
  z.object({ action: z.literal("directSend"), ...common, id: z.string(), enabled: z.boolean() }),
]);
export async function POST(req: Request) {
  try {
    originCheck(req);
    await admin();
    const op = command.parse(await jsonBody(req));
    if (op.action === "decide") {
      const changed = await db.approval.updateMany({
        where: { id: op.id, state: "pending", createdAt: { gte: expiry() } },
        data: { state: op.allow ? "approved" : "denied" },
      });
      if (!changed.count)
        throw new Problem(409, "Solicitação expirada ou já processada.");
      return reply({ ok: true });
    }
    if (op.action === "company")
      return reply(await db.company.create({ data: { name: op.name } }), 201);
    if (op.action === "line")
      return reply(
        await db.line.create({
          data: {
            companyId: op.companyId,
            label: op.label,
            phone: op.phone.replace("+", ""),
          },
        }),
        201,
      );
    const line = await db.line.findUniqueOrThrow({ where: { id: op.lineId } });
    switch (op.action) {
      case "connect":
        return reply(await connect(line));
      case "refresh":
        return reply({ state: await refresh(line) });
      case "send":
        return reply(
          await requestAction(
            {
              lineId: line.id,
              actor: "admin",
              key: op.idempotency_key,
              jid: jid(op.destino),
              kind: "text",
              body: op.texto,
            },
            true,
            true,
          ),
        );
      case "grant": {
        const token = newToken();
        await db.grant.create({
          data: {
            lineId: line.id,
            digest: digest(token),
            chatApproval: op.chatApproval,
            directSend: op.directSend,
            name: op.name,
            scopes: [...new Set(op.scopes)],
            peers: [...new Set(op.peers.map(jid))],
            invites: op.invites,
          },
        });
        return reply({ token }, 201);
      }
      case "revoke":
        await db.grant.deleteMany({ where: { lineId: line.id, id: op.id } });
        return reply({ ok: true });
      case "directSend":
      case "chatApproval":
        await db.grant.update({
          where: { id: op.id, lineId: line.id },
          data: { [op.action]: op.enabled },
        });
        return reply({ ok: true });
    }
  } catch (err) {
    return failure(err);
  }
}
