-- =====================================================================
-- Liga Resenha V6 — mostrar ou esconder na consulta (v7.30.0)
-- Temporadas, etapas e relâmpagos novas nascem escondidas dos atletas; o
-- administrador libera com definir_visibilidade. O que já existe continua
-- visível. Temporada escondida esconde todas as etapas dela.
-- O bloqueio é no servidor: a consulta não recebe o que está escondido.
-- Aditiva: duas colunas, duas funções novas e filtros nas funções de leitura.
-- =====================================================================

alter table public.temporadas add column visivel boolean not null default true;
alter table public.temporadas alter column visivel set default false;
alter table public.ligas add column visivel boolean not null default true;
alter table public.ligas alter column visivel set default false;

-- a liga aparece para os atletas? (etapa: a temporada também precisa estar visível)
create function public._liga_visivel(p_liga_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select l.visivel and (l.temporada_id is null
                          or exists (select 1 from public.temporadas t where t.id = l.temporada_id and t.visivel))
      from public.ligas l where l.id = p_liga_id), false);
$$;

create function public.definir_visibilidade(p_tipo text, p_id uuid, p_visivel boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ligas;
  t public.temporadas;
  v_texto text := case when p_visivel then 'Mostrada na consulta' else 'Escondida da consulta' end;
begin
  if p_visivel is null or p_tipo is null or p_tipo not in ('liga', 'temporada') then
    raise exception 'visibilidade_invalida' using errcode = '22023';
  end if;
  perform public._exigir_permissao(case p_tipo when 'liga' then 'ligas' else 'temporadas' end);
  perform set_config('liga_resenha.motivo', v_texto, true);
  if p_tipo = 'temporada' then
    select * into t from public.temporadas where id = p_id for update;
    if not found then
      raise exception 'temporada_nao_encontrada' using errcode = 'P0002';
    end if;
    if t.visivel <> p_visivel then
      update public.temporadas set visivel = p_visivel, versao = versao + 1 where id = p_id returning * into t;
    end if;
    return jsonb_build_object('ok', true, 'id', t.id, 'visivel', t.visivel, 'versao', t.versao, 'atualizado_em', t.atualizado_em);
  end if;
  select * into v from public.ligas where id = p_id for update;
  if not found then
    raise exception 'liga_nao_encontrada' using errcode = 'P0002';
  end if;
  if v.excluida_em is not null then
    raise exception 'liga_na_lixeira' using errcode = 'P0001';
  end if;
  if v.visivel <> p_visivel then
    update public.ligas set visivel = p_visivel, versao = versao + 1 where id = p_id returning * into v;
    perform public._registrar_eventos(v.id, v.versao, jsonb_build_array(jsonb_build_object(
      'tipo', 'visibilidade', 'descricao', v_texto)));
  end if;
  return public._liga_resumo(v) || jsonb_build_object('visivel', v.visivel);
end;
$$;

revoke all on function public._liga_visivel(uuid) from public, anon, authenticated;
revoke all on function public.definir_visibilidade(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.definir_visibilidade(text, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Leituras dos atletas: só o que está visível (mesmas funções, com o filtro)
-- ---------------------------------------------------------------------
create or replace function public._consulta_dados()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_temporadas jsonb;
  v_etapas jsonb;
  v_relampagos jsonb;
  v_ids uuid[];
begin
  -- temporadas visíveis, com ajustes (só o que entra no ranking) e datas previstas válidas
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'nome', t.nome, 'inicio', t.inicio, 'status', t.status, 'regras', t.regras,
           'dados', jsonb_build_object(
             'ajustes', (select coalesce(jsonb_agg(jsonb_build_object(
                            'id', a->>'id', 'atleta_id', a->>'atleta_id', 'etapa', a->'etapa',
                            'pontos', a->'pontos', 'motivo', a->>'motivo')), '[]'::jsonb)
                           from jsonb_array_elements(case when jsonb_typeof(t.dados->'ajustes') = 'array'
                                                          then t.dados->'ajustes' else '[]'::jsonb end) a),
             'datas', (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb)
                         from jsonb_each(case when jsonb_typeof(t.dados->'datas') = 'object' then t.dados->'datas' else '{}'::jsonb end) d
                        where d.key ~ '^[0-9]{1,3}$' and jsonb_typeof(d.value) = 'string'
                          and (d.value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')))
         order by t.inicio desc nulls last, t.criado_em desc), '[]'::jsonb)
    into v_temporadas
    from public.temporadas t
   where t.status in ('andamento', 'encerrada') and t.visivel;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'nome', l.nome, 'data', l.data, 'status', l.status, 'etapa', l.etapa,
           'temporada_id', l.temporada_id, 'etapa_numero', l.etapa_numero, 'participantes', l.participantes,
           'versao', l.versao, 'atualizado_em', l.atualizado_em, 'excluida_em', null, 'dados', l.dados)
         order by l.etapa_numero), '[]'::jsonb)
    into v_etapas
    from public.ligas l
    join public.temporadas t on t.id = l.temporada_id
   where t.status in ('andamento', 'encerrada') and t.visivel and l.visivel and l.excluida_em is null;

  -- atletas das temporadas visíveis (vínculo das etapas, substitutos e ajustes)
  select coalesce(array_agg(distinct x.id), '{}') into v_ids from (
    select (i #>> '{}')::uuid as id
      from jsonb_array_elements(v_etapas) e,
           jsonb_array_elements(case when jsonb_typeof(e->'dados'->'ids') = 'array' then e->'dados'->'ids' else '[]'::jsonb end) i
     where jsonb_typeof(i) = 'string' and (i #>> '{}') ~* '^[0-9a-f-]{36}$'
    union
    select (s->'atleta'->>'id')::uuid
      from jsonb_array_elements(v_etapas) e,
           jsonb_array_elements(coalesce(case when jsonb_typeof(e->'dados'->'subs') = 'array' then e->'dados'->'subs' end, '[]'::jsonb)
                             || coalesce(case when jsonb_typeof(e->'dados'->'gsubs') = 'array' then e->'dados'->'gsubs' end, '[]'::jsonb)) s
     where (s->'atleta'->>'id') ~* '^[0-9a-f-]{36}$'
    union
    select (a->>'atleta_id')::uuid
      from jsonb_array_elements(v_temporadas) t, jsonb_array_elements(t->'dados'->'ajustes') a
     where (a->>'atleta_id') ~* '^[0-9a-f-]{36}$'
  ) x;

  select coalesce(jsonb_agg(r.obj order by r.data desc, r.atualizado_em desc), '[]'::jsonb)
    into v_relampagos
    from (
      select l.data, l.atualizado_em, jsonb_build_object(
               'id', l.id, 'nome', l.nome, 'data', l.data, 'status', l.status, 'etapa', l.etapa,
               'temporada_id', null, 'etapa_numero', null, 'participantes', l.participantes, 'versao', l.versao,
               'atualizado_em', l.atualizado_em, 'excluida_em', null, 'dados', l.dados) as obj
        from public.ligas l
       where l.temporada_id is null and l.visivel and l.excluida_em is null and l.status <> 'arquivada'
       order by l.data desc, l.atualizado_em desc
       limit 30
    ) r;

  return jsonb_build_object(
    'temporadas', v_temporadas,
    'etapas', v_etapas,
    -- atletas que jogaram + membros e convidados do cadastro (mesmo sem jogos); só nome, tipo e ícone de lesão
    'atletas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'situacao', a.situacao, 'lesionado', a.lesionado) order by a.nome)
                           from public.atletas a where a.id = any(v_ids) or a.situacao in ('membro', 'convidado')), '[]'::jsonb),
    'relampagos', v_relampagos);
