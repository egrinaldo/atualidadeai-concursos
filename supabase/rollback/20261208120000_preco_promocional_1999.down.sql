-- Desfaz a migração 30: novas assinaturas voltam a R$ 29,90 (quem assinou na promoção mantém R$ 19,99).
update public.plans
   set intro_price = null,
       intro_until = null,
       intro_label = null,
       updated_at = now()
 where code = 'mensal';
