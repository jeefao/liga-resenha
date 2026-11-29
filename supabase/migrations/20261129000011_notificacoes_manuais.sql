-- =====================================================================
-- Liga Resenha V6 — Notificações: o dono escreve uma mensagem e escolhe
-- para quem enviar (um atleta, vários ou todos com avisos ligados).
-- =====================================================================

alter table public.push_avisos drop constraint push_avisos_tipo_check;
alter table public.push_avisos add constraint push_avisos_tipo_check
  check (tipo in ('acesso', 'senha', 'teste', 'aprovado', 'cobranca', 'manual'));

-- contas aprovadas (e administradores) e se têm algum celular com avisos ligados
create function public.push_destinatarios()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'nome', x.nome, 'com_aviso', x.com_aviso) order by x.com_aviso desc, lower(x.nome))
      from (select a.user_id, coalesce(t.nome, a.nome_informado) as nome,
                   exists (select 1 from public.push_inscricoes p where p.user_id = a.user_id) as com_aviso
              from public.acessos a left join public.atletas t on t.id = a.atleta_id
             where a.status = 'aprovado' and a.user_id <> auth.uid()) x), '[]'::jsonb);
end;
$$;

-- envia; destinos vazio = todas as contas aprovadas com avisos ligados
create function public.push_enviar_manual(p_titulo text, p_texto text, p_destinos uuid[] default null)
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
     and (cardinality(coalesce(p_destinos, '{}')) = 0 or a.user_id = any(p_destinos))
     and exists (select 1 from public.push_inscricoes p where p.user_id = a.user_id);
  if v_destinos is null then
    return jsonb_build_object('enviados', 0);
  end if;
  perform public._push_avisar('manual', null, auth.uid(), v_destinos, coalesce(v_titulo, 'Liga Resenha'), v_texto);
  return jsonb_build_object('enviados', cardinality(v_destinos));
end;
$$;

revoke all on function public.push_destinatarios() from public, anon;
revoke all on function public.push_enviar_manual(text, text, uuid[]) from public, anon;
grant execute on function public.push_destinatarios() to authenticated;
grant execute on function public.push_enviar_manual(text, text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- Aviso de pagamento pendente: só o dono (antes: quem lançava no financeiro)
-- ---------------------------------------------------------------------
create or replace function public.push_cobranca_previa(p_liga_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_dono();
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
