-- =====================================================================
-- Liga Resenha V6 — Temporadas encerradas: ao encerrar, a classificação
-- geral fica gravada (congelada) na temporada e aparece na consulta.
-- Serve também para as temporadas antigas importadas das planilhas.
-- Só acrescenta (coluna e funções novas); nada existente é apagado.
-- =====================================================================

alter table public.temporadas add column classificacao jsonb;

-- reabrir tira a classificação congelada (ela é refeita ao encerrar de novo); arquivar mantém
create function public._temporada_limpa_classificacao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- a importada das planilhas não tem etapas no app para refazer: fica guardada
  if new.status = 'andamento' and coalesce(old.classificacao ->> 'origem', '') <> 'planilha' then
    new.classificacao := null;
  end if;
  return new;
end;
$$;
create trigger temporada_limpa_classificacao before update of status on public.temporadas
  for each row execute function public._temporada_limpa_classificacao();

-- grava a classificação final e encerra a temporada
create function public.gravar_classificacao_temporada(p_id uuid, p_classificacao jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._exigir_permissao('temporadas');
  if jsonb_typeof(p_classificacao) <> 'object' or jsonb_typeof(p_classificacao -> 'linhas') <> 'array'
     or jsonb_array_length(p_classificacao -> 'linhas') > 500 or pg_column_size(p_classificacao) > 500000 then
    raise exception 'classificacao_invalida' using errcode = '22023';
  end if;
  update public.temporadas
     set status = 'encerrada', classificacao = p_classificacao, versao = versao + 1, atualizado_em = now()
   where id = p_id;
  if not found then
    raise exception 'temporada_nao_encontrada' using errcode = 'P0002';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- temporadas encerradas com a classificação, para a consulta (contas aprovadas e administradores)
create function public.temporadas_encerradas()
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
     where t.status = 'encerrada' and t.classificacao is not null), '[]'::jsonb);
end;
$$;

revoke all on function public._temporada_limpa_classificacao() from public, anon, authenticated;
revoke all on function public.gravar_classificacao_temporada(uuid, jsonb) from public, anon;
revoke all on function public.temporadas_encerradas() from public, anon;
grant execute on function public.gravar_classificacao_temporada(uuid, jsonb) to authenticated;
grant execute on function public.temporadas_encerradas() to authenticated;
