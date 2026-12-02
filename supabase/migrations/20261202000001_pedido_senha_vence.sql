-- =====================================================================
-- Liga Resenha V6 — pedido de senha nova vence em 24 horas
-- * Pedido com mais de 24 horas não pode mais ser aprovado (o dono vê
--   "pedido vencido" e a pessoa pede de novo).
-- * Pedidos vencidos são apagados e não contam no limite de 30.
-- Recria duas funções; não muda tabelas nem dados válidos.
-- =====================================================================

create or replace function public.pedir_nova_senha(p_email text, p_senha text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  if char_length(coalesce(p_senha, '')) < 6 or char_length(p_senha) > 72 then
    raise exception 'senha_curta';
  end if;
  if coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_email) > 200 then
    raise exception 'email_invalido';
  end if;
  -- pedidos vencidos (mais de 24 horas) saem da fila
  delete from public.pedidos_senha where criado_em < now() - interval '24 hours';
  -- limite contra abuso: no máximo 30 pedidos esperando
  if (select count(*) from public.pedidos_senha) >= 30 then
    raise exception 'muitos_pedidos';
  end if;
  select u.id into v_uid
    from auth.users u join public.acessos a on a.user_id = u.id
   where lower(u.email) = lower(btrim(p_email))
     and not exists (select 1 from public.admins d where d.user_id = u.id and d.dono)
   limit 1;
  if v_uid is not null then
    insert into public.pedidos_senha (user_id, senha_hash)
    values (v_uid, extensions.crypt(p_senha, extensions.gen_salt('bf')))
    on conflict (user_id) do update set senha_hash = excluded.senha_hash, criado_em = now();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.responder_pedido_senha(p_user_id uuid, p_aprovar boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_em timestamptz;
begin
  perform public._exigir_dono();
  delete from public.pedidos_senha where user_id = p_user_id returning senha_hash, criado_em into v_hash, v_em;
  if v_hash is null then raise exception 'pedido_nao_encontrado'; end if;
  if p_aprovar then
    if v_em < now() - interval '24 hours' then raise exception 'pedido_vencido'; end if;
    if exists (select 1 from public.admins where user_id = p_user_id and dono) then raise exception 'conta_de_administrador'; end if;
    update auth.users set encrypted_password = v_hash, updated_at = now() where id = p_user_id;
    update public.acessos set atualizado_em = now(), atualizado_por = auth.uid() where user_id = p_user_id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.pedir_nova_senha(text, text), public.responder_pedido_senha(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.pedir_nova_senha(text, text) to anon, authenticated;
grant execute on function public.responder_pedido_senha(uuid, boolean) to authenticated;
