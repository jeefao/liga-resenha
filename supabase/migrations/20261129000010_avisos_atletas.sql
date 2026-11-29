-- =====================================================================
-- Liga Resenha V6 — avisos no celular dos atletas
-- * Qualquer pessoa com conta (aguardando ou aprovada) liga os avisos no
--   próprio celular.
-- * Quando o dono aprova o acesso, o atleta recebe "Seu acesso foi aprovado".
-- * Quem cuida das finanças (financeiro_lancar) manda um aviso para os
--   inscritos que ainda não pagaram uma rodada: mensagem pronta ou digitada.
-- =====================================================================

alter table public.push_avisos drop constraint push_avisos_tipo_check;
alter table public.push_avisos add constraint push_avisos_tipo_check
  check (tipo in ('acesso', 'senha', 'teste', 'aprovado', 'cobranca'));
-- destinos: quem recebe (vazio = os celulares do dono); titulo/texto: mensagem pronta
alter table public.push_avisos
  add column destinos uuid[],
  add column titulo text check (char_length(titulo) <= 80),
  add column texto text check (char_length(texto) <= 300),
  add column liga_id uuid;

drop function public._push_avisar(text, text, uuid);
create function public._push_avisar(p_tipo text, p_nome text, p_user_id uuid,
                                    p_destinos uuid[] default null, p_titulo text default null,
                                    p_texto text default null, p_liga_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- contra repetição: o mesmo pedido da mesma pessoa avisa no máximo a cada 10 minutos
  if p_tipo in ('acesso', 'senha', 'aprovado') and exists (select 1 from public.push_avisos
      where tipo = p_tipo and user_id = p_user_id and criado_em > now() - interval '10 minutes') then
    return;
  end if;
  insert into public.push_avisos (tipo, nome, user_id, destinos, titulo, texto, liga_id)
  values (p_tipo, left(p_nome, 80), p_user_id, p_destinos, p_titulo, p_texto, p_liga_id);
  if not exists (select 1 from public.push_inscricoes) or to_regnamespace('net') is null then
    return;
  end if;
  begin
    execute $q$select net.http_post(
      url := 'https://frioxrtyffuotmmdmtxu.supabase.co/functions/v1/push-aviso',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb)$q$;
  exception when others then
    null;
  end;
end;
$$;
revoke all on function public._push_avisar(text, text, uuid, uuid[], text, text, uuid) from public, anon, authenticated;

-- pedido de acesso avisa o dono; aprovação avisa o próprio atleta
create or replace function public._push_gatilho_acesso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if new.status = 'pendente' and (tg_op = 'INSERT' or old.status is distinct from 'pendente') then
      perform public._push_avisar('acesso', new.nome_informado, new.user_id);
    elsif tg_op = 'UPDATE' and new.status = 'aprovado' and old.status is distinct from 'aprovado' then
      perform public._push_avisar('aprovado', new.nome_informado, new.user_id, array[new.user_id]);
    end if;
  exception when others then
    null;
  end;
  return new;
end;
$$;

-- quem pode ligar avisos: administradores e quem tem conta aguardando ou aprovada
create function public._push_pode_registrar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (public.is_admin() or exists (
    select 1 from public.acessos where user_id = auth.uid() and status in ('pendente', 'aprovado')));
$$;
revoke all on function public._push_pode_registrar() from public, anon, authenticated;

create or replace function public.push_registrar(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._push_pode_registrar() then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  if coalesce(p_endpoint, '') !~ '^https://' or char_length(p_endpoint) > 1000
     or char_length(coalesce(p_p256dh, '')) not between 20 and 200
     or char_length(coalesce(p_auth, '')) not between 10 and 100 then
    raise exception 'inscricao_invalida';
  end if;
  if (select count(*) from public.push_inscricoes where user_id = auth.uid() and endpoint <> p_endpoint) >= 10 then
    raise exception 'muitos_aparelhos';
  end if;
  insert into public.push_inscricoes (endpoint, user_id, p256dh, auth, aparelho)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_aparelho, 200))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        aparelho = excluded.aparelho, criado_em = now();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.push_remover(p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  delete from public.push_inscricoes where endpoint = p_endpoint and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.push_testar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._push_pode_registrar() then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  if not exists (select 1 from public.push_inscricoes where user_id = auth.uid()) then
    raise exception 'sem_aparelho';
  end if;
  -- no máximo 5 testes a cada 10 minutos por pessoa
  if (select count(*) from public.push_avisos where tipo = 'teste' and user_id = auth.uid()
       and criado_em > now() - interval '10 minutes') >= 5 then
    raise exception 'muitos_testes';
  end if;
  perform public._push_avisar('teste', null, auth.uid(), array[auth.uid()]);
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- Cobrança: aviso para os inscritos que ainda não pagaram a rodada
-- ---------------------------------------------------------------------
-- inscritos pendentes da rodada e, para cada um, a conta no app (se houver)
-- e se essa conta tem algum celular com avisos ligados
create function public._push_pendentes_rodada(p_liga_id uuid)
returns table (nome text, user_id uuid, com_aviso boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select i.nome, a.user_id,
         a.user_id is not null and exists (select 1 from public.push_inscricoes p where p.user_id = a.user_id)
    from public.ligas l
    cross join lateral public._fin_inscritos(l.dados) i
    left join public.fin_inscricoes fi on fi.liga_id = l.id and fi.chave = i.chave
    left join lateral (select x.user_id from public.acessos x
                        where i.atleta_id is not null and x.atleta_id = i.atleta_id and x.status = 'aprovado'
                        order by x.criado_em limit 1) a on true
   where l.id = p_liga_id and fi.liga_id is null
   order by i.posicao;
$$;
revoke all on function public._push_pendentes_rodada(uuid) from public, anon, authenticated;

-- só mostra quem vai receber (não envia nada)
create function public.push_cobranca_previa(p_liga_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_permissao('financeiro_lancar');
  if not exists (select 1 from public.fin_rodadas where liga_id = p_liga_id) then
    raise exception 'rodada_sem_cobranca';
  end if;
  return jsonb_build_object(
    'valor_centavos', public._fin_valor_rodada(p_liga_id),
    'ultimo_envio', (select max(criado_em) from public.push_avisos where tipo = 'cobranca' and liga_id = p_liga_id),
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'tem_conta', user_id is not null, 'com_aviso', com_aviso))
                             from public._push_pendentes_rodada(p_liga_id)), '[]'::jsonb));
