-- =====================================================================
-- Liga Resenha V6 — Notificações:
-- 1) lembretes prontos que o dono salva para usar de novo;
-- 2) push_destinatarios diz quem está inscrito em liga aberta
--    (relâmpago ou etapa de temporada em preparação ou em andamento).
-- =====================================================================

create table public.notif_lembretes (
  id uuid primary key default gen_random_uuid(),
  titulo text,
  texto text not null check (char_length(texto) between 1 and 300),
  criado_em timestamptz not null default now(),
  check (titulo is null or char_length(titulo) <= 60)
);
alter table public.notif_lembretes enable row level security;
revoke all on table public.notif_lembretes from public, anon, authenticated;

create function public.lembretes_listar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'titulo', titulo, 'texto', texto) order by criado_em desc)
                     from public.notif_lembretes), '[]'::jsonb);
end;
$$;

create function public.lembrete_salvar(p_titulo text, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_titulo text := nullif(btrim(regexp_replace(coalesce(p_titulo, ''), '\s+', ' ', 'g')), '');
  v_texto text := nullif(btrim(regexp_replace(coalesce(p_texto, ''), '[ \t]+', ' ', 'g')), '');
  v_id uuid;
begin
  perform public._exigir_dono();
  if v_texto is null then raise exception 'texto_vazio'; end if;
  if char_length(v_texto) > 300 then raise exception 'texto_longo'; end if;
  if char_length(v_titulo) > 60 then raise exception 'titulo_longo'; end if;
  if (select count(*) from public.notif_lembretes) >= 50 then raise exception 'muitos_lembretes'; end if;
  insert into public.notif_lembretes (titulo, texto) values (v_titulo, v_texto) returning id into v_id;
  return jsonb_build_object('id', v_id, 'titulo', v_titulo, 'texto', v_texto);
end;
$$;

create function public.lembrete_excluir(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
  delete from public.notif_lembretes where id = p_id;
  return jsonb_build_object('ok', found);
end;
$$;

-- mesmas contas de antes + 'inscrito': o atleta da conta está na lista de uma liga aberta
create or replace function public.push_destinatarios()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'nome', x.nome, 'com_aviso', x.com_aviso, 'inscrito', x.inscrito) order by x.com_aviso desc, lower(x.nome))
      from (select a.user_id, coalesce(t.nome, a.nome_informado) as nome,
                   exists (select 1 from public.push_inscricoes p where p.user_id = a.user_id) as com_aviso,
                   (a.atleta_id is not null and exists (
                      select 1 from public.ligas l
                       where l.excluida_em is null and l.status in ('preparacao', 'andamento')
                         and jsonb_typeof(l.dados->'ids') = 'array' and (l.dados->'ids') ? a.atleta_id::text)) as inscrito
              from public.acessos a left join public.atletas t on t.id = a.atleta_id
             where a.status = 'aprovado' and a.user_id <> auth.uid()) x), '[]'::jsonb);
end;
$$;

revoke all on function public.lembretes_listar() from public, anon;
revoke all on function public.lembrete_salvar(text, text) from public, anon;
revoke all on function public.lembrete_excluir(uuid) from public, anon;
grant execute on function public.lembretes_listar() to authenticated;
grant execute on function public.lembrete_salvar(text, text) to authenticated;
grant execute on function public.lembrete_excluir(uuid) to authenticated;
