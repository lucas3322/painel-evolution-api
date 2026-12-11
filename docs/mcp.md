# MCP remoto de WhatsApp

O endereço do servidor é a origem HTTPS do painel seguida de `/api/mcp`. Escolha Streamable HTTP no cliente e use `Authorization: Bearer <token>`. Crie a credencial em **Números → Criar integração**. Ela fica vinculada a uma instância e às conversas e ferramentas liberadas no formulário.

O recurso público **GET /api/mcp/contract** contém o nome, descrição, JSON Schema de entrada e de saída e exemplo JSON-RPC de cada ferramenta. O contrato é gerado pelos mesmos schemas usados pelo servidor. O método MCP `tools/list` mostra apenas as ferramentas disponíveis para a credencial.

| Ferramenta | Exemplo de argumentos |
| --- | --- |
| list_chats | `{"query":"Ana","limit":20,"offset":0,"only_unread":false}` |
| ler_conversa | `{"destino":"Ana Souza","limite":10}` |
| get_chat | `{"chat_id":"5511999999999@s.whatsapp.net"}` |
| list_messages | `{"chat_id":"5511999999999@s.whatsapp.net","limit":10,"before_message_id":"ID_ORIGINAL"}` |
| search_messages | `{"query":"orçamento","limit":10}` |
| get_unread_summary | `{}` |
| create_draft | `{"chat_id":"5511999999999@s.whatsapp.net","text":"Recebido!","idempotency_key":"resposta-0001"}` |
| review_draft | `{"approval_id":"ID_DO_RASCUNHO"}` abre a confirmação no cliente. Com confirmação por texto habilitada, use `{"approval_id":"ID_DO_RASCUNHO","decision":"reject"}` ou `"approve"` após a resposta do usuário. |
| send_text_message | `{"chat_id":"5511999999999@s.whatsapp.net","text":"Olá!","idempotency_key":"envio-0001"}` |
| mark_chat_as_read | `{"chat_id":"5511999999999@s.whatsapp.net","idempotency_key":"leitura-0001"}` |

1. Use `list_chats` com `query` para buscar por parte do nome entre as conversas permitidas. O conector consulta os chats, a agenda sincronizada e as mensagens da instância pelos endpoints `findChats`, `findContacts` e `findMessages`. Se houver homônimos, confirme o destinatário e use o `chat_id` original. Para ler uma conversa privada pelo nome completo, use `ler_conversa`. Se o nome estiver indisponível, consulte pelo telefone com DDI ou pelo identificador da conversa.
2. Um rascunho pendente devolve `approval_id` e `review.question` com o destinatário e o texto completo. Habilite **Aprovar pelo assistente** uma vez para a credencial, em **Integrações** ou no cadastro de uma nova integração. A opção autoriza esse cliente a registrar decisões do usuário para seus próprios rascunhos. Chame `review_draft` com o ID. Clientes MCP com elicitação por formulário apresentam a decisão diretamente ao usuário. Reprovar registra `denied`. Fechar o formulário com a ação de cancelamento mantém o rascunho pendente. Em clientes que recebem respostas escritas, o servidor confia ao agente a coleta da decisão. O agente deve fazer a pergunta, esperar uma resposta explícita do usuário neste assistente e só então registrar `approve` ou `reject`. O painel também permite decidir em **Aprovações de agentes**. O prazo é de 30 minutos a partir da criação.
3. Com o status `approved`, chame `send_text_message` com os mesmos argumentos. O resultado `sent` contém o ID aceito pela Evolution. A mesma chave recupera o resultado da solicitação. Alterar o texto ou o destinatário exige novo rascunho, nova chave e nova aprovação. A instância compartilha um limite de cinco envios por minuto entre integrações e painel.
4. Para marcar como lida, habilite `mark_chat_as_read` e o escopo de leitura compatível. A primeira chamada registra os IDs recebidos abrangidos na solicitação. Aprove no painel e repita a chamada com a mesma chave para emitir os recibos. Leituras comuns e o webhook nunca executam essa operação.
5. Estados `unknown` ou `processing` após uma interrupção exigem conferência no histórico antes de criar outro envio. Uma resposta incerta não é reenviada automaticamente.

Para trocar de instância, crie uma credencial no outro número e substitua o Bearer no cliente. Revogue o token anterior em **Integrações → Revogar acesso**. A URL permanece a mesma. A chave global da Evolution fica nas variáveis privadas do Railway.

Em **Integrações**, a opção **Envio direto, sem aprovação por mensagem** libera `send_text_message`, `responder_conversa` e `responder_grupo` para envio imediato dentro dos escopos e destinatários da credencial. A lista MCP de ferramentas informa o modo ativo. `create_draft` continua preparando o texto quando o pedido for apenas de rascunho. A ativação da permissão exige um novo pedido de envio para despachar uma mensagem. Repetir a mesma chave conserva a idempotência e o limite por minuto se aplica aos dois modos.

### Exemplo de chamada após inicializar a sessão MCP

```bash
curl "$PAINEL_URL/api/mcp" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_chats","arguments":{"limit":5}}}'
```

Use o protocolo de inicialização e a negociação de versão do SDK do seu cliente. O servidor também aceita chamadas REST em `/api/v1/<ferramenta>` com a mesma política de acesso e aprovação.
