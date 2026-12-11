"use client";

import { useRef, useState } from "react";
import { Cable, Check, Copy } from "lucide-react";
import Modal from "./modal";
import { Button } from "./ui/button";

export default function ConnectMcp() {
  const [prompt, setPrompt] = useState("");
  const [feedback, setFeedback] = useState<"idle" | "copied" | "manual">("idle");
  const field = useRef<HTMLTextAreaElement>(null);

  function open() {
    const endpoint = new URL("/api/mcp", window.location.origin).href;
    setFeedback("idle");
    setPrompt(`Quero usar meu WhatsApp pelo conector MCP do Vínculo.

Servidor: ${endpoint}
Transporte: Streamable HTTP
Autenticação: Authorization: Bearer <TOKEN_DA_INTEGRACAO>

Se o conector ainda não estiver configurado, me oriente a adicionar o servidor e a inserir o token no campo de credenciais do cliente. Se este aplicativo não aceitar MCP remoto com Bearer, me avise. Nunca peça o token no chat.

Depois de conectar, consulte as ferramentas disponíveis e me diga quais operações estão liberadas. Aguarde meu pedido para consultar conversas. Quando eu indicar um contato pelo nome, procure com list_chats usando query. Se houver mais de uma correspondência, me peça para escolher o destinatário. Use o chat_id retornado para ler as mensagens ou preparar o rascunho com create_draft.

Quando eu pedir envio e a integração indicar envio direto ativo, chame send_text_message no primeiro pedido com o chat_id, o texto e uma chave de idempotência. Use a mesma chave se precisar repetir. Se eu pedir apenas um rascunho, use create_draft e aguarde.

Se a integração exigir aprovação e o status for pending, mostre o destinatário e o texto e peça minha decisão com review_draft. Se ela aceitar decisão por texto, aguarde minha resposta explícita antes de registrar approve ou reject. Após approved, use send_text_message com os mesmos argumentos. Se eu reprovar, encerre. Só marque uma conversa como lida quando eu pedir explicitamente.`);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback("copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback("manual");
    }
  }

  return (
    <>
      <Button variant="outline" className="ml-auto" onClick={open} aria-haspopup="dialog">
        <Cable size={16} aria-hidden="true" />conectar MCP
      </Button>
      {prompt && (
        <Modal title="Conectar MCP" close={() => setPrompt("")}>
          <p>Copie o prompt e cole no seu assistente. Para gerar o token, abra Números e clique em Criar integração no número desejado.</p>
          <label>
            Prompt para o assistente
            <textarea ref={field} value={prompt} readOnly rows={8} spellCheck={false} />
          </label>
          <Button onClick={copy}>
            {feedback === "copied" ? <Check size={16} /> : <Copy size={16} />}
            {feedback === "copied" ? "Prompt copiado" : "Copiar prompt"}
          </Button>
          <span role="status" className={feedback === "manual" ? "hint" : "sr-only"}>
            {feedback === "copied" && "Prompt copiado para a área de transferência."}
            {feedback === "manual" && "O texto está selecionado. Use a opção Copiar do seu dispositivo."}
          </span>
        </Modal>
      )}
    </>
  );
}
