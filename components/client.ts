export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const response = await fetch(path, {
    method: method ?? (body ? "POST" : "GET"),
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401 && path.startsWith("/api/admin")) {
    location.reload();
    throw new Error("Sessão expirada.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Falha na solicitação.");
  return result;
}
export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : "Falha na conexão.";
