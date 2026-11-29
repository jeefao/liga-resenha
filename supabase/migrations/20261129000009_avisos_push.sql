-- =====================================================================
-- Liga Resenha V6 — avisos no celular do dono (notificação push)
-- Quando alguém pede acesso ao app ou pede uma senha nova, o banco anota
-- o aviso (push_avisos) e chama a função "push-aviso" do Supabase, que
-- entrega a notificação nos celulares onde o dono ligou os avisos.
-- * A chamada não leva segredo: a função só envia avisos ainda não
--   enviados, então chamá-la à toa não faz nada.
-- * A chave privada (VAPID) fica no Vault do Supabase, nunca no app.
-- * Se o envio falhar, o pedido da pessoa continua valendo normalmente.
-- =====================================================================

-- pg_net: chamada HTTP assíncrona (sai só depois que o pedido é gravado)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

create table public.push_inscricoes (
  endpoint  text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id   uuid not null references auth.users(id) on delete cascade,
  p256dh    text not null check (char_length(p256dh) between 20 and 200),
  auth      text not null check (char_length(auth) between 10 and 100),
  aparelho  text check (char_length(aparelho) <= 200),
  criado_em timestamptz not null default now()
);
alter table public.push_inscricoes enable row level security;
revoke all on public.push_inscricoes from public, anon, authenticated;

create table public.push_avisos (
  id         bigint generated always as identity primary key,
  tipo       text not null check (tipo in ('acesso', 'senha', 'teste')),
  nome       text,
  user_id    uuid,
  criado_em  timestamptz not null default now(),
  enviado_em timestamptz
);
alter table public.push_avisos enable row level security;
revoke all on public.push_avisos from public, anon, authenticated;

-- anota o aviso e acorda a função de envio (nunca derruba o pedido)
create function public._push_avisar(p_tipo text, p_nome text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- contra repetição: o mesmo pedido da mesma pessoa avisa no máximo a cada 10 minutos
  if p_tipo <> 'teste' and exists (select 1 from public.push_avisos
      where tipo = p_tipo and user_id = p_user_id and criado_em > now() - interval '10 minutes') then
    return;
  end if;
  insert into public.push_avisos (tipo, nome, user_id) values (p_tipo, left(p_nome, 80), p_user_id);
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
revoke all on function public._push_avisar(text, text, uuid) from public, anon, authenticated;

create function public._push_gatilho_acesso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'pendente' and (tg_op = 'INSERT' or old.status is distinct from 'pendente') then
    begin
      perform public._push_avisar('acesso', new.nome_informado, new.user_id);
    exception when others then
      null;
    end;
  end if;
  return new;
end;
$$;
revoke all on function public._push_gatilho_acesso() from public, anon, authenticated;

create trigger push_aviso_acesso
  after insert or update of status on public.acessos
  for each row execute function public._push_gatilho_acesso();

create function public._push_gatilho_senha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
begin
  begin
    select coalesce(t.nome, a.nome_informado) into v_nome
      from public.acessos a left join public.atletas t on t.id = a.atleta_id
     where a.user_id = new.user_id;
    perform public._push_avisar('senha', v_nome, new.user_id);
  exception when others then
    null;
  end;
  return new;
end;
$$;
revoke all on function public._push_gatilho_senha() from public, anon, authenticated;

create trigger push_aviso_senha
  after insert or update on public.pedidos_senha
  for each row execute function public._push_gatilho_senha();

-- ---------------------------------------------------------------------
-- O dono liga / desliga os avisos no celular dele e manda um teste
-- ---------------------------------------------------------------------
create function public.push_registrar(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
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

create function public.push_remover(p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
  delete from public.push_inscricoes where endpoint = p_endpoint and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end;
$$;

create function public.push_testar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
  if not exists (select 1 from public.push_inscricoes where user_id = auth.uid()) then
    raise exception 'sem_aparelho';
  end if;
  perform public._push_avisar('teste', null, auth.uid());
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.push_registrar(text, text, text, text) from public, anon;
revoke all on function public.push_remover(text) from public, anon;
revoke all on function public.push_testar() from public, anon;
grant execute on function public.push_registrar(text, text, text, text) to authenticated;
grant execute on function public.push_remover(text) to authenticated;
grant execute on function public.push_testar() to authenticated;

-- ---------------------------------------------------------------------
-- Só a função de envio (chave service_role, no servidor) usa estas
-- ---------------------------------------------------------------------
-- entrega os avisos ainda não enviados (e já os marca como enviados),
-- os celulares de quem é dono e as chaves VAPID guardadas no Vault
create function public.push_pendentes()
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
    returning id, tipo, nome, user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'nome', nome, 'user_id', user_id) order by id), '[]')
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
      select jsonb_agg(jsonb_build_object('endpoint', i.endpoint, 'user_id', i.user_id, 'p256dh', i.p256dh, 'auth', i.auth))
        from public.push_inscricoes i join public.admins d on d.user_id = i.user_id and d.dono), '[]'));
end;
$$;

-- o serviço de avisos respondeu que o celular não existe mais (404/410)
create function public.push_descartar(p_endpoints text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_inscricoes where endpoint = any(p_endpoints);
$$;

revoke all on function public.push_pendentes() from public, anon, authenticated;
revoke all on function public.push_descartar(text[]) from public, anon, authenticated;
grant execute on function public.push_pendentes() to service_role;
grant execute on function public.push_descartar(text[]) to service_role;

-- ---------------------------------------------------------------------
-- O dono corrige o nome de uma conta (o nome que a pessoa informou)
-- ---------------------------------------------------------------------
create function public.renomear_acesso(p_user_id uuid, p_nome text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
begin
  perform public._exigir_dono();
  if char_length(v_nome) not between 1 and 80 then
    raise exception 'nome_invalido';
  end if;
  update public.acessos set nome_informado = v_nome, atualizado_em = now(), atualizado_por = auth.uid()
   where user_id = p_user_id;
  if not found then
    raise exception 'acesso_nao_encontrado';
  end if;
  return jsonb_build_object('ok', true, 'nome', v_nome);
end;
$$;
revoke all on function public.renomear_acesso(uuid, text) from public, anon;
grant execute on function public.renomear_acesso(uuid, text) to authenticated;
