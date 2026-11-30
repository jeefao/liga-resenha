-- =====================================================================
-- Liga Resenha V6 — premiação da rodada relâmpago na página de consulta
-- Devolve só colocação, descrição e valor de cada prêmio lançado (sem
-- data prevista nem situação do pagamento). Para administradores e
-- atletas com acesso aprovado; liga na lixeira só para administradores.
-- Aditiva: só cria uma função de leitura.
-- =====================================================================

create function public.premiacao_publica(p_liga_id uuid)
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
                  where id = p_liga_id and temporada_id is null and (v_admin or excluida_em is null)) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('colocacao', p.colocacao, 'descricao', p.descricao,
                                        'valor_centavos', p.valor_centavos) order by p.colocacao)
      from public.fin_premios p
     where p.liga_id = p_liga_id and p.valor_centavos > 0), '[]'::jsonb);
end;
$$;

revoke all on function public.premiacao_publica(uuid) from public, anon, authenticated;
grant execute on function public.premiacao_publica(uuid) to authenticated;
