import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  InitializeRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { Grant } from "@prisma/client";
import type { AskUser } from "@/lib/approval";
import { randomUUID } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authorize } from "@/lib/auth";
import { definitions, runTool } from "@/lib/registry";
import { failure, jsonBody, originCheck, Problem } from "@/lib/http";
import { ZodError } from "zod";
type Session = {
  grant: Grant;
  transport: WebStandardStreamableHTTPServerTransport;
  touch: () => void;
};
const sessions = new Map<string, Session>();

async function openSession(grant: Grant, interactive: boolean) {
  const server = new Server(
    { name: "painel-evolution", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: definitions(session.grant).map(({ example, ...tool }) => tool),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
    try {
      const askUser: AskUser | undefined = !interactive ? undefined : async question => {
        const response = await server.elicitInput({
          message: question,
          requestedSchema: { type: "object", properties: {
            escolha: { type: "string", title: "Sua decisão", enum: ["Aprovar", "Reprovar"] },
          }, required: ["escolha"] },
        }, { relatedRequestId: extra.requestId, signal: extra.signal, timeout: 5 * 60_000 });
        if (response.action === "decline") return "reject";
        if (response.action !== "accept") return null;
        if (response.content?.escolha === "Reprovar") return "reject";
        return response.content?.escolha === "Aprovar" ? "approve" : null;
      };
      const data = JSON.parse(
        JSON.stringify(
          await runTool(session.grant, params.name, params.arguments ?? {}, askUser),
        ),
      );
      return {
        structuredContent: data,
        content: [{ type: "text", text: JSON.stringify(data) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text:
              err instanceof Problem
                ? err.message
                : err instanceof ZodError
                  ? "Dados incompatíveis com o schema da operação."
                  : "Falha na operação.",
          },
        ],
      };
    }
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: interactive ? randomUUID : undefined,
    enableJsonResponse: !interactive,
    onsessioninitialized: id => { sessions.set(id, session); session.touch(); },
  });
  const session: Session = { grant, transport, touch() {
    clearTimeout(timer);
    timer = setTimeout(() => void server.close(), 30 * 60_000);
    timer.unref();
  } };
  server.onclose = () => {
    clearTimeout(timer);
    if (transport.sessionId) sessions.delete(transport.sessionId);
  };
  await server.connect(transport);
  return { server, transport };
}

async function handle(req: Request) {
  try {
    originCheck(req, false);
    const grant = await authorize(req);
    const id = req.headers.get("mcp-session-id");
    const body = req.method === "POST" ? await jsonBody(req) : undefined;
    if (id) {
      const session = sessions.get(id);
      if (!session || session.grant.id !== grant.id)
        throw new Problem(404, "Sessão MCP encerrada. Reconecte o cliente.");
      session.grant = grant;
      session.touch();
      return await session.transport.handleRequest(req, { parsedBody: body });
    }
    if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    const init = InitializeRequestSchema.safeParse(body);
    const elicitation = init.success ? init.data.params.capabilities.elicitation : undefined;
    const interactive = !!elicitation && (!!elicitation.form || Object.keys(elicitation).length === 0);
    if (interactive && sessions.size >= 512) throw new Problem(503, "Limite de sessões interativas atingido.");
    const { server, transport } = await openSession(grant, interactive);
    try {
      return await transport.handleRequest(req, { parsedBody: body });
    } finally {
      if (!transport.sessionId) await server.close();
    }
  } catch (err) {
    return failure(err);
  }
}
export { handle as GET, handle as POST, handle as DELETE };
