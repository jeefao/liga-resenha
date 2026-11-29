-- =====================================================================
-- Liga Resenha V6 — regulamento da temporada e exportação dos dados
--
-- 1) Regulamento: cada temporada pode ter um texto (escrito no app) e/ou
--    um PDF importado. Quem tem a permissão "temporadas" salva; ver é
--    para administradores e atletas com acesso aprovado (temporadas em
--    andamento ou encerradas, as mesmas que a consulta mostra).
--    O PDF fica no banco (base64 → bytea), com limite de 3 MB.
-- 2) Exportação: o dono baixa uma cópia (JSON) de ligas, temporadas,
--    atletas, finanças e regulamentos, para guardar como backup.
--    Não inclui senhas, pedidos de senha nem e-mails.
-- =====================================================================

create table public.regulamentos (
  temporada_id   uuid primary key references public.temporadas(id) on delete cascade,
  texto          text check (texto is null or char_length(texto) <= 100000),
  pdf            bytea check (pdf is null or octet_length(pdf) <= 3145728),
  pdf_nome       text check (pdf_nome is null or char_length(pdf_nome) <= 200),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid
);
alter table public.regulamentos enable row level security;
revoke all on table public.regulamentos from public, anon, authenticated;

-- salvar: texto (null = não muda, '' = apaga) e PDF (null = não muda, '' = apaga)
create function public.salvar_regulamento(p_temporada_id uuid, p_texto text default null,
                                          p_pdf_base64 text default null, p_pdf_nome text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pdf bytea;
  r public.regulamentos;
begin
  perform public._exigir_permissao('temporadas');
  if not exists (select 1 from public.temporadas where id = p_temporada_id) then
    raise exception 'temporada_nao_encontrada' using errcode = 'P0002';
  end if;
  if p_pdf_base64 is not null and p_pdf_base64 <> '' then
    begin
      v_pdf := decode(p_pdf_base64, 'base64');
    exception when others then
      raise exception 'pdf_invalido' using errcode = '22023';
    end;
    if octet_length(v_pdf) > 3145728 then
      raise exception 'pdf_grande' using errcode = '22023';
    end if;
    if substring(v_pdf from 1 for 5) <> '\x255044462d'::bytea then  -- "%PDF-"
      raise exception 'pdf_invalido' using errcode = '22023';
    end if;
  end if;
  if p_texto is not null and char_length(p_texto) > 100000 then
    raise exception 'texto_grande' using errcode = '22023';
  end if;

  insert into public.regulamentos (temporada_id) values (p_temporada_id)
  on conflict (temporada_id) do nothing;

  update public.regulamentos set
    texto    = case when p_texto is null then texto when btrim(p_texto) = '' then null else p_texto end,
    pdf      = case when p_pdf_base64 is null then pdf when p_pdf_base64 = '' then null else v_pdf end,
    pdf_nome = case when p_pdf_base64 is null then pdf_nome when p_pdf_base64 = '' then null
                    else coalesce(nullif(btrim(p_pdf_nome), ''), 'regulamento.pdf') end,
    atualizado_em = now(), atualizado_por = auth.uid()
  where temporada_id = p_temporada_id
  returning * into r;

  if r.texto is null and r.pdf is null then
    delete from public.regulamentos where temporada_id = p_temporada_id;
  end if;
  return jsonb_build_object('texto', r.texto, 'tem_pdf', r.pdf is not null, 'pdf_nome', r.pdf_nome,
                            'atualizado_em', r.atualizado_em);
end;
$$;

-- ver: texto e se tem PDF (sem o arquivo); p_com_pdf = true devolve o PDF em base64
create function public.obter_regulamento(p_temporada_id uuid, p_com_pdf boolean default false)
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
                                  where id = p_temporada_id and status in ('andamento', 'encerrada')) then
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

-- exportação (backup) — só o dono
create function public.exportar_dados()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.eh_dono() then
    raise exception 'acesso_negado' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'formato', 'liga-resenha-v6-backup',
    'gerado_em', now(),
    'ligas',           coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em) from public.ligas x), '[]'),
    'temporadas',      coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em) from public.temporadas x), '[]'),
    'atletas',         coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from public.atletas x), '[]'),
    'fin_config',      coalesce((select jsonb_agg(to_jsonb(x)) from public.fin_config x), '[]'),
    'fin_temporadas',  coalesce((select jsonb_agg(to_jsonb(x)) from public.fin_temporadas x), '[]'),
    'fin_rodadas',     coalesce((select jsonb_agg(to_jsonb(x)) from public.fin_rodadas x), '[]'),
    'fin_inscricoes',  coalesce((select jsonb_agg(to_jsonb(x)) from public.fin_inscricoes x), '[]'),
    'fin_lancamentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.data) from public.fin_lancamentos x), '[]'),
    'fin_premios',     coalesce((select jsonb_agg(to_jsonb(x)) from public.fin_premios x), '[]'),
    'regulamentos',    coalesce((select jsonb_agg(jsonb_build_object('temporada_id', x.temporada_id, 'texto', x.texto,
                                   'pdf_nome', x.pdf_nome, 'pdf', encode(x.pdf, 'base64'),
                                   'atualizado_em', x.atualizado_em)) from public.regulamentos x), '[]')
  );
end;
$$;

revoke all on function public.salvar_regulamento(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.obter_regulamento(uuid, boolean) from public, anon, authenticated;
revoke all on function public.exportar_dados() from public, anon, authenticated;
grant execute on function public.salvar_regulamento(uuid, text, text, text) to authenticated;
grant execute on function public.obter_regulamento(uuid, boolean) to authenticated;
grant execute on function public.exportar_dados() to authenticated;