end;
$$;

create or replace function public.temporadas_encerradas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() or exists (select 1 from public.acessos where user_id = auth.uid() and status = 'aprovado')) then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'inicio', t.inicio, 'classificacao', t.classificacao)
                     order by t.inicio desc nulls last, t.criado_em desc)
      from public.temporadas t
     where t.status = 'encerrada' and t.visivel and t.classificacao is not null), '[]'::jsonb);
end;
$$;

create or replace function public.minha_situacao(p_liga_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_atleta uuid;
  v_dados jsonb;
  v_inscrito boolean := false;
  v_cobranca boolean := false;
  v_status text;
begin
  if not public.is_admin()
     and not exists (select 1 from public.acessos where user_id = auth.uid() and status = 'aprovado') then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  select atleta_id into v_atleta from public.acessos where user_id = auth.uid();
  if p_liga_id is not null and v_atleta is not null then
    select dados into v_dados from public.ligas where id = p_liga_id and excluida_em is null
       and (public.is_admin() or public._liga_visivel(id));
    v_inscrito := exists (select 1 from public._fin_inscritos(v_dados) i where i.atleta_id = v_atleta);
    v_cobranca := v_dados is not null and exists (select 1 from public.fin_rodadas where liga_id = p_liga_id);
    if v_inscrito and v_cobranca then
      select status into v_status from public.fin_inscricoes where liga_id = p_liga_id and chave = v_atleta::text;
      v_status := coalesce(v_status, 'pendente');
    end if;
  end if;
  return jsonb_build_object('atleta_id', v_atleta, 'inscrito', v_inscrito, 'cobranca', v_cobranca, 'pagamento', v_status);
end;
$$;

create or replace function public.premiacao_publica(p_liga_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.is_admin();
begin
  if not v_admin
     and not exists (select 1 from public.acessos where user_id = auth.uid() and status = 'aprovado') then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  if not exists (select 1 from public.ligas
                  where id = p_liga_id and temporada_id is null and (v_admin or (excluida_em is null and public._liga_visivel(id)))) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('colocacao', p.colocacao, 'descricao', p.descricao,
                                        'valor_centavos', p.valor_centavos) order by p.colocacao)
      from public.fin_premios p
     where p.liga_id = p_liga_id and p.valor_centavos > 0), '[]'::jsonb);
