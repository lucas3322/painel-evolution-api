"use client";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Building2,
  Cable,
  ChevronRight,
  CircleDot,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  QrCode,
  Search,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { api, errorText } from "./client";
import { labels, type Company, type Line } from "./models";
import Approvals from "./approvals";
import ConnectMcp from "./connect-mcp";
import EditorDialog, { type Editor } from "./editor";
import Modal from "./modal";

const pages = [
  { title: "Visão geral", icon: LayoutDashboard },
  { title: "Empresas", icon: Building2 },
  { title: "Números", icon: Smartphone },
  { title: "Integrações", icon: Cable },
] as const;
type Page = (typeof pages)[number]["title"];
export default function Workspace() {
  const [page, setPage] = useState<Page>("Visão geral"),
    [companies, setCompanies] = useState<Company[]>([]),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("");
  const [edit, setEdit] = useState<Editor | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [menu, setMenu] = useState(false);
  const [revoke, setRevoke] = useState<{
    id: string;
    lineId: string;
    name: string;
  } | null>(null);
  const refresh = useCallback(async () => {
    const data = await api<{ companies: Company[] }>("/api/admin");
    setCompanies(data.companies);
    setError("");
  }, []);
  useEffect(() => {
    const update = () =>
      refresh()
        .catch((err) => setError(errorText(err)))
        .finally(() => setLoading(false));
    void update();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void update();
    }, 15000);
    return () => clearInterval(timer);
  }, [refresh]);
  function navigate(p: Page, company = "") {
    setPage(p);
    setFilter(company);
    setSearch("");
    setMenu(false);
  }
  const lines = companies.flatMap((c) =>
    c.lines.map((l) => ({ ...l, company: c.name })),
  );
  const online = lines.filter((l) => l.state === "open").length;
  const grants = lines.flatMap((l) => l.grants.map((g) => ({ ...g, line: l })));
  const actionLine = () =>
    setEdit(
      companies.length
        ? { kind: "line", companyId: filter }
        : { kind: "company" },
    );
  const stats = [
    { title: "Empresas", value: companies.length, icon: Building2 },
    { title: "Números cadastrados", value: lines.length, icon: Smartphone },
    { title: "Números conectados", value: online, icon: Activity },
    { title: "Integrações ativas", value: grants.length, icon: Cable },
  ];
  const matches = (s: string) =>
    s.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  function lineActions(l: Line) {
    return (
      <div className="actions">
        <Button
          variant="outline"
          onClick={() => setEdit({ kind: "connect", line: l })}
        >
          <QrCode size={15} />
          Conexão
        </Button>
        <button
          className="icon-btn"
          title="Mensagens"
          aria-label={"Mensagens de " + l.label}
          onClick={() => setEdit({ kind: "inbox", line: l })}
        >
          <MessageSquare size={17} />
        </button>
        <button
          className="icon-btn"
          title="Criar integração"
          aria-label={"Criar integração para " + l.label}
          onClick={() => setEdit({ kind: "grant", line: l })}
        >
          <Cable size={17} />
        </button>
      </div>
    );
  }
  const visibleLines = lines.filter(
    (l) =>
      (!filter || l.companyId === filter) &&
      matches(l.label + l.company + l.phone),
  );
  const companyRows = companies.filter((c) => matches(c.name));
  return (
    <div className="shell">
      {menu && (
        <button
          className="veil"
          aria-label="Fechar menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "show" : "")}>
        <Brand />
        <nav>
          {pages.map(({ title, icon: Icon }) => (
            <button
              key={title}
              className={page === title ? "active" : ""}
              onClick={() => navigate(title)}
            >
              <Icon size={19} />
              {title}
            </button>
          ))}
        </nav>
        <div className="account">
          <span>AD</span>
          <div>
            <strong>Administrador</strong>
            <small>Painel de gestão</small>
          </div>
          <button
            title="Sair"
            aria-label="Sair"
            onClick={async () => {
              try {
                await api("/api/session", undefined, "DELETE");
                location.reload();
              } catch (e) {
                setError(errorText(e));
              }
            }}
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <button
            aria-label="Abrir menu"
            className="mobile-menu icon-btn"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <span>Workspace</span>
          <ChevronRight size={14} />
          <strong>{page}</strong>
          <ConnectMcp />
        </div>
        <div className="page">
          <header className="page-head">
            <div>
              <h1>{page}</h1>
              <p>
                {
                  {
                    "Visão geral":
                      "Acompanhe as conexões de WhatsApp das suas empresas.",
                    Empresas:
                      "Organize as empresas e seus números de WhatsApp.",
                    Números:
                      "Conecte aparelhos, acompanhe o status e envie mensagens.",
                    Integrações:
                      "Gerencie as credenciais e permissões dos agentes e plataformas.",
                  }[page]
                }
              </p>
            </div>
            {page === "Números" ? (
              <Button onClick={actionLine}>
                <Plus size={17} />
                {companies.length ? "Adicionar número" : "Nova empresa"}
              </Button>
            ) : (
              page !== "Integrações" && (
                <Button onClick={() => setEdit({ kind: "company" })}>
                  <Plus size={17} />
                  Nova empresa
                </Button>
              )
            )}
          </header>
          {error && (
            <div role="alert" className="error">
              {error}{" "}
              <button
                onClick={() => refresh().catch((e) => setError(errorText(e)))}
              >
                Tentar novamente
              </button>
            </div>
          )}
          {page === "Visão geral" && (
            <div className="stats">
              {stats.map(({ title, value, icon: Icon }) => (
                <div className="stat" key={title}>
                  <i>
                    <Icon size={18} />
                  </i>
                  <span>{title}</span>
                  <strong>{loading ? "—" : value}</strong>
                </div>
              ))}
            </div>
          )}
          <section className="panel">
            <div className="panel-head">
              <h2>
                {page === "Visão geral"
                  ? "Empresas"
                  : page === "Empresas"
                    ? "Empresas cadastradas"
                    : page === "Números"
                      ? "Números cadastrados"
                      : "Credenciais ativas"}
              </h2>
              {page === "Visão geral" ? (
                <button className="link" onClick={() => navigate("Empresas")}>
                  Ver todas <ArrowRight size={15} />
                </button>
              ) : (
                <div className="search">
                  <Search size={16} />
                  <input
                    aria-label="Buscar"
                    placeholder="Buscar…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              )}
            </div>
            {page === "Números" && companies.length > 0 && (
              <div className="filter">
                <select
                  aria-label="Filtrar empresa"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">Todas as empresas</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {loading ? (
              <div className="empty">Carregando…</div>
            ) : page === "Visão geral" || page === "Empresas" ? (
              companyRows.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Empresa</th>
                        <th>Números</th>
                        <th>Conectados</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {(page === "Visão geral"
                        ? companyRows.slice(0, 8)
                        : companyRows
                      ).map((c) => (
                        <tr key={c.id}>
                          <td>
                            <div className="cell-title">
                              <i>{c.name.slice(0, 2).toUpperCase()}</i>
                              <b>{c.name}</b>
                            </div>
                          </td>
                          <td>{c.lines.length}</td>
                          <td>
                            {c.lines.filter((l) => l.state === "open").length}
                          </td>
                          <td>
                            <button
                              className="link"
                              onClick={() => navigate("Números", c.id)}
                            >
                              Ver números <ChevronRight size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty
                  icon={Building2}
                  title={
                    search
                      ? "Nenhuma empresa encontrada"
                      : "Cadastre sua primeira empresa"
                  }
                  description={
                    search
                      ? "Tente outro termo na busca."
                      : "Cada empresa reúne seus números, mensagens e integrações."
                  }
                  action={
                    !search ? (
                      <Button
                        variant="outline"
                        onClick={() => setEdit({ kind: "company" })}
                      >
                        <Plus size={15} />
                        Cadastrar empresa
                      </Button>
                    ) : null
                  }
                />
              )
            ) : page === "Números" ? (
              visibleLines.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Número</th>
                        <th>Empresa</th>
                        <th>Status</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleLines.map((l) => (
                        <tr key={l.id}>
                          <td>
                            <b>{l.label}</b>
                            <small>+{l.phone}</small>
                          </td>
                          <td>{l.company}</td>
                          <td>
                            <span className={"badge " + l.state}>
                              <CircleDot size={11} />
                              {labels[l.state]}
                            </span>
                          </td>
                          <td>{lineActions(l)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty
                  icon={Smartphone}
                  title="Nenhum número encontrado"
                  description="Cadastre um número e conecte o aparelho por QR Code."
                  action={
                    <Button variant="outline" onClick={actionLine}>
                      {companies.length
                        ? "Adicionar número"
                        : "Cadastrar empresa"}
                    </Button>
                  }
                />
              )
            ) : grants.filter((g) =>
                matches(g.name + g.line.label + g.line.company),
              ).length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Integração</th>
                      <th>Número</th>
                      <th>Ferramentas</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {grants
                      .filter((g) =>
                        matches(g.name + g.line.label + g.line.company),
                      )
                      .map((g) => (
                        <tr key={g.id}>
                          <td>
                            <b>{g.name}</b>
                            <small>{g.line.company}</small>
                          </td>
                          <td>{g.line.label}</td>
                          <td>
                            <div className="scope-list">
                              {g.scopes.map((s) => (
                                <code key={s}>{s}</code>
                              ))}
                            </div>
                            {g.scopes.some(s => s.startsWith("responder_")) && (
                              <>
                              <label className="check">
                                <input type="checkbox" checked={g.chatApproval}
                                  onChange={async e => {
                                    const enabled = e.target.checked;
                                    try {
                                      await api("/api/admin", { action: "chatApproval", id: g.id, lineId: g.line.id, enabled });
                                      await refresh();
                                    } catch (err) { setError(errorText(err)); }
                                  }}
                                />
                                Aprovar pelo assistente
                              </label>
                              <label className="check">
                                <input type="checkbox" checked={g.directSend}
                                  onChange={async e => {
                                    const enabled = e.target.checked;
                                    try {
                                      await api("/api/admin", { action: "directSend", id: g.id, lineId: g.line.id, enabled });
                                      await refresh();
                                    } catch (err) { setError(errorText(err)); }
                                  }}
                                />
                                Envio direto, sem aprovação por mensagem
                              </label>
                              </>
                            )}
                          </td>
                          <td>
                            <button
                              className="icon-btn"
                              aria-label={"Revogar " + g.name}
                              onClick={() =>
                                setRevoke({
                                  id: g.id,
                                  lineId: g.line.id,
                                  name: g.name,
                                })
                              }
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                icon={Cable}
                title="Nenhuma integração encontrada"
                description="Abra um número para criar uma credencial MCP ou REST."
                action={
                  <Button variant="outline" onClick={() => navigate("Números")}>
                    Escolher número <ArrowRight size={15} />
                  </Button>
                }
              />
            )}
          </section>
          {page === "Visão geral" && (
            <section className="quick">
              <div className="quick-icon">
                <QrCode size={28} />
              </div>
              <div>
                <h3>Conexão por QR Code</h3>
                <p>Vincule um aparelho para receber e enviar mensagens.</p>
              </div>
              <Button variant="outline" onClick={() => navigate("Números")}>
                Gerenciar números <ArrowRight size={15} />
              </Button>
            </section>
          )}
          {(page === "Visão geral" || page === "Integrações") && <Approvals />}
        </div>
      </main>
      {edit && (
        <EditorDialog
          edit={edit}
          companies={companies}
          close={() => setEdit(null)}
          updated={refresh}
        />
      )}
      {revoke && (
        <Modal title="Revogar credencial?" close={() => setRevoke(null)}>
          <p>A integração {revoke.name} perderá o acesso a este número.</p>
          <Button
            onClick={async () => {
              try {
                await api("/api/admin", {
                  action: "revoke",
                  id: revoke.id,
                  lineId: revoke.lineId,
                });
                await refresh();
                setRevoke(null);
              } catch (err) {
                setError(errorText(err));
                setRevoke(null);
              }
            }}
          >
            Revogar acesso
          </Button>
        </Modal>
      )}
    </div>
  );
}
function Empty({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Building2;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={26} strokeWidth={1.6} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
