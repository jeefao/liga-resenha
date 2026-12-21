-- =====================================================================
-- Liga Resenha V6 — Titular / Reserva / Convidado e marcação de lesão
--  - atletas.lesionado (sim/não): só um aviso; o detalhe fica em "observacoes" (só admin);
--  - salvar_atleta ganha p_lesionado (opcional; vazio mantém o que está salvo);
--  - consulta (_consulta_dados) passa a devolver também os membros do grupo que
--    ainda não jogaram, com o campo lesionado. Observações nunca vão para a consulta.
-- Aditiva: não apaga nem altera dados existentes. A consulta continua só para
-- administrador ou atleta aprovado (consulta_publica não muda).
-- =====================================================================

alter table public.atletas add column lesionado boolean not null default false;

drop function public.salvar_atleta(uuid, integer, text, text, text, text);

create function public.salvar_atleta(
  p_id              uuid,
  p_versao_esperada integer,
  p_nome            text,
  p_apelido         text default null,
  p_situacao        text default 'membro',
  p_observacoes     text default null,
  p_lesionado       boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.atletas;
begin
  perform public._exigir_permissao('atletas');

  if p_id is not null then
    select * into v from public.atletas where id = p_id for update;
  end if;

  begin
    if v.id is null then
      insert into public.atletas (id, nome, apelido, situacao, observacoes, lesionado)
      values (coalesce(p_id, gen_random_uuid()), p_nome, p_apelido, coalesce(p_situacao, 'membro'), p_observacoes, coalesce(p_lesionado, false))
      returning * into v;
    else
      if v.versao <> p_versao_esperada then
        return jsonb_build_object('ok', false, 'conflito', true, 'versao_servidor', v.versao);
      end if;
      update public.atletas set
        nome = p_nome, apelido = p_apelido, situacao = coalesce(p_situacao, situacao),
        observacoes = p_observacoes, lesionado = coalesce(p_lesionado, lesionado), versao = versao + 1
      where id = p_id
      returning * into v;
    end if;
  exception when unique_violation then
    raise exception 'atleta_ja_existe: já existe um atleta com o nome "%"', btrim(p_nome)
      using errcode = 'P0001';
  end;

  return jsonb_build_object('ok', true) || to_jsonb(v);
end;
$$;

revoke all on function public.salvar_atleta(uuid, integer, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.salvar_atleta(uuid, integer, text, text, text, text, boolean) to authenticated;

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
   where t.status in ('andamento', 'encerrada');

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'nome', l.nome, 'data', l.data, 'status', l.status, 'etapa', l.etapa,
           'temporada_id', l.temporada_id, 'etapa_numero', l.etapa_numero, 'participantes', l.participantes,
           'versao', l.versao, 'atualizado_em', l.atualizado_em, 'excluida_em', null, 'dados', l.dados)
         order by l.etapa_numero), '[]'::jsonb)
    into v_etapas
    from public.ligas l
    join public.temporadas t on t.id = l.temporada_id
   where t.status in ('andamento', 'encerrada') and l.excluida_em is null;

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
       where l.temporada_id is null and l.excluida_em is null and l.status <> 'arquivada'
       order by l.data desc, l.atualizado_em desc
       limit 30
    ) r;

  return jsonb_build_object(
    'temporadas', v_temporadas,
    'etapas', v_etapas,
    -- atletas que jogaram + todos os membros do grupo (mesmo sem jogos); só nome, tipo e ícone de lesão
    'atletas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'situacao', a.situacao, 'lesionado', a.lesionado) order by a.nome)
                           from public.atletas a where a.id = any(v_ids) or a.situacao = 'membro'), '[]'::jsonb),
    'relampagos', v_relampagos);
end;
$$;

revoke all on function public._consulta_dados() from public, anon, authenticated;
