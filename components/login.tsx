"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, Eye, EyeOff } from "lucide-react";
import { Brand, NetworkArt } from "./brand";
import { Button } from "./ui/button";
import { api, errorText } from "./client";
export default function Login() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(
        "/api/session",
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      location.reload();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <aside className="login-art">
        <Brand />
        <NetworkArt />
        <div className="art-caption">
          <span className="accent-line" />
          <h2>
            Central de conexões
            <br />
            do WhatsApp.
          </h2>
          <p>Empresas, números e agentes em um único painel.</p>
        </div>
      </aside>
      <section className="login-side">
        <div className="mobile-brand">
          <Brand />
        </div>
        <form onSubmit={submit} className="login-form">
          <div className="tile">
            <KeyRound size={23} />
          </div>
          <h1>Acessar painel</h1>
          <p>Entre com sua conta de administrador.</p>
          <label>
            E-mail
            <input
              name="email"
              type="email"
              autoComplete="username"
              placeholder="voce@empresa.com.br"
              required
            />
          </label>
          <label>
            Senha
            <span className="password">
              <input
                name="password"
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button disabled={busy}>
            {busy ? "Entrando…" : "Entrar no painel"}
            <ArrowRight size={17} />
          </Button>
        </form>
      </section>
    </main>
  );
}