end;
$$;

create or replace function public.situacao_pagamentos(p_liga_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.is_admin();
  v_dados jsonb;
begin
  if not v_admin
     and not exists (select 1 from public.acessos where user_id = auth.uid() and status = 'aprovado') then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  select dados into v_dados from public.ligas
   where id = p_liga_id and (v_admin or (excluida_em is null and public._liga_visivel(id)));
  if v_dados is null or not exists (select 1 from public.fin_rodadas where liga_id = p_liga_id) then
    return jsonb_build_object('cobranca', false, 'inscritos', '[]'::jsonb, 'suplentes', '[]'::jsonb);
  end if;
  return (
    with ord as (
      select fi.chave, fi.status, fi.pago_hora,
             row_number() over (order by fi.pago_hora nulls last, fi.chave) as ordem
        from public.fin_inscricoes fi
        where fi.liga_id = p_liga_id
          and (exists (select 1 from public._fin_inscritos(v_dados) i where i.chave = fi.chave)
               or exists (select 1 from public._fin_suplentes(v_dados) s where s.chave = fi.chave))
    ),
    item as (
      select 'i' as lista, i.posicao, i.chave, i.nome, o.status, o.ordem, o.pago_hora
        from public._fin_inscritos(v_dados) i left join ord o on o.chave = i.chave
      union all
      select 's', s.posicao, s.chave, s.nome, o.status, o.ordem, o.pago_hora
        from public._fin_suplentes(v_dados) s left join ord o on o.chave = s.chave
    )
    , js as (
      select x.lista, x.posicao,
             jsonb_strip_nulls(jsonb_build_object('posicao', x.posicao, 'chave', x.chave, 'nome', x.nome, 'status', coalesce(x.status, 'pendente'),
                                                  'ordem', x.ordem, 'hora', case when v_admin then x.pago_hora end)) as j
        from item x
    )
    select jsonb_build_object('cobranca', true,
      'inscritos', coalesce((select jsonb_agg(j order by posicao) from js where lista = 'i'), '[]'::jsonb),
      'suplentes', coalesce((select jsonb_agg(j order by posicao) from js where lista = 's'), '[]'::jsonb))
  );
end;
$$;

create or replace function public.obter_regulamento(p_temporada_id uuid, p_com_pdf boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.is_admin();
  r public.regulamentos;
begin
  if not v_admin
     and not exists (select 1 from public.acessos where user_id = auth.uid() and status = 'aprovado') then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  if not v_admin and not exists (select 1 from public.temporadas
                                  where id = p_temporada_id and status in ('andamento', 'encerrada') and visivel) then
    return null;
  end if;
  select * into r from public.regulamentos where temporada_id = p_temporada_id;
  if not found then
    return null;
  end if;
  return jsonb_build_object('texto', r.texto, 'tem_pdf', r.pdf is not null, 'pdf_nome', r.pdf_nome,
                            'atualizado_em', r.atualizado_em,
                            'pdf', case when p_com_pdf and r.pdf is not null then encode(r.pdf, 'base64') end);
end;
$$;

create or replace function public._hist_gatilho()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  x jsonb := coalesce(n, o);
  v_area text;
  v_acao text;
  v_alvo text;
begin
  case tg_table_name
  when 'temporadas' then
    v_area := 'temporadas'; v_alvo := x ->> 'nome';
    v_acao := case tg_op when 'INSERT' then 'criou a temporada' when 'DELETE' then 'apagou a temporada'
              else case when n ->> 'status' is distinct from o ->> 'status' then 'mudou a temporada para ' || (n ->> 'status')
                        when n ->> 'visivel' is distinct from o ->> 'visivel' then
                          case when (n ->> 'visivel')::boolean then 'mostrou a temporada na consulta' else 'escondeu a temporada da consulta' end
                        else 'alterou a temporada' end end;
  when 'atletas' then
    v_area := 'atletas'; v_alvo := x ->> 'nome';
    v_acao := case tg_op when 'INSERT' then 'cadastrou o atleta' when 'DELETE' then 'apagou o atleta'
              else case when n ->> 'nome' is distinct from o ->> 'nome' then 'renomeou o atleta (antes: ' || (o ->> 'nome') || ')'
                        when n ->> 'situacao' is distinct from o ->> 'situacao' then 'mudou a situação para ' || (n ->> 'situacao')
                        else 'editou o atleta' end end;
  when 'acessos' then
    v_area := 'usuarios'; v_alvo := (x ->> 'nome_informado') || ' (' || (x ->> 'email') || ')';
    if tg_op = 'UPDATE' and n ->> 'status' is not distinct from o ->> 'status'
       and n ->> 'atleta_id' is not distinct from o ->> 'atleta_id'
       and n ->> 'nome_informado' is not distinct from o ->> 'nome_informado'
       and n ->> 'atualizado_em' is not distinct from o ->> 'atualizado_em' then
      return null; -- só a data do último acesso mudou (visitas têm registro próprio)
    end if;
    v_acao := case tg_op when 'INSERT' then 'pediu acesso' when 'DELETE' then 'excluiu a conta'
              else case when n ->> 'status' is distinct from o ->> 'status' then
                          case n ->> 'status' when 'aprovado' then 'aprovou o acesso' when 'recusado' then 'recusou o acesso'
                                              when 'bloqueado' then 'bloqueou o acesso' else 'pediu acesso' end
                        when n ->> 'atleta_id' is distinct from o ->> 'atleta_id' then 'mudou o atleta ligado à conta'
                        when n ->> 'nome_informado' is distinct from o ->> 'nome_informado' then 'pediu acesso'
                        else 'trocou a senha da conta' end end;
  when 'admins' then
    v_area := 'usuarios'; v_alvo := public._hist_conta((x ->> 'user_id')::uuid);
    v_acao := case tg_op when 'INSERT' then 'tornou administrador' when 'DELETE' then 'tirou da administração'
              else 'mudou as permissões: ' || coalesce((select string_agg(p, ', ') from jsonb_array_elements_text(n -> 'permissoes') p), 'nenhuma') end;
  when 'pedidos_senha' then
    v_area := 'usuarios'; v_alvo := public._hist_conta((x ->> 'user_id')::uuid);
    v_acao := case tg_op when 'DELETE' then 'respondeu o pedido de senha nova' else 'pediu senha nova' end;
  when 'fin_config' then
    v_area := 'financeiro'; v_acao := 'alterou os ajustes do caixa';
    v_alvo := 'saldo inicial ' || public._hist_reais((n ->> 'saldo_inicial_centavos')::bigint)
              || ' • inscrição ' || public._hist_reais((n ->> 'inscricao_relampago_centavos')::bigint);
  when 'fin_temporadas' then
    v_area := 'financeiro'; v_acao := 'alterou a inscrição da temporada';
    v_alvo := (select nome from public.temporadas where id = (x ->> 'temporada_id')::uuid)
              || case when tg_op = 'DELETE' then ' (igual às relâmpago)' else ' • ' || public._hist_reais((n ->> 'inscricao_centavos')::bigint) end;
  when 'fin_rodadas' then
    v_area := 'financeiro'; v_alvo := x ->> 'liga_nome';
    v_acao := case tg_op when 'INSERT' then 'ativou a cobrança da rodada' when 'DELETE' then 'parou a cobrança da rodada'
              else 'alterou o valor da inscrição da rodada' end;
  when 'fin_inscricoes' then
    v_area := 'financeiro'; v_alvo := (x ->> 'nome') || ' • ' || public._hist_liga((x ->> 'liga_id')::uuid);
    v_acao := case when tg_op = 'DELETE' then 'voltou a inscrição para pendente'
                   when n ->> 'status' = 'isento' then 'marcou isento'
                   else 'marcou pago ' || public._hist_reais((n ->> 'valor_centavos')::bigint) end;
  when 'fin_lancamentos' then
    v_area := 'financeiro';
    v_alvo := (x ->> 'categoria') || ' ' || public._hist_reais((x ->> 'valor_centavos')::bigint)
              || coalesce(' — ' || (x ->> 'descricao'), '')
              || coalesce(' • ' || public._hist_liga((x ->> 'liga_id')::uuid), '');
    v_acao := case when tg_op = 'INSERT' then case when x ->> 'tipo' = 'saida' then 'lançou despesa' else 'lançou entrada' end
                   when tg_op = 'DELETE' or (n ->> 'excluido_em' is not null and o ->> 'excluido_em' is null) then 'excluiu o lançamento'
                   when (n ->> 'pago')::boolean and not (o ->> 'pago')::boolean then
                     case when x ->> 'tipo' = 'saida' then 'pagou a despesa' else 'recebeu a entrada' end
                   when not (n ->> 'pago')::boolean and (o ->> 'pago')::boolean then 'voltou o lançamento para pendente'
                   else 'editou o lançamento' end;
  when 'fin_premios' then
    v_area := 'financeiro';
    v_alvo := (x ->> 'colocacao') || 'º lugar ' || public._hist_reais((x ->> 'valor_centavos')::bigint) || ' • '
              || coalesce(public._hist_liga((x ->> 'liga_id')::uuid),
                          (select nome from public.temporadas where id = (x ->> 'temporada_id')::uuid), '');
    v_acao := case when tg_op = 'INSERT' then 'previu prêmio' when tg_op = 'DELETE' then 'excluiu prêmio'
                   when n ->> 'lancamento_id' is not null and o ->> 'lancamento_id' is null then 'pagou prêmio'
                   when n ->> 'lancamento_id' is null and o ->> 'lancamento_id' is not null then 'prêmio voltou a previsto'
                   else 'editou prêmio' end;
  else
    return null;
  end case;
  perform public._hist(v_area, v_acao, v_alvo, interval '10 minutes', tg_table_name <> 'fin_config');
  return null;
end;
$$;
