-- Rollback da migração 32 (edital verticalizado). Remove só o que ela criou.
-- Os PDFs do bucket "editais" precisam ser apagados antes (Storage → editais → excluir tudo), senão o bucket não sai.
do $$ declare j record; begin
  for j in select jobid from cron.job where jobname = 'worker-edital-reserva' loop perform cron.unschedule(j.jobid); end loop;
end $$;
drop function if exists public.dispatch_pending_editais();
delete from public.processing_jobs where job_type = 'edital';
alter table public.processing_jobs drop constraint if exists processing_jobs_job_type_check;
alter table public.processing_jobs add constraint processing_jobs_job_type_check
  check (job_type in ('healthcheck', 'collect', 'triage', 'cluster', 'verify', 'analyze', 'audit', 'review', 'synthesize',
                      'compose', 'render', 'personalize', 'deliver', 'cleanup'));
-- dispatch_workflow volta a aceitar só os dois workflows originais
create or replace function public.dispatch_workflow(p_workflow text, p_inputs jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_token text; v_repo text; v_ref text; v_id bigint;
begin
  if p_workflow not in ('worker-collect.yml', 'worker-edition.yml') then raise exception 'workflow não permitido: %', p_workflow; end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1;
  if coalesce(v_token, '') = '' then raise notice 'agendador: github_dispatch_token ausente no Vault — % não disparado', p_workflow; return null; end if;
  select value #>> '{}' into v_repo from public.app_settings where key = 'ops.github_repo';
  select value #>> '{}' into v_ref from public.app_settings where key = 'ops.github_ref';
  select net.http_post(
    url := format('https://api.github.com/repos/%s/actions/workflows/%s/dispatches', v_repo, p_workflow),
    body := jsonb_build_object('ref', coalesce(v_ref, 'main'), 'inputs', coalesce(p_inputs, '{}'::jsonb)),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'atualidadeai-agendador', 'Content-Type', 'application/json'),
    timeout_milliseconds := 15000) into v_id;
  insert into public.dispatch_log (request_id, workflow, inputs) values (v_id, p_workflow, coalesce(p_inputs, '{}'::jsonb)) on conflict (request_id) do nothing;
  return v_id;
end $$;
revoke all on function public.dispatch_workflow(text, jsonb) from public, anon, authenticated;
grant execute on function public.dispatch_workflow(text, jsonb) to service_role;
drop table if exists public.study_plans;
delete from storage.buckets where id = 'editais';
