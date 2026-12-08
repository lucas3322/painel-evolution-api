"use client";
import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type FormEvent,
} from "react";
import { Inbox, Send } from "lucide-react";
import { api, errorText } from "./client";
import type { Line, Message } from "./models";
import { Button } from "./ui/button";
export default function InboxView({ line }: { line: Line }) {
  const [messages, setMessages] = useState<Message[]>([]),
    [more, setMore] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [peer, setPeer] = useState(""),
    [body, setBody] = useState(""),
    [notice, setNotice] = useState("");
  const load = useCallback(
    async (before?: string) => {
      const res = await api<{ messages: Message[]; more: boolean }>(
        "/api/admin?line=" +
          line.id +
          (before ? "&before=" + encodeURIComponent(before) : ""),
      );
      setMessages((old) =>
        before
          ? [
              ...old,
              ...res.messages.filter((m) => !old.some((o) => o.id === m.id)),
            ]
          : res.messages,
      );
      setMore(res.more);
    },
    [line.id],
  );
  useEffect(() => {
    load().catch((err) => setError(errorText(err)));
  }, [load]);
  const attempt = useRef({ signature: "", key: "" });
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const signature = JSON.stringify([line.id, peer, body]);
      if (attempt.current.signature !== signature)
        attempt.current = { signature, key: crypto.randomUUID() };
      const res = await api<{ status: string }>("/api/admin", {
        action: "send",
        lineId: line.id,
        destino: peer,
        texto: body,
        idempotency_key: attempt.current.key,
      });
      if (res.status !== "sent")
        throw new Error(
          "O envio ainda não foi confirmado. Consulte o histórico.",
        );
      attempt.current.signature = "";
      setBody("");
      setNotice("Mensagem enviada.");
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form onSubmit={send}>
        <label>
          Destinatário
          <input
            value={peer}
            onChange={(e) => setPeer(e.target.value)}
            placeholder="Telefone com DDI ou JID de grupo"
            required
          />
        </label>
        <label>
          Mensagem
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={4096}
            required
            rows={3}
          />
        </label>
        <Button disabled={busy}>
          <Send size={16} />
          Enviar mensagem
        </Button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="section-head">
        <h3>Histórico</h3>
        <Button
          variant="ghost"
          onClick={() => load().catch((err) => setError(errorText(err)))}
        >
          Atualizar
        </Button>
      </div>
      {!messages.length && (
        <p className="muted">
          <Inbox size={17} /> Nenhuma mensagem recebida ou enviada.
        </p>
      )}
      <div className="message-list">
        {messages.map((m) => (
          <article key={m.id}>
            <div>
              <strong>{m.outgoing ? "Enviada" : "Recebida"}</strong>
              <time>{new Date(m.sentAt).toLocaleString("pt-BR")}</time>
            </div>
            <button className="link" onClick={() => setPeer(m.jid)}>
              {m.jid}
            </button>
            {m.sender && <small>Participante · {m.sender}</small>}
            <p>{m.body}</p>
          </article>
        ))}
      </div>
      {more && (
        <Button
          variant="outline"
          onClick={() =>
            load(messages.at(-1)?.id).catch((err) => setError(errorText(err)))
          }
        >
          Carregar anteriores
        </Button>
      )}
    </>
  );
}
