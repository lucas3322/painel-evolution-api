import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { db } from "../lib/db";
import { runTool } from "../lib/registry";
import { authorize, digest, newToken } from "../lib/auth";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { POST } from "../app/api/mcp/route";

test("leituras, aprovação humana, escopos, revogação e idempotência concorrente", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(
    ["localhost", "127.0.0.1"].includes(url.hostname),
    "Use um Postgres de testes local.",
  );
  const peer = "5511999990000@s.whatsapp.net",
    other = "5511888880000@s.whatsapp.net",
    lid = "9988776655@lid",
    outbound = "5511777770000@s.whatsapp.net",
    inbound = "5511666660000@s.whatsapp.net",
    group = "120363123456@g.us";
  let sends = 0,
    receipts = 0;
  const destinations: string[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    let result: unknown;
    const row = (id: string, jid: string) => ({
      key: { id, remoteJid: jid, fromMe: false },
      message: { conversation: "Orçamento de teste" },
      messageType: "conversation",
      pushName: "Contato",
      messageTimestamp: 1700000000,
    });
    if (req.url?.includes("/findChats"))
      result = [
        { remoteJid: peer, unreadCount: 2, lastMessage: row("b", peer) },
        { remoteJid: other, unreadCount: 0, lastMessage: row("secret", other) },
        { remoteJid: group, lastMessage: row("group", group) },
        { remoteJid: inbound, lastMessage: row("in", inbound) },
        { remoteJid: outbound, lastMessage: { ...row("out", outbound), pushName: "Você", key: { id: "out", remoteJid: outbound, fromMe: true } } },
        { remoteJid: lid, lastMessage: { ...row("alias", lid), key: { id: "alias", fromMe: false, remoteJid: lid, remoteJidAlt: peer } } },
      ];
    else if (req.url?.includes("/findContacts"))
      result = [peer, other].map(remoteJid => ({ remoteJid, pushName: "Lúcas Pardinho Pessoal" }));
    else if (req.url?.includes("/findMessages"))
      result = {
        messages: {
          pages: 1,
          records: [row("b", peer), row("a", peer), row("secret", other)],
        },
      };
    else if (req.url?.includes("/sendText")) {
      destinations.push(body.number);
      sends++;
      result = { key: { id: "sent-" + sends } };
    } else if (req.url?.includes("/markMessageAsRead")) {
      receipts++;
      result = { read: "success" };
    } else {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(result));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  process.env.EVOLUTION_URL = "http://127.0.0.1:" + addr.port;
  process.env.EVOLUTION_API_KEY = "fixture";
  const co = await db.company.create({
    data: { name: "Teste " + randomUUID() },
  });
  const line = await db.line.create({
    data: {
      companyId: co.id,
      label: "Simulador",
      phone: "fixture-" + randomUUID(),
    },
  });
  const token = newToken(),
    g = await db.grant.create({
      data: {
        lineId: line.id,
        name: "Teste",
        scopes: ["ler_conversa", "responder_conversa", "mark_chat_as_read"],
        peers: [peer],
        invites: [],
        digest: digest(token),
      },
    });
  const call = async (name: string, args: unknown) =>
    JSON.parse(JSON.stringify(await runTool(g, name, args)));
  try {
    const named = await call("list_chats", { query: " LUCAS  pardinho " });
    assert.deepEqual(named.chats.map((c: { chat_id: string }) => c.chat_id), [peer]);
    assert.equal(named.chats[0].name, "Lúcas Pardinho Pessoal");
    const first = await call("ler_conversa", { destino: "Lucas pardinho Pessoal", limite: 1 });
    assert.equal(first.chat_id, peer);
    assert.equal(first.mensagens[0].remoteId, "b");
    const second = await call("ler_conversa", { destino: peer, cursor: first.proximoCursor });
    assert.deepEqual(second.mensagens.map((m: { remoteId: string }) => m.remoteId), ["a"]);
    assert.equal(second.proximoCursor, null);
    const all = { ...g, scopes: [...g.scopes, "ler_grupo"], peers: [] };
    const page = await runTool(all, "list_chats", {}) as { chats: { chat_id: string; name: string | null }[] };
    const names = new Map(page.chats.map(c => [c.chat_id, c.name]));
    assert.equal(names.get(lid), "Lúcas Pardinho Pessoal");
    assert.equal(names.get(inbound), "Contato");
    assert.equal(names.get(outbound), null);
    assert.equal(names.get(group), null);
    await assert.rejects(runTool({ ...g, peers: [] }, "ler_conversa", { destino: "Lucas pardinho Pessoal" }), /mais de uma/);
    await assert.rejects(call("ler_conversa", { destino: "Contato inexistente" }), /Nome não encontrado/);
    assert.equal(sends, 0);
    assert.equal(receipts, 0);
    assert.equal(
      (await call("list_chats", { only_unread: true })).chats[0].chat_id,
      peer,
    );
    assert.equal(
      (await call("get_chat", { chat_id: peer })).chat.unread_count,
      2,
    );
    assert.equal(
      (await call("list_messages", { chat_id: peer, before_message_id: "b" }))
        .messages[0].message_id,
      "a",
    );
    assert.equal(
      (await call("search_messages", { query: "orçamento" })).messages.length,
      2,
    );
    assert.equal((await call("get_unread_summary", {})).total_unread, 2);
    assert.equal(receipts, 0);
    await assert.rejects(call("get_chat", { chat_id: other }));
    const args = {
      chat_id: peer,
      text: "Teste autorizado no simulador",
      idempotency_key: randomUUID(),
    };
    const draft = await call("create_draft", args);
    assert.ok(draft.review.question.includes(args.text));
    assert.ok(draft.review.question.includes(peer));
    assert.equal((await call("send_text_message", args)).status, "pending");
    assert.equal(sends, 0);
    const review = { approval_id: draft.approval_id };
    await assert.rejects(call("review_draft", { ...review, decision: "approve" }), /desativada/);
    await assert.rejects(runTool({ ...g, id: "another" }, "review_draft", review), /não encontrado/);
    await assert.rejects(runTool({ ...g, peers: [other] }, "review_draft", review), /permitida/);
    await assert.rejects(runTool(g, "review_draft", review, async () => "approve"), /desativada/);
    const delegated = await db.grant.update({ where: { id: g.id }, data: { chatApproval: true } });
    const transport = new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
      fetch: (url, init) => POST(new Request(url, init)),
    });
    const client = new Client({ name: "teste", version: "1" }, { capabilities: { elicitation: { form: {} } } });
    let choice: "cancel" | "Aprovar" | "Reprovar" = "cancel";
    client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
      assert.ok(params.message.includes(peer) && params.message.includes(args.text));
      return choice === "cancel" ? { action: "cancel" } : { action: "accept", content: { escolha: choice } };
    });
    const nativeReview = async (id: string) => {
      const response = await client.callTool({ name: "review_draft", arguments: { approval_id: id } });
      assert.ok(!response.isError, JSON.stringify(response.content));
      return (response.structuredContent as { status: string }).status;
    };
    try {
      await client.connect(transport);
      assert.ok(transport.sessionId);
      assert.equal(await nativeReview(draft.approval_id), "pending");
      choice = "Reprovar";
      const deniedArgs = { ...args, idempotency_key: randomUUID() };
      const denied = await call("create_draft", deniedArgs);
      assert.equal(await nativeReview(denied.approval_id), "denied");
      assert.equal((await call("send_text_message", deniedArgs)).status, "denied");
      choice = "Aprovar";
      assert.equal(await nativeReview(draft.approval_id), "approved");
      assert.equal(sends, 0);
    } finally {
      await transport.terminateSession();
      await client.close();
    }
    for (const [decision, expected] of [["approve", "approved"], ["reject", "denied"]]) {
      const item = await call("create_draft", { ...args, idempotency_key: randomUUID() });
      const params = { approval_id: item.approval_id, decision };
      const state = await runTool(delegated, "review_draft", params) as { status: string };
      assert.equal(state.status, expected);
      assert.deepEqual(await runTool(delegated, "review_draft", params), state);
      await assert.rejects(runTool(delegated, "review_draft", { ...params, decision: decision === "approve" ? "reject" : "approve" }), /outra decisão/);
    }
    const expired = await call("create_draft", { ...args, idempotency_key: randomUUID() });
    await db.approval.update({ where: { id: expired.approval_id }, data: { createdAt: new Date(Date.now() - 31 * 60000) } });
    await assert.rejects(runTool(delegated, "review_draft", { approval_id: expired.approval_id, decision: "approve" }), /expirado/);
    const interrupted = await call("create_draft", { ...args, idempotency_key: randomUUID() });
    await assert.rejects(runTool(delegated, "review_draft", { approval_id: interrupted.approval_id }, async () => {
      await db.grant.update({ where: { id: g.id }, data: { chatApproval: false } });
      return "approve";
    }), /acesso alterado/);
    assert.equal((await db.approval.findUniqueOrThrow({ where: { id: interrupted.approval_id } })).state, "pending");
    await Promise.all([
      call("send_text_message", args),
      call("send_text_message", args),
    ]);
    assert.equal(sends, 1);
    assert.equal((await call("send_text_message", args)).message_id, "sent-1");
    await assert.rejects(
      call("send_text_message", { ...args, text: "Texto diferente" }),
    );
    const read = { chat_id: peer, idempotency_key: randomUUID() },
      r = await call("mark_chat_as_read", read);
    assert.equal(receipts, 0);
    await db.approval.update({
      where: { id: r.approval_id },
      data: { state: "approved" },
    });
    assert.equal((await call("mark_chat_as_read", read)).status, "read");
    assert.equal(receipts, 1);
    const direct = await db.grant.update({ where: { id: g.id }, data: {
      directSend: true, peers: [peer, lid, group], scopes: [...g.scopes, "responder_grupo"],
    } });
    const directArgs = { ...args, chat_id: lid, idempotency_key: randomUUID() };
    await Promise.all([runTool(direct, "send_text_message", directArgs), runTool(direct, "send_text_message", directArgs)]);
    const repeated = await runTool(direct, "send_text_message", directArgs);
    assert.ok("status" in repeated && "message_id" in repeated);
    assert.equal(repeated.status, "sent");
    assert.equal(repeated.message_id, "sent-2");
    assert.deepEqual(destinations, [peer, lid]);
    await assert.rejects(runTool(direct, "send_text_message", { ...directArgs, text: "Mudou" }), /idempotência/);
    await assert.rejects(runTool(direct, "send_text_message", { ...directArgs, chat_id: other }), /permitida/);
    const draftOnly = { ...args, idempotency_key: randomUUID() };
    const saved = await runTool(direct, "create_draft", draftOnly) as { status: string; approval_id: string };
    assert.equal(saved.status, "pending");
    assert.equal(sends, 2);
    await db.approval.update({ where: { id: saved.approval_id }, data: { state: "denied" } });
    const deniedDirect = await runTool(direct, "send_text_message", draftOnly) as { status: string };
    assert.equal(deniedDirect.status, "denied");
    await runTool(direct, "responder_grupo", { destino: group, texto: "Teste grupo", idempotency_key: randomUUID() });
    await runTool(direct, "responder_conversa", { destino: lid, texto: "Teste privado", idempotency_key: randomUUID() });
    assert.deepEqual(destinations, [peer, lid, group, lid]);
    await runTool(direct, "send_text_message", { ...directArgs, idempotency_key: randomUUID() });
    await assert.rejects(runTool(direct, "send_text_message", { ...directArgs, idempotency_key: randomUUID() }), /por minuto/);
    await db.grant.update({ where: { id: g.id }, data: { directSend: false } });
    await assert.rejects(runTool(direct, "send_text_message", { ...directArgs, idempotency_key: randomUUID() }), /desabilitado/);
    assert.equal(sends, 5);
    const req = new Request("http://localhost", {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal((await authorize(req)).id, g.id);
    await db.grant.delete({ where: { id: g.id } });
    await assert.rejects(authorize(req));
  } finally {
    await db.approval.deleteMany({ where: { lineId: line.id } });
    await db.message.deleteMany({ where: { lineId: line.id } });
    await db.grant.deleteMany({ where: { lineId: line.id } });
    await db.line.delete({ where: { id: line.id } });
    await db.company.delete({ where: { id: co.id } });
    await db.$disconnect();
    server.close();
  }
});
