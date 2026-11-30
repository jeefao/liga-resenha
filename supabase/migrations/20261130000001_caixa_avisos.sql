-- =====================================================================
-- Liga Resenha V6 — caixa de avisos no app (o sino no topo)
-- * Todo aviso enviado já fica anotado em push_avisos; o sino mostra os
--   da própria pessoa dos últimos 7 dias, mesmo que o push não chegue.
-- * avisos_leitura: até quando cada conta leu e limpou os avisos.
--   "Limpar avisos" esconde só para quem limpou.
-- * Mensagens do dono e aviso de inscrição pendente passam a ir para
--   todas as contas escolhidas (no app); no celular, só para quem tem
--   avisos ligados. A resposta informa os dois números.
-- Aditiva: cria uma tabela e quatro funções; recria duas.
-- =====================================================================

create table public.avisos_leitura (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  lido_ate  timestamptz not null default '-infinity',
  limpo_ate timestamptz not null default '-infinity'
);
alter table public.avisos_leitura enable row level security;
revoke all on public.avisos_leitura from public, anon, authenticated;

-- avisos da pessoa: os endereçados a ela e, para o dono, os pedidos (destinos vazio)
create function public._meus_avisos(p_uid uuid)
returns table (id bigint, tipo text, titulo text, texto text, criado_em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.tipo,
         coalesce(a.titulo, case a.tipo when 'acesso' then 'Pedido de acesso' when 'senha' then 'Pedido de senha nova'
                                        when 'aprovado' then 'Acesso aprovado' else 'Liga Resenha' end),
         coalesce(a.texto, case a.tipo when 'acesso' then coalesce(a.nome, 'Alguém') || ' pediu acesso ao app.'
                                       when 'senha' then coalesce(a.nome, 'Alguém') || ' pediu uma senha nova.'
                                       when 'aprovado' then 'Seu acesso à Liga Resenha foi aprovado!' else '' end),
         a.criado_em
    from public.push_avisos a
   where a.tipo <> 'teste'
     and a.criado_em > now() - interval '7 days'
     and a.criado_em > coalesce((select l.limpo_ate from public.avisos_leitura l where l.user_id = p_uid), '-infinity')
     and (p_uid = any(a.destinos) or (a.destinos is null and public.is_admin() and public.eh_dono()))
   order by a.criado_em desc, a.id desc
   limit 50;
$$;
revoke all on function public._meus_avisos(uuid) from public, anon, authenticated;

create function public.meus_avisos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lido timestamptz;
begin
  if v_uid is null then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  select lido_ate into v_lido from public.avisos_leitura where user_id = v_uid;
  v_lido := coalesce(v_lido, '-infinity');
  return jsonb_build_object(
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.tipo, 'titulo', m.titulo, 'texto', m.texto,
                                                           'criado_em', m.criado_em, 'novo', m.criado_em > v_lido)
                                        order by m.criado_em desc, m.id desc)
                         from public._meus_avisos(v_uid) m), '[]'::jsonb),
    'nao_lidos', (select count(*) from public._meus_avisos(v_uid) m where m.criado_em > v_lido));
end;
$$;

create function public.avisos_marcar_lidos()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  insert into public.avisos_leitura (user_id, lido_ate) values (auth.uid(), now())
  on conflict (user_id) do update set lido_ate = now();
  return jsonb_build_object('ok', true);
end;
$$;

create function public.avisos_limpar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  insert into public.avisos_leitura (user_id, lido_ate, limpo_ate) values (auth.uid(), now(), now())
  on conflict (user_id) do update set lido_ate = now(), limpo_ate = now();
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.meus_avisos() from public, anon, authenticated;
revoke all on function public.avisos_marcar_lidos() from public, anon, authenticated;
revoke all on function public.avisos_limpar() from public, anon, authenticated;
grant execute on function public.meus_avisos() to authenticated;
grant execute on function public.avisos_marcar_lidos() to authenticated;
grant execute on function public.avisos_limpar() to authenticated;

-- mensagem do dono: vai para todas as contas escolhidas (no app); no celular, quem tem avisos
create or replace function public.push_enviar_manual(p_titulo text, p_texto text, p_destinos uuid[] default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_titulo text := nullif(btrim(regexp_replace(coalesce(p_titulo, ''), '\s+', ' ', 'g')), '');
  v_texto text := nullif(btrim(regexp_replace(coalesce(p_texto, ''), '[ \t]+', ' ', 'g')), '');
  v_destinos uuid[];
begin
  perform public._exigir_dono();
  if v_texto is null then
    raise exception 'texto_vazio';
  end if;
  if char_length(v_texto) > 300 then
    raise exception 'texto_longo';
  end if;
  if char_length(v_titulo) > 60 then
    raise exception 'titulo_longo';
  end if;
  -- contra disparo repetido: no máximo 10 mensagens por hora
  if (select count(*) from public.push_avisos where tipo = 'manual' and criado_em > now() - interval '1 hour') >= 10 then
    raise exception 'muitas_mensagens';
  end if;
  select array_agg(distinct a.user_id) into v_destinos
    from public.acessos a
   where a.status = 'aprovado' and a.user_id <> auth.uid()
     and (cardinality(coalesce(p_destinos, '{}')) = 0 or a.user_id = any(p_destinos));
  if v_destinos is null then
    return jsonb_build_object('enviados', 0, 'no_celular', 0);
  end if;
  perform public._push_avisar('manual', null, auth.uid(), v_destinos, coalesce(v_titulo, 'Liga Resenha'), v_texto);
  return jsonb_build_object('enviados', cardinality(v_destinos),
    'no_celular', (select count(distinct p.user_id) from public.push_inscricoes p where p.user_id = any(v_destinos)));
end;
$$;

-- aviso de inscrição pendente: todos os pendentes com conta no app; no celular, quem tem avisos
create or replace function public.push_cobrar_pendentes(p_liga_id uuid, p_texto text default null)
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
  perform public._exigir_dono();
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
    from public._push_pendentes_rodada(p_liga_id) where user_id is not null;
  if v_destinos is null then
    return jsonb_build_object('enviados', 0, 'no_celular', 0);
  end if;
  perform public._push_avisar('cobranca', v_nome, auth.uid(), v_destinos, 'Inscrição pendente',
    coalesce(v_texto, 'Sua inscrição na ' || v_nome || ' (R$ ' || replace(to_char(public._fin_valor_rodada(p_liga_id) / 100.0, 'FM999999990.00'), '.', ',') ||
                      ') ainda está pendente. Se já pagou, desconsidere este aviso.'), p_liga_id);
  return jsonb_build_object('enviados', cardinality(v_destinos),
    'no_celular', (select count(distinct p.user_id) from public.push_inscricoes p where p.user_id = any(v_destinos)));
end;
$$;
