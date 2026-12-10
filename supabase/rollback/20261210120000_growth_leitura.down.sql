-- Rollback da migração 31 (AtualidadeAI Growth: leitura agregada).
-- Remove só o que a migração criou. Nenhum dado do negócio é tocado.
drop schema if exists growth cascade;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'growth_leitor') then
    execute 'drop owned by growth_leitor';
    execute 'drop role growth_leitor';
  end if;
end $$;
