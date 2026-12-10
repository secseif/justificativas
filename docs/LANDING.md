# Site de apresentação (separado do sistema)

A página de vendas agora é um **projeto separado**: pasta/zip `justificativas-site`, com repositório próprio no GitHub e projeto próprio na Vercel. Veja o `README.md` de lá para publicar.

```
Site (justificativas-site)                 Sistema (este projeto)
seudominio.com.br                ──►       app.seudominio.com.br
 • apresentação, perguntas, PDF             • /            → página de entrada (colaborador / gestão)
 • formulário "piloto grátis"   ─POST─►    • /api/contato  → /plataforma › Contatos da página
 • botões "Entrar"              ─link─►    • /painel, /e/empresa, /plataforma, /ajuda
```

## O que mudou neste projeto (sistema)
- `/` virou uma **página de entrada** simples: "Sou colaborador" (apelido da empresa, ou direto se `NEXT_PUBLIC_EMPRESA_PADRAO` estiver definido) e "Sou da gestão". Não redireciona mais para uma empresa inexistente (era o erro 404 do `/e/minha-empresa`). Domínio próprio de empresa continua abrindo direto o app dela.
- O sistema **não aparece no Google** (`robots.txt` bloqueia tudo); quem aparece é o site.
- `/api/contato` aceita o formulário vindo do site (CORS) **somente** da origem em `SITE_URL` (ou da lista `SITE_ORIGENS`, separada por vírgula).
- A confirmação por e-mail do contato leva o link do PDF no site.
- Os contatos continuam em `/plataforma › Contatos da página` (script `23`).

## Variáveis (Vercel do SISTEMA)
- `SITE_URL` = endereço do site (ex.: `https://justificativas-site.vercel.app` ou `https://seudominio.com.br`).
- `NEXT_PUBLIC_EMPRESA_PADRAO` = opcional (ex.: `barralcool`).

## Marca
Arquivos em `public/marca/` (também no site): `simbolo.svg`, `simbolo-1024.png`, `logo.svg`/`logo.png`, `logo-branca.svg`/`logo-fundo-escuro.png`. Cores: verde `#0F5F55`, âmbar `#F2B544`, tinta `#121518`.
