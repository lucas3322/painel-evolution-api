"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "./client";
import { Button } from "./ui/button";
type Row = {
  id: string;
  jid: string;
  kind: string;
  body: string;
  line: { label: string; company: { name: string } };
};
export default function Approvals() {
  const [rows, setRows] = useState<Row[]>([]),
    [error, setError] = useState("");
  const refresh = useCallback(
    async () =>
      setRows(
        (await api<{ requests: Row[] }>("/api/admin?approvals=1")).requests,
      ),
    [],
  );
  useEffect(() => {
    const load = () => refresh().catch((e) => setError(errorText(e)));
    void load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function decide(id: string, allow: boolean) {
    try {
      await api("/api/admin", { action: "decide", id, allow });
      await refresh();
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <section className="panel" style={{ marginTop: 20 }}>
      <div className="panel-head">
        <h2>Aprovações de agentes</h2>
        <span>{rows.length} pendentes</span>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!rows.length ? (
        <p className="p-5">Nenhuma solicitação pendente.</p>
      ) : (
        rows.map((r) => (
          <article className="p-5 border-b" key={r.id}>
            <b>
              {r.line.company.name} · {r.line.label}
            </b>
            <p>
              {r.kind === "read" ? "Marcar como lida" : "Enviar mensagem"} ·{" "}
              {r.jid}
            </p>
            <p className="my-3 whitespace-pre-wrap break-words">
              {r.kind === "text"
                ? r.body
                : JSON.parse(r.body).length + " mensagens recebidas"}
            </p>
            <div className="actions">
              <Button onClick={() => decide(r.id, true)}>Aprovar</Button>
              <Button variant="outline" onClick={() => decide(r.id, false)}>
                Recusar
              </Button>
            </div>
          </article>
        ))
      )}
    </section>
  );
}
