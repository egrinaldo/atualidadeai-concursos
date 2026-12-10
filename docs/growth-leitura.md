# AtualidadeAI Growth — leitura agregada do banco (migração 31)

**Para que serve:** o coletor local do AtualidadeAI Growth lê números do negócio (cadastros, leads, assinaturas, pagamentos, edições) **já somados por dia**, sem nenhum dado pessoal, para os relatórios dos agentes.

**O que a migração cria** (`supabase/migrations/20261210120000_growth_leitura.sql`):
- schema `growth` com 7 visões agregadas: `assinaturas_diarias`, `assinaturas_status`, `pagamentos_diarios`, `leads_diarios`, `cadastros_diarios`, `funil_diario`, `producao_editorial`;
- papel `growth_leitor`: só `SELECT` nessas visões. Sem acesso às tabelas, sessão somente leitura, consultas de até 15 s, no máximo 2 conexões. Nasce **sem login**.

Nada existente é alterado. Testado em PostgreSQL 16: roda duas vezes sem erro, o `growth_leitor` não lê `public.profiles`, não cria tabelas nem apaga dados, `anon` não vê as visões, e o rollback remove tudo sem tocar nos dados.

## Como aplicar (responsável)
1. Supabase → SQL Editor → cole e rode o conteúdo da migração.
2. Num comando **separado**, defina a senha do leitor. Use uma senha longa e nova; não a reutilize em nenhum outro lugar:
   ```sql
   alter role growth_leitor with login password 'COLE-AQUI-UMA-SENHA-LONGA';
   ```
3. No computador, abra `C:\Users\egrin\.atualidadeai-growth\credenciais.env`. O coletor cria esse arquivo-modelo na primeira execução. Preencha:
   - `SUPABASE_DB_HOST`: em Supabase → **Connect** → *Session pooler* (algo como `aws-0-<região>.pooler.supabase.com`)
   - `SUPABASE_DB_PORT=5432`
   - `SUPABASE_DB_USER=growth_leitor.pjtlsiulnipynkierkez`
   - `SUPABASE_DB_PASSWORD`: a senha do passo 2
   - `SUPABASE_DB_NAME=postgres`

Essa pasta fica **fora** das pastas dos agentes. Eles nunca veem a senha.

## Como desfazer
Rode `supabase/rollback/20261210120000_growth_leitura.down.sql` no SQL Editor. Ele remove o schema `growth` e o papel `growth_leitor`, e nenhum dado do negócio é tocado.
