-- =====================================================================
-- Migração 30 — preço promocional R$ 19,99/mês (decisão do responsável, 08/12/2026)
-- - Novas assinaturas pagam R$ 19,99 em TODAS as cobranças (preço garantido nas renovações: o valor vai para
--   subscriptions.agreed_amount e para o Mercado Pago na criação; ver supabase/functions/mp-create-subscription).
-- - Sem data de fim: intro_until fica num futuro distante (a regra do backend exige uma data).
-- - O preço normal do plano continua R$ 29,90. Quem já assina mantém o valor que contratou (ex.: R$ 9,90 da Black Friday).
-- Só altera dados; idempotente. Rollback: supabase/rollback/20261208120000_preco_promocional_1999.down.sql
-- =====================================================================
update public.plans
   set intro_price = 19.99,
       intro_until = '2100-01-01 03:00:00+00',  -- sem data de fim (para encerrar, defina a data do fim aqui)
       intro_label = 'Preço promocional',
       updated_at = now()
 where code = 'mensal';
