-- =====================================================================
-- Liga Resenha V6 — desempate manual dos rankings (v7.33.0)
-- A decisão fica em temporadas.dados (desempates e desempates_geral), gravada
-- por salvar_temporada, com versão, histórico e a permissão "temporadas".
-- Aqui só a leitura dos atletas passa a receber a ordem decidida.
-- Não cria tabela nem coluna e não altera dados.
-- =====================================================================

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
                          and (d.value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
             'desempates', (select coalesce(jsonb_agg(jsonb_build_object('chave', x->'chave', 'ordem', x->'ordem', 'em', x->'em')), '[]'::jsonb)
                              from jsonb_array_elements(case when jsonb_typeof(t.dados->'desempates') = 'array'
                                                             then t.dados->'desempates' else '[]'::jsonb end) x),
             'desempates_geral', (select coalesce(jsonb_agg(jsonb_build_object('chave', x->'chave', 'ordem', x->'ordem', 'em', x->'em')), '[]'::jsonb)
                                    from jsonb_array_elements(case when jsonb_typeof(t.dados->'desempates_geral') = 'array'
                                                                   then t.dados->'desempates_geral' else '[]'::jsonb end) x)))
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
