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
| send_text_message | Os mesmos três argumentos do rascunho aprovado. |
| mark_chat_as_read | `{"chat_id":"5511999999999@s.whatsapp.net","idempotency_key":"leitura-0001"}` |

1. Use `list_chats` com `query` para buscar por parte do nome entre as conversas permitidas. O conector consulta os chats, a agenda sincronizada e as mensagens da instância pelos endpoints `findChats`, `findContacts` e `findMessages`. Se houver homônimos, confirme o destinatário e use o `chat_id` original. Para ler uma conversa privada pelo nome completo, use `ler_conversa`. Se o nome estiver indisponível, consulte pelo telefone com DDI ou pelo identificador da conversa.
2. A ferramenta `create_draft` registra a combinação de credencial, instância, texto, destinatário e chave. O administrador abre **Visão geral → Aprovações de agentes**, confere o número, o texto e o destinatário, e aprova ou recusa. A aprovação expira em 30 minutos. Aprovar no painel mantém a mensagem aguardando a chamada de envio.
3. Chame `send_text_message` com os mesmos argumentos. O resultado `sent` contém o ID da mensagem aceito pela Evolution. Uma chamada direta sem rascunho produz `pending` e também exige aprovação no painel. A mesma chave recupera o resultado da solicitação. Uma mudança de conteúdo ou destinatário com a mesma chave gera conflito. Há um limite de cinco envios por minuto por instância, compartilhado entre integrações e painel.
4. Para marcar como lida, habilite `mark_chat_as_read` e o escopo de leitura compatível. A primeira chamada registra os IDs recebidos abrangidos na solicitação. Aprove no painel e repita a chamada com a mesma chave para emitir os recibos. Leituras comuns e o webhook nunca executam essa operação.
5. Estados `unknown` ou `processing` após uma interrupção exigem conferência no histórico antes de criar outro envio. Uma resposta incerta não é reenviada automaticamente.

Para trocar de instância, crie uma credencial no outro número e substitua o Bearer no cliente. Revogue o token anterior em **Integrações → Revogar acesso**. A URL permanece a mesma. A chave global da Evolution fica nas variáveis privadas do Railway.

### Exemplo de chamada após inicializar a sessão MCP

```bash
curl "$PAINEL_URL/api/mcp" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_chats","arguments":{"limit":5}}}'
```

Use o protocolo de inicialização e a negociação de versão do SDK do seu cliente. O servidor também aceita chamadas REST em `/api/v1/<ferramenta>` com a mesma política de acesso e aprovação.
