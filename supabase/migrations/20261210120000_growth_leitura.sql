-- =====================================================================
-- Migração 31 — AtualidadeAI Growth: leitura agregada, só para métricas (Etapa 6, 10/12/2026)
-- O que faz (só ACRESCENTA; nenhuma tabela, função, política ou dado existente é alterado):
--   - schema growth com visões AGREGADAS (contagens e somas por dia). Sem nome, e-mail, telefone, CPF,
--     cidade, IDs de usuário ou de pagamento.
--   - papel growth_leitor: só SELECT nessas visões. Nenhum acesso às tabelas, nenhuma escrita,
--     sessão somente leitura, consultas limitadas a 15 s, no máximo 2 conexões.
--   - O papel nasce SEM LOGIN e sem senha. A senha é definida pelo responsável num comando separado
--     (ver docs/growth-leitura.md) e guardada só no computador dele, fora das pastas dos agentes.
-- Idempotente. Rollback: supabase/rollback/20261210120000_growth_leitura.down.sql
-- =====================================================================

create schema if not exists growth;
comment on schema growth is 'AtualidadeAI Growth: visões agregadas, só leitura, sem dados pessoais.';

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'growth_leitor') then
    create role growth_leitor nologin noinherit nocreatedb nocreaterole noreplication connection limit 2;
  end if;
end $$;

alter role growth_leitor set default_transaction_read_only = on;
alter role growth_leitor set statement_timeout = '15s';
alter role growth_leitor set idle_in_transaction_session_timeout = '30s';
alter role growth_leitor set search_path = growth;

-- Dia sempre no fuso de Brasília.
-- 1) Assinaturas por dia (criadas, iniciadas, canceladas) e valor mensal contratado das novas
create or replace view growth.assinaturas_diarias as
with eventos as (
  select (created_at at time zone 'America/Sao_Paulo')::date as dia, 'criadas' as tipo,
         coalesce(agreed_amount, 0) as valor
    from public.subscriptions
  union all
  select (started_at at time zone 'America/Sao_Paulo')::date, 'iniciadas', coalesce(agreed_amount, 0)
    from public.subscriptions where started_at is not null
  union all
  select (cancelled_at at time zone 'America/Sao_Paulo')::date, 'canceladas', coalesce(agreed_amount, 0)
    from public.subscriptions where cancelled_at is not null
)
select dia,
       count(*) filter (where tipo = 'criadas')    as criadas,
       count(*) filter (where tipo = 'iniciadas')  as iniciadas,
       count(*) filter (where tipo = 'canceladas') as canceladas,
       coalesce(sum(valor) filter (where tipo = 'iniciadas'), 0)::numeric(12, 2) as valor_mensal_iniciadas
  from eventos
 group by dia;

-- 2) Fotografia atual das assinaturas por status e valor mensal
create or replace view growth.assinaturas_status as
select status,
       count(*) as quantidade,
       coalesce(sum(agreed_amount), 0)::numeric(12, 2) as valor_mensal_contratado
  from public.subscriptions
 group by status;

-- 3) Pagamentos por dia e status
create or replace view growth.pagamentos_diarios as
select (coalesce(paid_at, created_at) at time zone 'America/Sao_Paulo')::date as dia,
       status,
       count(*) as quantidade,
       sum(amount)::numeric(12, 2) as valor
  from public.payments
 group by 1, 2;

-- 4) Leads por dia, origem e UF (sem nome, e-mail ou cidade)
create or replace view growth.leads_diarios as
select (created_at at time zone 'America/Sao_Paulo')::date as dia,
       source as origem,
       coalesce(state, '--') as uf,
       count(*) as quantidade
  from public.leads
 group by 1, 2, 3;

-- 5) Cadastros (contas) por dia e UF
create or replace view growth.cadastros_diarios as
select (created_at at time zone 'America/Sao_Paulo')::date as dia,
       coalesce(state, '--') as uf,
       count(*) as quantidade
  from public.profiles
 group by 1, 2;

-- 6) Funil por dia
create or replace view growth.funil_diario as
with dias as (
  select dia from growth.cadastros_diarios
  union select dia from growth.leads_diarios
  union select dia from growth.assinaturas_diarias
  union select dia from growth.pagamentos_diarios
)
select d.dia,
       coalesce((select sum(quantidade) from growth.cadastros_diarios c where c.dia = d.dia), 0) as cadastros,
       coalesce((select sum(quantidade) from growth.leads_diarios l where l.dia = d.dia), 0)     as leads,
       coalesce((select criadas  from growth.assinaturas_diarias a where a.dia = d.dia), 0)     as assinaturas_criadas,
       coalesce((select iniciadas from growth.assinaturas_diarias a where a.dia = d.dia), 0)    as assinaturas_iniciadas,
       coalesce((select sum(quantidade) from growth.pagamentos_diarios p
                  where p.dia = d.dia and p.status in ('approved', 'authorized')), 0)          as pagamentos_aprovados
  from dias d;

-- 7) Produção editorial por dia
create or replace view growth.producao_editorial as
select e.reference_date as dia,
       e.edition_type   as tipo,
       e.status,
       count(distinct e.id) as edicoes,
       count(i.analysis_id) as itens
  from public.editions e
  left join public.edition_items i on i.edition_id = e.id
 group by 1, 2, 3;

-- As visões pertencem ao dono da migração (leem as tabelas sem passar pela RLS, só para agregar).
-- Quem lê é só o growth_leitor, e só as visões:
revoke all on schema growth from public;
revoke all on all tables in schema growth from public, anon, authenticated;
grant usage on schema growth to growth_leitor;
grant select on all tables in schema growth to growth_leitor;
