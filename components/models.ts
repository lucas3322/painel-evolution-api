export type Grant = {
  directSend: boolean;
  chatApproval: boolean;
  id: string;
  name: string;
  scopes: string[];
  peers: string[];
  createdAt: string;
};
export type Line = {
  id: string;
  companyId: string;
  label: string;
  phone: string;
  state: string;
  _count: { messages: number };
  grants: Grant[];
};
export type Company = {
  id: string;
  name: string;
  createdAt: string;
  lines: Line[];
};
export type Message = {
  id: string;
  jid: string;
  body: string;
  outgoing: boolean;
  sentAt: string;
  sender: string | null;
};
export const toolNames = [
  "ler_conversa",
  "responder_conversa",
  "ler_grupo",
  "responder_grupo",
  "entrar_grupo",
  "mark_chat_as_read",
] as const;
export const labels: Record<string, string> = {
  open: "Conectado",
  close: "Desconectado",
  connecting: "Conectando",
  pending: "Aguardando QR",
};
export const command = (
  action: string,
  values: Record<string, unknown> = {},
) => ({ action, ...values });
