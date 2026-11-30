-- =====================================================================
-- Liga Resenha V6 — suplentes da rodada e hora completa do pagamento
-- * fin_inscricoes.pago_hora: quando o inscrito foi marcado pago/isento
--   (com segundos). Define a ordem de prioridade da lista. Trocar entre
--   pago e isento mantém a hora; voltar para "falta pagamento" apaga.
-- * dados.suplentes da liga: [{nome, id}] (até 4). Suplente também pode
--   ser marcado pago/isento.
-- * situacao_pagamentos devolve a chave (para seguir a pessoa quando a
--   lista muda), a ordem de pagamento de cada um e os
--   suplentes; a hora só para administradores.
-- Aditiva: só acrescenta uma coluna e recria três funções.
-- =====================================================================

alter table public.fin_inscricoes add column pago_hora timestamptz;
update public.fin_inscricoes set pago_hora = atualizado_em where pago_hora is null;

create function public._fin_suplentes(p_dados jsonb)
returns table (chave text, nome text, atleta_id uuid, posicao integer)
language sql
immutable
set search_path = ''
as $$
  select distinct on (x.chave) x.chave, x.nome, x.atleta_id, x.posicao
    from (
      select coalesce(nullif(s.v ->> 'id', ''), 'nome:' || lower(btrim(s.v ->> 'nome'))) as chave,
             btrim(s.v ->> 'nome') as nome,
             case when (s.v ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  then (s.v ->> 'id')::uuid end as atleta_id,
             s.i::int as posicao
        from jsonb_array_elements(case when jsonb_typeof(p_dados -> 'suplentes') = 'array'
                                       then p_dados -> 'suplentes' else '[]'::jsonb end) with ordinality as s(v, i)
       where jsonb_typeof(s.v) = 'object' and btrim(coalesce(s.v ->> 'nome', '')) <> ''
    ) x
   order by x.chave, x.posicao;
$$;
revoke all on function public._fin_suplentes(jsonb) from public, anon, authenticated;

create or replace function public.fin_marcar_inscricao(p_liga_id uuid, p_chave text, p_status text,
                                                       p_valor_centavos integer default null, p_pago_em date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i record;
  v_valor integer;
begin
  perform public._exigir_permissao('financeiro_lancar');
  if p_status not in ('pago', 'isento', 'pendente') then
    raise exception 'status_invalido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fin_rodadas where liga_id = p_liga_id) then
    raise exception 'rodada_sem_cobranca' using errcode = 'P0002';
  end if;
  if p_status = 'pendente' then
    delete from public.fin_inscricoes where liga_id = p_liga_id and chave = p_chave;
    return jsonb_build_object('ok', true);
  end if;
  select x.chave, x.nome, x.atleta_id into i
    from public.ligas l
    cross join lateral (select * from public._fin_inscritos(l.dados)
                        union all select * from public._fin_suplentes(l.dados)) x
   where l.id = p_liga_id and x.chave = p_chave
   limit 1;
  if i.chave is null then
    select chave, nome, atleta_id into i from public.fin_inscricoes where liga_id = p_liga_id and chave = p_chave;
    if i.chave is null then
      raise exception 'atleta_nao_inscrito' using errcode = 'P0002';
    end if;
  end if;
  v_valor := case when p_status = 'isento' then 0 else coalesce(p_valor_centavos, public._fin_valor_rodada(p_liga_id)) end;
  perform public._fin_valor(v_valor);
  insert into public.fin_inscricoes (liga_id, chave, nome, atleta_id, status, valor_centavos, pago_em, pago_hora, atualizado_por)
  values (p_liga_id, i.chave, i.nome, i.atleta_id, p_status, v_valor,
          case when p_status = 'pago' then coalesce(p_pago_em, current_date) end, clock_timestamp(), auth.uid())
  on conflict (liga_id, chave) do update
    set status = excluded.status, valor_centavos = excluded.valor_centavos, pago_em = excluded.pago_em,
        pago_hora = coalesce(public.fin_inscricoes.pago_hora, excluded.pago_hora),
        nome = excluded.nome, atleta_id = excluded.atleta_id, atualizado_em = now(), atualizado_por = auth.uid();
  return jsonb_build_object('ok', true, 'valor_centavos', v_valor);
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
   where id = p_liga_id and (v_admin or excluida_em is null);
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
