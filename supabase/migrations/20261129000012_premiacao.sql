-- =====================================================================
-- Liga Resenha V6 — Premiação lançada pelo painel da rodada relâmpago e
-- pela tela da temporada: valores por colocação + data prevista para
-- pagamento. Os prêmios ficam "a pagar" no Finanças até serem pagos lá.
-- Só acrescenta (coluna nova e funções novas); nada existente é apagado.
-- =====================================================================

alter table public.fin_premios add column previsto_para date;

-- prêmios de uma rodada ou de uma temporada, com a situação de cada um
create function public.fin_premiacao(p_liga_id uuid, p_temporada_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._exigir_permissao('financeiro_ver');
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'colocacao', p.colocacao, 'descricao', p.descricao,
             'valor_centavos', p.valor_centavos, 'previsto_para', p.previsto_para,
             'pago', p.lancamento_id is not null, 'pago_em', coalesce(x.pago_em, x.data)) order by p.colocacao)
      from public.fin_premios p
      left join public.fin_lancamentos x on x.id = p.lancamento_id
     where (p_liga_id is not null and p.liga_id = p_liga_id)
        or (p_temporada_id is not null and p.temporada_id = p_temporada_id)), '[]'::jsonb);
end;
$$;

-- grava a premiação inteira de uma vez: [{colocacao, descricao, valor_centavos}]
-- valor 0 tira a colocação; prêmio já pago não é alterado
create function public.fin_definir_premiacao(p_liga_id uuid, p_temporada_id uuid, p_itens jsonb, p_previsto_para date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  it jsonb;
  v_col integer;
  v_val integer;
  v_desc text;
  p public.fin_premios;
  v_n integer := 0;
begin
  perform public._exigir_permissao('financeiro_lancar');
  if (p_liga_id is null) = (p_temporada_id is null) then raise exception 'premio_sem_destino' using errcode = '22023'; end if;
  if p_previsto_para is null then raise exception 'data_prevista_obrigatoria' using errcode = '22023'; end if;
  if p_liga_id is not null and not exists (select 1 from public.ligas where id = p_liga_id) then
    raise exception 'liga_nao_encontrada' using errcode = 'P0002';
  end if;
  if p_temporada_id is not null and not exists (select 1 from public.temporadas where id = p_temporada_id) then
    raise exception 'temporada_nao_encontrada' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 64 then raise exception 'premiacao_invalida' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    v_col := (it ->> 'colocacao')::integer;
    v_val := coalesce((it ->> 'valor_centavos')::integer, 0);
    v_desc := nullif(btrim(coalesce(it ->> 'descricao', '')), '');
    if v_col is null or v_col not between 1 and 64 then raise exception 'colocacao_invalida' using errcode = '22023'; end if;
    perform public._fin_valor(v_val);
    if char_length(v_desc) > 120 then raise exception 'descricao_longa' using errcode = '22023'; end if;
    p := null;
    select * into p from public.fin_premios
     where colocacao = v_col and (liga_id = p_liga_id or temporada_id = p_temporada_id)
     order by lancamento_id nulls last limit 1 for update;
    if p.id is not null and p.lancamento_id is not null then
      continue; -- já pago: fica como está
    elsif v_val = 0 then
      delete from public.fin_premios where id = p.id;
    elsif p.id is not null then
      update public.fin_premios set descricao = v_desc, valor_centavos = v_val, previsto_para = p_previsto_para,
             atualizado_em = now(), atualizado_por = auth.uid() where id = p.id;
      v_n := v_n + 1;
    else
      insert into public.fin_premios (liga_id, temporada_id, colocacao, descricao, valor_centavos, previsto_para, atualizado_por)
      values (p_liga_id, p_temporada_id, v_col, v_desc, v_val, p_previsto_para, auth.uid());
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'gravados', v_n);
end;
$$;

revoke all on function public.fin_premiacao(uuid, uuid) from public, anon;
revoke all on function public.fin_definir_premiacao(uuid, uuid, jsonb, date) from public, anon;
grant execute on function public.fin_premiacao(uuid, uuid) to authenticated;
grant execute on function public.fin_definir_premiacao(uuid, uuid, jsonb, date) to authenticated;

