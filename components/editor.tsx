"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, QrCode, RefreshCw } from "lucide-react";
import { api, errorText } from "./client";
import { Button } from "./ui/button";
import Modal from "./modal";
import Inbox from "./inbox";
import { labels, toolNames, type Company, type Line } from "./models";

export type Editor = {
  kind: "company" | "line" | "connect" | "inbox" | "grant";
  line?: Line;
  companyId?: string;
};
const titles = {
  company: "Nova empresa",
  line: "Adicionar número",
  connect: "Conectar WhatsApp",
  inbox: "Mensagens do número",
  grant: "Nova integração",
};
const parts = (value: FormDataEntryValue | null) =>
  String(value ?? "")
    .split(/[\s,;]+/)
    .filter(Boolean);
export default function EditorDialog({
  edit,
  companies,
  close,
  updated,
}: {
  edit: Editor;
  companies: Company[];
  close: () => void;
  updated: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [token, setToken] = useState(""),
    [copied, setCopied] = useState(false);
  const [qr, setQr] = useState(""),
    [state, setState] = useState(edit.line?.state ?? ""),
    [joining, setJoining] = useState(false);
  const id = edit.line?.id;
  useEffect(() => {
    if (edit.kind !== "connect" || !id || state === "open" || !qr) return;
    let live = true,
      pending = false;
    const tick = setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const res = await api<{ state: string }>("/api/admin", {
          action: "refresh",
          lineId: id,
        });
        if (live) {
          setState(res.state);
          if (res.state === "open") {
            setQr("");
            await updated();
          }
        }
      } catch (err) {
        if (live) setError(errorText(err));
      } finally {
        pending = false;
      }
    }, 4000);
    return () => {
      live = false;
      clearInterval(tick);
    };
  }, [id, qr, state, edit.kind, updated]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const data = { ...Object.fromEntries(fd), action: edit.kind, lineId: id };
      if (edit.kind === "grant") {
        const result = await api<{ token: string }>("/api/admin", {
          ...data,
          scopes: fd.getAll("scopes"),
          chatApproval: fd.has("chatApproval"),
          directSend: fd.has("directSend"),
          peers: parts(fd.get("peers")),
          invites: parts(fd.get("invites")).map((v) =>
            v.replace(/^https:\/\/chat\.whatsapp\.com\//, ""),
          ),
        });
        setToken(result.token);
      } else if (edit.kind === "connect") {
        const result = await api<{ qr: string | null; state: string }>(
          "/api/admin",
          data,
        );
        setQr(result.qr ?? "");
        setState(result.state);
        if (!result.qr && result.state !== "open")
          setError(
            "A instância está iniciando. Gere o QR novamente em alguns segundos.",
          );
      } else await api("/api/admin", data);
      await updated();
      if (["line", "company"].includes(edit.kind)) close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={titles[edit.kind]} close={close}>
      {edit.line && (
        <p className="context-line">
          {edit.line.label} · +{edit.line.phone}
        </p>
      )}
      {edit.kind === "inbox" && edit.line ? (
        <Inbox line={edit.line} />
      ) : token ? (
        <div className="stack">
          <p className="success">
            <Check size={16} /> Integração criada
          </p>
          <label>
            Endpoint MCP
            <input readOnly value={location.origin + "/api/mcp"} />
          </label>
          <label>
            Token Bearer
            <input readOnly value={token} onFocus={(e) => e.target.select()} />
          </label>
          <p>Copie o token agora. Ele aparece apenas nesta tela.</p>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(token);
                setCopied(true);
              } catch {
                setError("Selecione o token e copie manualmente.");
              }
            }}
          >
            <Copy size={15} />
            {copied ? "Copiado" : "Copiar token"}
          </Button>
        </div>
      ) : (
        <form onSubmit={submit}>
          {edit.kind === "company" && (
            <label>
              Nome da empresa
              <input
                name="name"
                maxLength={100}
                required
                autoFocus
                placeholder="Ex. Aurora Comércio"
              />
            </label>
          )}
          {edit.kind === "line" && (
            <>
              <label>
                Empresa
                <select
                  name="companyId"
                  defaultValue={edit.companyId || companies[0]?.id}
                  required
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nome do número
                <input
                  name="label"
                  placeholder="Ex. Atendimento"
                  maxLength={100}
                  required
                />
              </label>
              <label>
                Telefone com DDI
                <input
                  type="tel"
                  name="phone"
                  placeholder="+5511999999999"
                  pattern="[+]?[1-9][0-9]{6,14}"
                  required
                />
              </label>
            </>
          )}
          {edit.kind === "connect" && (
            <>
              <div className="qr">
                {qr ? (
                  <img
                    src={qr}
                    width="230"
                    height="230"
                    alt="QR Code para conectar o WhatsApp"
                  />
                ) : state === "open" ? (
                  <Check size={56} />
                ) : (
                  <QrCode size={56} />
                )}
              </div>
              <p>
                {state === "open"
                  ? "O WhatsApp está conectado."
                  : "No WhatsApp desse número, abra Aparelhos conectados, toque em Conectar aparelho e escaneie o QR Code."}
              </p>
              <span className={"badge " + state}>{labels[state]}</span>
            </>
          )}
          {edit.kind === "grant" && (
            <>
              <label>
                Nome da integração
                <input
                  name="name"
                  placeholder="Ex. Agente de atendimento"
                  maxLength={100}
                  required
                />
              </label>
              <fieldset>
                <legend>Ferramentas permitidas</legend>
                {toolNames.map((tool) => (
                  <label className="check" key={tool}>
                    <input
                      type="checkbox"
                      name="scopes"
                      value={tool}
                      defaultChecked={tool === "ler_conversa"}
                      onChange={(e) => {
                        if (tool === "entrar_grupo")
                          setJoining(e.target.checked);
                      }}
                    />
                    {tool}
                  </label>
                ))}
              </fieldset>
              <label className="check">
                <input type="checkbox" name="chatApproval" />
                Aprovar pelo assistente
              </label>
              <p className="hint">Permite ao agente registrar sua aprovação ou reprovação depois de mostrar a mensagem e o destinatário.</p>
              <label className="check">
                <input type="checkbox" name="directSend" />
                Envio direto, sem aprovação por mensagem
              </label>
              <label>
                Destinatários permitidos <small>Opcional</small>
                <textarea
                  name="peers"
                  placeholder="Um telefone ou JID por linha"
                  rows={2}
                />
              </label>
              <p className="hint">
                Em branco, libera todos os destinatários deste número para as
                ferramentas escolhidas.
              </p>
              {joining && (
                <>
                  <label>
                    Convites para entrar em novos grupos (opcional)
                    <textarea
                      name="invites"
                      rows={2}
                      aria-describedby="invites-help"
                      placeholder="Um link de convite do WhatsApp por linha"
                    />
                  </label>
                  <p id="invites-help" className="hint">
                    Cada link libera a entrada em um novo grupo. Para conversar em
                    grupos dos quais o número já participa, deixe em branco.
                  </p>
                </>
              )}
            </>
          )}
          <Button disabled={busy}>
            {edit.kind === "connect" && <RefreshCw size={15} />}
            {busy
              ? "Aguarde…"
              : edit.kind === "connect"
                ? state === "open"
                  ? "Verificar conexão"
                  : qr
                    ? "Renovar QR Code"
                    : "Gerar QR Code"
                : edit.kind === "grant"
                  ? "Gerar credencial"
                  : "Salvar"}
          </Button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
