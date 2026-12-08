import { definitions } from "@/lib/registry";
export function GET() {
  return Response.json({
    transport: "Streamable HTTP",
    endpoint: "/api/mcp",
    authentication: "Authorization: Bearer <token>",
    tools: definitions().map(({ example, ...tool }) => ({
      ...tool,
      example: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool.name, arguments: example },
      },
    })),
  });
}
