# painel-evolution-api

**Vínculo** é um painel para administrar números de WhatsApp de várias empresas usando a Evolution API v2. Cada número tem uma instância, uma caixa de mensagens e credenciais próprias para agentes MCP e clientes HTTP. A interface e o backend rodam no mesmo serviço Next.js.

## Deploy no Railway

1. Crie um projeto e adicione os templates **PostgreSQL** e **Redis**. Use os nomes de serviço `Postgres` e `Redis` e mantenha os volumes persistentes. Os exemplos de [Postgres](deploy/postgres/.env.example) e [Redis](deploy/redis/.env.example) descrevem as variáveis geradas pelos templates.
2. Crie **evolution-api** a partir da imagem `evoapicloud/evolution-api:v2.3.8`. Adicione um volume em `/evolution/instances`. Gere o domínio público no Railway com porta de destino **8080**. No editor de variáveis, importe [o exemplo da Evolution](deploy/evolution-api/.env.example) e preencha `AUTHENTICATION_API_KEY` com um segredo aleatório. O serviço usa o schema `evolution` no PostgreSQL e o Redis pela rede privada. [Imagem oficial](https://hub.docker.com/r/evoapicloud/evolution-api/tags) · [Release](https://github.com/evolution-foundation/evolution-api/releases/tag/2.3.8)
3. Crie **painel** a partir deste repositório e da branch `main`. Mantenha a raiz do repositório como diretório de build. Gere o domínio público com porta de destino **3000**. Importe [as variáveis do painel](deploy/painel/.env.example). Preencha `ADMIN_EMAIL`, `ADMIN_PASSWORD` (mínimo de 16 caracteres) e `SESSION_SECRET` (mínimo de 32 caracteres). Gere cada segredo separadamente, por exemplo com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. Faça o deploy dos serviços. O [railway.json](railway.json) configura apenas o painel. O Dockerfile faz o build, o Railway aplica a migração no schema `painel` antes de iniciar. O script de inicialização também aplica migrações pendentes quando o serviço é criado pelo dashboard. O endpoint `/api/health` verifica a tabela de empresas. Se a URL do PostgreSQL já contiver parâmetros, acrescente o schema com `&schema=` em vez de `?schema=`. Os dois serviços precisam criar tabelas em seus respectivos schemas. [Variáveis no Railway](https://docs.railway.com/variables) · [Healthchecks](https://docs.railway.com/deployments/healthchecks)
5. Abra o domínio do painel e entre como administrador. Em **Empresas**, cadastre a empresa e abra **Ver números → Adicionar número**. Informe o telefone internacional e um nome, por exemplo “Atendimento”. Em **Conexão → Gerar QR Code**, escaneie o código com o WhatsApp do telefone informado. O nome da instância na Evolution é o UUID do cadastro. Se o código expirar, use **Renovar QR Code**. Confirme o estado **Conectado**.
6. Envie uma mensagem de outro aparelho para o número pareado. Abra **Mensagens → Atualizar** e selecione o identificador da conversa para responder. O painel guarda texto, legenda ou indicação de mídia, direção, participante de grupo e horário. O histórico começa quando o webhook da instância é ativado. Eventos repetidos são deduplicados por instância, conversa e ID da mensagem.

O painel tem um administrador global com acesso às empresas. Credenciais externas ficam restritas ao número escolhido. Os segredos da Evolution permanecem no servidor. Cada webhook exige a credencial da instância e verifica o nome de instância do evento. Se mudar o domínio de callback ou `SESSION_SECRET`, abra **Conexão → Verificar conexão** para reaplicar o webhook de cada número. A troca de senha ou de segredo invalida sessões administrativas.

## Conectar um agente MCP

Em **Números**, clique no ícone de integração do número e dê um nome à credencial. Selecione as ferramentas e, se necessário, informe os destinatários permitidos. Uma lista vazia libera os destinatários do número para os escopos marcados. Copie o token ao salvar. Para substituir permissões, crie uma nova credencial, atualize o cliente e revogue a anterior em **Integrações**.

No cliente de agentes, selecione **Streamable HTTP**, URL `https://<dominio-do-painel>/api/mcp` e envie o token no cabeçalho `Authorization: Bearer <token>`. Clientes com elicitação por formulário negociam uma sessão interativa na réplica do painel. Após reinicialização ou 30 minutos de inatividade, o cliente pode reconectar. Os demais clientes usam requisições sem sessão. A descoberta de ferramentas usa as permissões da credencial.

| Ferramenta | Entrada | Ação |
| --- | --- | --- |
| `ler_grupo` | `destino?`, `limite?`, `cursor?` | Consulta mensagens de grupos permitidos. |
| `ler_conversa` | Os mesmos campos | Consulta mensagens privadas permitidas. |
| `responder_grupo` | `destino`, `texto`, `idempotency_key` | Prepara rascunho para grupo. |
| `responder_conversa` | `destino`, `texto`, `idempotency_key` | Prepara rascunho privado. |
| `entrar_grupo` | `convite` | Usa o código de um convite autorizado na criação da credencial. O participante é o número conectado. |

Por padrão, o usuário aprova cada mensagem no assistente ou no painel. Com **Envio direto** habilitado na credencial, `send_text_message`, `responder_grupo` e `responder_conversa` enviam no primeiro pedido. Cada envio exige uma chave de idempotência. Veja [o fluxo MCP](docs/mcp.md).

As leituras retornam mensagens mais recentes primeiro. Omita `destino` para descobrir conversas permitidas pelo histórico. `limite` aceita de 1 a 100. Passe `proximoCursor` como `cursor` para ler a página seguinte. O cliente do agente decide quando consultar e responder. Para automação contínua, configure a plataforma para consultar periodicamente, deduplicar por `id` e processar apenas mensagens com `outgoing: false`.

## Integrar outra plataforma por REST

Faça `POST /api/v1/<ferramenta>` com o mesmo token Bearer e campos das ferramentas MCP. O servidor deriva o número a partir da credencial.

```bash
curl -X POST "$PAINEL_URL/api/v1/ler_grupo" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"limite":10}'

curl -X POST "$PAINEL_URL/api/v1/responder_conversa" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"destino":"+5511999999999","texto":"Recebemos sua mensagem.","idempotency_key":"resposta-0001"}'
```

Uma leitura retorna `mensagens` e `proximoCursor`. Um envio confirmado por `send_text_message` retorna o `message_id` atribuído pela Evolution. Em caso de timeout no envio, consulte o histórico antes de repetir para evitar duplicatas. Credenciais inválidas recebem HTTP 401, operações sem permissão recebem 403 e dados inválidos recebem 400.

## Desenvolvimento local

Use Node.js 22.16+ e PostgreSQL. Copie [.env.example](.env.example) para `.env`, ajuste as URLs e preencha os segredos. Se o painel rodar diretamente na máquina e a Evolution em Docker Desktop, use `host.docker.internal` em `WEBHOOK_BASE_URL`. Se os dois rodarem na mesma rede de containers, use o nome do serviço do painel. Garanta que a Evolution consiga alcançar essa URL.

```bash
npm ci
npm run migrate
npm run dev
```

Abra o painel em `http://localhost:3000`. Para verificar a implementação, execute `npm test`, `npm run typecheck` e `npm run build`. As migrações versionadas estão em [prisma/migrations](prisma/migrations).
