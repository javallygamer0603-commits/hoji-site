# Hoji - Full Stack

Projeto da Hoji com frontend + backend Node.js, banco SQLite, autenticacao, pedidos, leads, progresso do mini curso e painel administrativo.

## Requisitos

- Node.js 18+
- npm

## Instalar

```bash
npm install
```

## Rodar

```bash
npm start
```

Servidor: `http://localhost:3000`

## Acessos

- Site principal: `http://localhost:3000`
- Painel admin: `http://localhost:3000/admin.html`

Admin padrao criado automaticamente no primeiro start:

- Email: `admin@hoji.com`
- Senha: `admin1234`

## Variaveis de ambiente opcionais

- `PORT` (padrao `3000`)
- `JWT_SECRET` (recomendado definir)
- `ADMIN_EMAIL` (padrao `admin@hoji.com`)
- `ADMIN_PASSWORD` (padrao `admin1234`)
- `STRIPE_SECRET_KEY` (habilita checkout real por cartao)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (habilita envio de e-mail de recuperacao)

Exemplo no PowerShell:

```powershell
$env:JWT_SECRET='troque-por-uma-chave-forte'
$env:ADMIN_PASSWORD='senha-forte-admin'
npm start
```

## Recursos implementados

- Cadastro/login real com cookie de sessao
- Recuperacao de senha com token e pagina de redefinicao
- Mini curso com progresso salvo no banco
- Curso com bloqueio por sequencia (aula seguinte so apos concluir a anterior)
- Player de video embutido no portal do aluno
- Certificado simples para download apos 100% de conclusao
- Carrinho e checkout com pedido persistido no banco
- Cupom de desconto (validacao e aplicacao no checkout)
- Historico de pedidos do usuario logado
- Checkout real com Stripe para cartao (quando `STRIPE_SECRET_KEY` estiver configurada)
- Formulario de contato com lead salvo no banco
- Anti-spam no contato (honeypot)
- Rate limit em login, recuperacao de senha e contato
- Painel admin com:
  - Lista de pedidos e atualizacao de status
  - Filtro, paginacao e exportacao CSV de pedidos
  - Lista de leads
  - Filtro, paginacao e exportacao CSV de leads
  - Lista de usuarios
  - Filtro, paginacao e exportacao CSV de usuarios
  - Upload e cadastro de aulas em video
  - Lista de solicitacoes de reset de senha

## Banco

Arquivo SQLite criado em:

- `data/hoji.db`
