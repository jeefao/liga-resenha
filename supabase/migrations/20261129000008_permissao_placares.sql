-- =====================================================================
-- Liga Resenha V6 — permissão "placares" (ajudante do dia da liga)
-- Quem tem só "placares" lança, numa liga JÁ SORTEADA e em andamento:
-- placares dos grupos e do mata-mata, desempates, W.O., trocas de atleta
-- e o sorteio de duplas das etapas especiais. O servidor recusa qualquer
-- outra mudança: nomes/inscritos, sorteio dos grupos, encerrar, nome,
-- data, arquivar, lixeira. Quem tem "ligas" continua podendo tudo.
-- =====================================================================

alter table public.admins drop constraint admins_permissoes_validas;
alter table public.admins add constraint admins_permissoes_validas
  check (permissoes <@ array['ligas', 'placares', 'temporadas', 'atletas', 'financeiro_ver', 'financeiro_lancar']::text[]);

create or replace function public.meu_acesso()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  a public.acessos;
  ad public.admins;
  v_nome text;
begin
  if auth.uid() is null then
    return jsonb_build_object('logado', false);
  end if;
  select * into ad from public.admins where user_id = auth.uid();
  if found then
    select t.nome into v_nome from public.acessos x join public.atletas t on t.id = x.atleta_id where x.user_id = auth.uid();
    update public.acessos set ultimo_acesso = now() where user_id = auth.uid();
    return jsonb_build_object('logado', true, 'admin', true, 'status', 'aprovado', 'dono', ad.dono,
                              'permissoes', case when ad.dono
                                then to_jsonb(array['ligas', 'placares', 'temporadas', 'atletas', 'financeiro_ver', 'financeiro_lancar'])
                                else to_jsonb(ad.permissoes) end)
           || case when v_nome is null then '{}'::jsonb else jsonb_build_object('nome', v_nome) end;
  end if;
  select * into a from public.acessos where user_id = auth.uid();
  if not found then
    return jsonb_build_object('logado', true, 'admin', false, 'status', null);
  end if;
  if a.status = 'aprovado' then
    update public.acessos set ultimo_acesso = now() where user_id = a.user_id;
  end if;
  select nome into v_nome from public.atletas where id = a.atleta_id;
  return jsonb_build_object('logado', true, 'admin', false, 'status', a.status,
                            'nome', coalesce(v_nome, a.nome_informado));
end;
$$;

create or replace function public.definir_admin(p_user_id uuid, p_admin boolean, p_permissoes text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perm text[] := coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p_permissoes, '{}')) x), '{}');
begin
  perform public._exigir_dono();
  if exists (select 1 from public.admins where user_id = p_user_id and dono) then raise exception 'conta_de_administrador'; end if;
  if not exists (select 1 from public.acessos where user_id = p_user_id) then raise exception 'acesso_nao_encontrado'; end if;
  if not p_admin then
    delete from public.admins where user_id = p_user_id;
    return jsonb_build_object('ok', true);
  end if;
  if not exists (select 1 from public.acessos where user_id = p_user_id and status = 'aprovado') then
    raise exception 'aprove_antes';
  end if;
  if not (v_perm <@ array['ligas', 'placares', 'temporadas', 'atletas', 'financeiro_ver', 'financeiro_lancar']::text[]) then
    raise exception 'permissao_invalida';
  end if;
  insert into public.admins (user_id, permissoes) values (p_user_id, v_perm)
  on conflict (user_id) do update set permissoes = excluded.permissoes, atualizado_em = now();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.salvar_liga(
  p_id              uuid,
  p_versao_esperada integer,
  p_dados           jsonb default null,
  p_nome            text default null,
  p_data            date default null,
  p_status          text default null,
  p_etapa           text default null,
  p_eventos         jsonb default '[]'::jsonb,
  p_motivo          text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ligas;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_so_placar boolean;
begin
  perform public._exigir_permissao('ligas', 'placares');
  v_so_placar := not public.tem_permissao('ligas');

  select * into v from public.ligas where id = p_id for update;
  if not found then
    raise exception 'liga_nao_encontrada' using errcode = 'P0002';
  end if;

  if v.versao <> p_versao_esperada then
    return jsonb_build_object(
      'ok', false,
      'conflito', true,
      'versao_servidor', v.versao,
      'atualizado_em', v.atualizado_em
    );
  end if;

  if v.excluida_em is not null then
    raise exception 'liga_na_lixeira' using errcode = 'P0001';
  end if;

  -- ajudante dos placares: só liga sorteada e em andamento, e só placares/desempates/W.O./trocas
  if v_so_placar then
    if v.status <> 'andamento' or coalesce(v.dados ->> 'status', '') <> 'drawn' then
      raise exception 'sem_permissao: só ligas sorteadas e em andamento' using errcode = '42501';
    end if;
    if (p_nome is not null and btrim(p_nome) <> v.nome)
       or (p_data is not null and p_data <> v.data)
       or (p_status is not null and p_status <> v.status)
       or (p_etapa is not null and p_etapa not in ('grupos', 'mata_mata'))
       or (p_dados is not null and (
             (p_dados -> 'names') is distinct from (v.dados -> 'names')
          or coalesce(p_dados -> 'ids', 'null') is distinct from coalesce(v.dados -> 'ids', 'null')
          or coalesce(p_dados ->> 'status', '') <> 'drawn'
          or coalesce(p_dados ->> 'drawn', '') <> 'true'
          or (p_dados -> 'ordemChave') is distinct from (v.dados -> 'ordemChave'))) then
      raise exception 'sem_permissao: só placares, desempates, W.O. e trocas' using errcode = '42501';
    end if;
  end if;

  if v.status = 'finalizada' and p_dados is not null and p_dados is distinct from v.dados
     and v_motivo is null then
    raise exception 'motivo_obrigatorio: liga finalizada exige motivo para correção'
      using errcode = 'P0001';
  end if;

  perform set_config('liga_resenha.motivo', coalesce(v_motivo, 'Alteração'), true);

  update public.ligas set
    dados         = coalesce(p_dados, dados),
    nome          = coalesce(btrim(p_nome), nome),
    data          = coalesce(p_data, data),
    status        = coalesce(p_status, status),
    etapa         = coalesce(p_etapa, etapa),
    participantes = case when p_dados is not null and jsonb_typeof(p_dados -> 'names') = 'array'
                         then jsonb_array_length(p_dados -> 'names') else participantes end,
    versao        = versao + 1
  where id = p_id
  returning * into v;

  perform public._registrar_eventos(v.id, v.versao, p_eventos);
  if v_motivo is not null then
    perform public._registrar_eventos(v.id, v.versao,
      jsonb_build_array(jsonb_build_object('tipo', 'correcao', 'descricao', v_motivo)));
  end if;

  return public._liga_resumo(v);
end;
$$;