end;
$$;

-- envia o aviso; sem texto, usa a mensagem pronta
create function public.push_cobrar_pendentes(p_liga_id uuid, p_texto text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
  v_texto text := nullif(btrim(regexp_replace(coalesce(p_texto, ''), '[ \t]+', ' ', 'g')), '');
  v_destinos uuid[];
begin
  perform public._exigir_permissao('financeiro_lancar');
  select r.liga_nome into v_nome from public.fin_rodadas r where r.liga_id = p_liga_id;
  if not found then
    raise exception 'rodada_sem_cobranca';
  end if;
  if char_length(v_texto) > 300 then
    raise exception 'texto_longo';
  end if;
  if exists (select 1 from public.push_avisos where tipo = 'cobranca' and liga_id = p_liga_id
              and criado_em > now() - interval '10 minutes') then
    raise exception 'cobranca_recente';
  end if;
  select array_agg(distinct user_id) into v_destinos
    from public._push_pendentes_rodada(p_liga_id) where com_aviso;
  if v_destinos is null then
    return jsonb_build_object('enviados', 0);
  end if;
  perform public._push_avisar('cobranca', v_nome, auth.uid(), v_destinos, 'Inscrição pendente',
    coalesce(v_texto, 'Sua inscrição na ' || v_nome || ' (R$ ' || replace(to_char(public._fin_valor_rodada(p_liga_id) / 100.0, 'FM999999990.00'), '.', ',') ||
                      ') ainda está pendente. Se já pagou, desconsidere este aviso.'), p_liga_id);
  return jsonb_build_object('enviados', cardinality(v_destinos));
end;
$$;

revoke all on function public.push_cobranca_previa(uuid) from public, anon;
revoke all on function public.push_cobrar_pendentes(uuid, text) from public, anon;
grant execute on function public.push_cobranca_previa(uuid) to authenticated;
grant execute on function public.push_cobrar_pendentes(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- A função de envio recebe também quem deve receber cada aviso
-- ---------------------------------------------------------------------
create or replace function public.push_pendentes()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avisos jsonb;
  v_publica text;
  v_privada text;
begin
  delete from public.push_avisos where criado_em < now() - interval '30 days';
  with marcados as (
    update public.push_avisos set enviado_em = now()
     where enviado_em is null and criado_em > now() - interval '1 day'
    returning id, tipo, nome, user_id, destinos, titulo, texto
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'nome', nome, 'user_id', user_id,
                                               'destinos', destinos, 'titulo', titulo, 'texto', texto) order by id), '[]')
    into v_avisos from marcados;
  if v_avisos = '[]'::jsonb then
    return jsonb_build_object('avisos', v_avisos);
  end if;
  execute $q$select (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_publica' limit 1),
                    (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_privada' limit 1)$q$
    into v_publica, v_privada;
  return jsonb_build_object(
    'avisos', v_avisos,
    'publica', v_publica,
    'privada', v_privada,
    'inscricoes', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', i.endpoint, 'user_id', i.user_id, 'p256dh', i.p256dh, 'auth', i.auth,
                                          'dono', exists (select 1 from public.admins d where d.user_id = i.user_id and d.dono)))
        from public.push_inscricoes i
       where exists (select 1 from public.admins d where d.user_id = i.user_id and d.dono)
          or exists (select 1 from jsonb_array_elements(v_avisos) a
                      where a -> 'destinos' ? i.user_id::text)), '[]'));
end;
$$;
