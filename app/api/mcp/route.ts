import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authorize } from "@/lib/auth";
import { definitions, runTool } from "@/lib/registry";
import { failure, jsonBody, originCheck, Problem } from "@/lib/http";
import { ZodError } from "zod";
export async function POST(req: Request) {
  try {
    originCheck(req, false);
    const grant = await authorize(req),
      body = await jsonBody(req);
    const server = new Server(
      { name: "painel-evolution", version: "1.0.0" },
      { capabilities: { tools: {} } },
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: definitions(grant).map(({ example, ...tool }) => tool),
    }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      try {
        const data = JSON.parse(
          JSON.stringify(
            await runTool(grant, params.name, params.arguments ?? {}),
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
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(req, { parsedBody: body });
    } finally {
      await server.close();
    }
  } catch (err) {
    return failure(err);
  }
}