-- Finanças passa a receber a data prevista de cada prêmio
create or replace function public.fin_resumo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.fin_config;
  v_rodadas jsonb;
  v_lanc jsonb;
  v_premios jsonb;
  v_recebido bigint;
  v_entradas bigint;
  v_saidas bigint;
  v_a_receber bigint;
  v_previsto bigint;
  v_caixa bigint;
  v_a_pagar bigint;
  v_entradas_a_receber bigint;
begin
  perform public._exigir_permissao('financeiro_ver');
  select * into c from public.fin_config;

  with rod as (
    select r.liga_id, coalesce(l.nome, r.liga_nome) as nome, l.data, l.temporada_id, l.etapa_numero, l.status,
           l.excluida_em, (l.id is null) as apagada, t.nome as temporada_nome,
           public._fin_valor_rodada(r.liga_id) as valor, r.inscricao_centavos as valor_proprio,
           coalesce(l.dados, '{}'::jsonb) as dados
      from public.fin_rodadas r
      left join public.ligas l on l.id = r.liga_id
      left join public.temporadas t on t.id = l.temporada_id
  ), ins as (
    select rod.liga_id, i.chave, i.nome, i.atleta_id, i.posicao,
           coalesce(fi.status, 'pendente') as status, coalesce(fi.valor_centavos, 0) as valor_pago, fi.pago_em
      from rod cross join lateral public._fin_inscritos(rod.dados) i
      left join public.fin_inscricoes fi on fi.liga_id = rod.liga_id and fi.chave = i.chave
    union all
    -- pagamentos de quem saiu da lista continuam valendo
    select fi.liga_id, fi.chave, fi.nome, fi.atleta_id, 1000, fi.status, fi.valor_centavos, fi.pago_em
      from public.fin_inscricoes fi join rod on rod.liga_id = fi.liga_id
     where not exists (select 1 from public._fin_inscritos(rod.dados) i where i.chave = fi.chave)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'liga_id', rod.liga_id, 'nome', rod.nome, 'data', rod.data, 'temporada_id', rod.temporada_id,
           'temporada_nome', rod.temporada_nome, 'etapa_numero', rod.etapa_numero, 'status', rod.status,
           'na_lixeira', rod.excluida_em is not null, 'apagada', rod.apagada,
           'valor_centavos', rod.valor, 'valor_proprio', rod.valor_proprio,
           'inscritos', coalesce((select jsonb_agg(jsonb_build_object('chave', ins.chave, 'nome', ins.nome, 'atleta_id', ins.atleta_id,
                                          'status', ins.status, 'valor_centavos', ins.valor_pago, 'pago_em', ins.pago_em)
                                   order by ins.posicao, ins.nome)
                                    from ins where ins.liga_id = rod.liga_id), '[]'::jsonb),
           'recebido', (select coalesce(sum(ins.valor_pago), 0) from ins where ins.liga_id = rod.liga_id and ins.status = 'pago'),
           'a_receber', rod.valor * (select count(*) from ins where ins.liga_id = rod.liga_id and ins.status = 'pendente'),
           'entradas', (select coalesce(sum(x.valor_centavos), 0) from public.fin_lancamentos x
                         where x.liga_id = rod.liga_id and x.tipo = 'entrada' and x.excluido_em is null and x.pago),
           'saidas', (select coalesce(sum(x.valor_centavos), 0) from public.fin_lancamentos x
                       where x.liga_id = rod.liga_id and x.tipo = 'saida' and x.excluido_em is null and x.pago),
           'a_pagar', (select coalesce(sum(x.valor_centavos), 0) from public.fin_lancamentos x
                        where x.liga_id = rod.liga_id and x.tipo = 'saida' and x.excluido_em is null and not x.pago),
           'premiacao_prevista', (select coalesce(sum(p.valor_centavos), 0) from public.fin_premios p
                                   where p.liga_id = rod.liga_id and p.lancamento_id is null))
         order by rod.data desc nulls last, rod.nome), '[]'::jsonb)
    into v_rodadas
    from rod;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'tipo', x.tipo, 'categoria', x.categoria, 'descricao', x.descricao,
           'valor_centavos', x.valor_centavos, 'data', x.data, 'liga_id', x.liga_id, 'temporada_id', x.temporada_id,
           'premio_id', x.premio_id, 'liga_nome', coalesce(l.nome, r.liga_nome), 'temporada_nome', t.nome,
           'pago', x.pago, 'pago_em', case when x.pago then coalesce(x.pago_em, x.data) end)
         order by x.data desc, x.criado_em desc), '[]'::jsonb)
    into v_lanc
    from public.fin_lancamentos x
    left join public.ligas l on l.id = x.liga_id
    left join public.fin_rodadas r on r.liga_id = x.liga_id
    left join public.temporadas t on t.id = x.temporada_id
   where x.excluido_em is null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'liga_id', p.liga_id, 'temporada_id', p.temporada_id, 'colocacao', p.colocacao,
           'descricao', p.descricao, 'valor_centavos', p.valor_centavos, 'pago', p.lancamento_id is not null, 'previsto_para', p.previsto_para,
           'lancamento_id', p.lancamento_id, 'liga_nome', coalesce(l.nome, r.liga_nome), 'temporada_nome', t.nome)
         order by p.temporada_id nulls last, p.liga_id, p.colocacao), '[]'::jsonb)
    into v_premios
    from public.fin_premios p
    left join public.ligas l on l.id = p.liga_id
    left join public.fin_rodadas r on r.liga_id = p.liga_id
    left join public.temporadas t on t.id = p.temporada_id;

  select coalesce(sum(valor_centavos), 0) into v_recebido from public.fin_inscricoes where status = 'pago';
  select coalesce(sum(valor_centavos) filter (where tipo = 'entrada' and pago), 0),
         coalesce(sum(valor_centavos) filter (where tipo = 'saida' and pago), 0),
         coalesce(sum(valor_centavos) filter (where tipo = 'saida' and not pago), 0),
         coalesce(sum(valor_centavos) filter (where tipo = 'entrada' and not pago), 0)
    into v_entradas, v_saidas, v_a_pagar, v_entradas_a_receber
    from public.fin_lancamentos where excluido_em is null;
  select coalesce(sum((r ->> 'a_receber')::bigint), 0) into v_a_receber from jsonb_array_elements(v_rodadas) r;
  select coalesce(sum(valor_centavos), 0) into v_previsto from public.fin_premios where lancamento_id is null;
  v_caixa := c.saldo_inicial_centavos + v_recebido + v_entradas - v_saidas;

  return jsonb_build_object(
    'config', jsonb_build_object('saldo_inicial_centavos', c.saldo_inicial_centavos,
                                 'inscricao_relampago_centavos', c.inscricao_relampago_centavos),
    'temporadas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'status', t.status,
                                                                'inscricao_centavos', ft.inscricao_centavos)
                                             order by t.inicio desc, t.nome)
                              from public.temporadas t left join public.fin_temporadas ft on ft.temporada_id = t.id), '[]'::jsonb),
    'rodadas', v_rodadas,
    'ligas_sem_cobranca', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'nome', l.nome, 'data', l.data,
                                                                        'temporada_nome', t.nome, 'etapa_numero', l.etapa_numero)
                                                     order by l.data desc, l.nome)
                                      from public.ligas l left join public.temporadas t on t.id = l.temporada_id
                                     where l.excluida_em is null
                                       and not exists (select 1 from public.fin_rodadas r where r.liga_id = l.id)), '[]'::jsonb),
    'lancamentos', v_lanc,
    'premios', v_premios,
    'totais', jsonb_build_object('saldo_inicial', c.saldo_inicial_centavos, 'inscricoes_recebidas', v_recebido,
                                 'entradas', v_entradas, 'saidas', v_saidas, 'caixa', v_caixa,
                                 'a_receber', v_a_receber, 'premiacao_prevista', v_previsto,
                                 'a_pagar', v_a_pagar, 'entradas_a_receber', v_entradas_a_receber,
                                 'saldo_futuro', v_caixa - v_a_pagar + v_entradas_a_receber - v_previsto)
  );
end;
$$;
