// Liga Resenha V6 — modo de teste (só entra quando o dono liga; ver "Modo de teste" no app.js).
// Faz o papel do servidor dentro do aparelho: nada aqui usa a internet nem o banco real.
// Guarda tudo em um item do armazenamento do aparelho (TESTE_DADOS); apagar o item apaga o teste.

function criarServidorTeste(){
  Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>true}); // o teste funciona sem internet
  const guardado=JSON.parse(window.localStorage.getItem(TESTE_DADOS)||'null');
  if(!guardado)throw new Error('teste_vazio');
  const agora=()=>new Date().toISOString(),copia=x=>JSON.parse(JSON.stringify(x)),erro=m=>{throw {message:m}};
  let db=guardado.db;
  if(!db){
    db={ligas:{},atletas:{},temporadas:{},ligas_eventos:[],ligas_versoes:[],regulamentos:{},seq:0,verComo:null};
    for(const a of guardado.atletas||[])db.atletas[a.id]={...a,apelido:null,observacoes:null,versao:1,atualizado_em:agora()};
    for(const t of guardado.temporadas||[])db.temporadas[t.id]={...t,visivel:true,versao:1,atualizado_em:agora()};
  }
  const guardar=()=>{try{window.localStorage.setItem(TESTE_DADOS,JSON.stringify({criado_em:guardado.criado_em,db}))}catch{erro('teste_sem_espaco')}};
  guardar();
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
  const versionar=(l,motivo)=>{
    db.ligas_versoes.push({liga_id:l.id,versao:l.versao,motivo,nome:l.nome,data:l.data,participantes:l.participantes,status:l.status,etapa:l.etapa,dados:copia(l.dados),excluida:!!l.excluida_em,criado_em:agora()});
    const meus=db.ligas_versoes.filter(v=>v.liga_id===l.id); // guarda só as últimas, para caber no aparelho
    if(meus.length>8)db.ligas_versoes=db.ligas_versoes.filter(v=>v.liga_id!==l.id||v.versao>l.versao-8);
  };
  const eventos=(l,ev)=>{for(const e of ev||[])db.ligas_eventos.push({id:++db.seq,liga_id:l.id,versao:l.versao,tipo:e.tipo,descricao:e.descricao,criado_em:agora()})};
  const mudar=(l,campos,motivo,ev)=>{Object.assign(l,campos,{versao:l.versao+1,atualizado_em:agora()});versionar(l,motivo);eventos(l,ev);return resumo(l)};
  const resumo=l=>({ok:true,id:l.id,versao:l.versao,status:l.status,etapa:l.etapa,participantes:l.participantes,atualizado_em:l.atualizado_em,excluida:!!l.excluida_em});
  const liga=id=>db.ligas[id]||erro('liga_nao_encontrada'),temp=id=>db.temporadas[id]||erro('temporada_nao_encontrada');
  const nova=(p,extra={})=>{
    const l={id:p.p_id,nome:norm(p.p_nome),data:p.p_data,participantes:p.p_dados.names.length,status:p.p_status||'preparacao',etapa:p.p_etapa||'cadastro',dados:p.p_dados,
      temporada_id:null,etapa_numero:null,visivel:false,versao:1,criado_em:agora(),atualizado_em:agora(),excluida_em:null,...extra};
    db.ligas[l.id]=l;versionar(l,p.p_motivo||'Criação da liga');eventos(l,[{tipo:'criada',descricao:p.p_motivo||'Liga criada'}]);return resumo(l);
  };
  const novoAtleta=(nome,situacao,extra={})=>{
    nome=norm(nome);if(Object.values(db.atletas).some(a=>a.nome.toLowerCase()===nome.toLowerCase()))erro('atleta_ja_existe');
    const a={id:novoId(),nome,apelido:null,situacao:situacao||'membro',observacoes:null,lesionado:false,versao:1,atualizado_em:agora(),...extra};db.atletas[a.id]=a;return a;
  };
  const rpc={
    meu_acesso:()=>({logado:true,admin:true,dono:false,status:'aprovado',nome:'modo de teste',permissoes:['ligas','placares','temporadas','atletas']}),
    registrar_visita:()=>({ok:true}),atletas_admins:()=>[],meus_avisos:()=>({itens:[],nao_lidos:0}),
    situacao_pagamentos:()=>({cobranca:false,inscritos:[],suplentes:[]}),premiacao_publica:()=>[],
    minha_situacao:p=>{const l=db.ligas[p.p_liga_id];return {atleta_id:db.verComo,inscrito:!!(db.verComo&&l&&(l.dados.ids||[]).includes(db.verComo)),cobranca:false,pagamento:null}},
    criar_liga:p=>db.ligas[p.p_id]?resumo(db.ligas[p.p_id]):nova(p),
    criar_etapa:p=>{
      if(temp(p.p_temporada_id).status!=='andamento')erro('temporada_fechada');
      if(Object.values(db.ligas).some(l=>l.temporada_id===p.p_temporada_id&&l.etapa_numero===p.p_numero&&!l.excluida_em))erro('etapa_ja_existe');
      return nova(p,{temporada_id:p.p_temporada_id,etapa_numero:p.p_numero});
    },
    salvar_liga:p=>{
      const l=liga(p.p_id);
      if(l.versao!==p.p_versao_esperada)return {ok:false,conflito:true,versao_servidor:l.versao,atualizado_em:l.atualizado_em};
      if(l.excluida_em)erro('liga_na_lixeira');
      if(l.status==='finalizada'&&p.p_dados&&JSON.stringify(p.p_dados)!==JSON.stringify(l.dados)&&!p.p_motivo)erro('motivo_obrigatorio');
      return mudar(l,{nome:p.p_nome?norm(p.p_nome):l.nome,data:p.p_data??l.data,dados:p.p_dados??l.dados,status:p.p_status??l.status,etapa:p.p_etapa??l.etapa,participantes:(p.p_dados??l.dados).names.length},p.p_motivo||'Alteração',p.p_eventos);
    },
    restaurar_versao:p=>{
      const l=liga(p.p_id);if(l.versao!==p.p_versao_esperada)return {ok:false,conflito:true,versao_servidor:l.versao,atualizado_em:l.atualizado_em};
      const v=db.ligas_versoes.find(x=>x.liga_id===l.id&&x.versao===p.p_versao)||erro('versao_nao_encontrada'),t='Restaurada a partir da versão '+p.p_versao;
      return mudar(l,{nome:v.nome,data:v.data,participantes:v.participantes,status:v.status,etapa:v.etapa,dados:copia(v.dados)},t,[{tipo:'restauracao',descricao:t}]);
    },
    mover_para_lixeira:p=>mudar(liga(p.p_id),{excluida_em:agora()},'Movida para a lixeira'),
    retirar_da_lixeira:p=>{
      const l=liga(p.p_id);
      if(l.temporada_id&&Object.values(db.ligas).some(x=>x!==l&&x.temporada_id===l.temporada_id&&x.etapa_numero===l.etapa_numero&&!x.excluida_em))erro('ligas_etapa_unica');
      return mudar(l,{excluida_em:null},'Retirada da lixeira');
    },
    definir_visibilidade:p=>{
      if(p.p_tipo==='temporada'){const t=temp(p.p_id);if(t.visivel!==p.p_visivel){t.visivel=p.p_visivel;t.versao++;t.atualizado_em=agora()}return {ok:true,id:t.id,visivel:t.visivel,versao:t.versao,atualizado_em:t.atualizado_em}}
      const l=liga(p.p_id),d=p.p_visivel?'Mostrada na consulta':'Escondida da consulta';
      if(l.visivel!==p.p_visivel)mudar(l,{visivel:p.p_visivel},d,[{tipo:'visibilidade',descricao:d}]);
      return {...resumo(l),visivel:l.visivel};
    },
    criar_temporada:p=>{const t=db.temporadas[p.p_id]||(db.temporadas[p.p_id]={id:p.p_id,nome:norm(p.p_nome),inicio:p.p_inicio,status:'andamento',regras:p.p_regras,dados:p.p_dados||{},classificacao:null,visivel:false,versao:1,criado_em:agora(),atualizado_em:agora()});return {ok:true,...t}},
    salvar_temporada:p=>{
      const t=temp(p.p_id);if(t.versao!==p.p_versao_esperada)return {ok:false,conflito:true,versao_servidor:t.versao};
      for(const k of ['nome','inicio','regras','dados','status'])if(p['p_'+k]!=null){if(k==='status'&&p.p_status==='andamento')t.classificacao=null;t[k]=p['p_'+k]}
      t.versao++;t.atualizado_em=agora();return {ok:true,...t};
    },
    gravar_classificacao_temporada:p=>{const t=temp(p.p_id);t.status='encerrada';t.classificacao=p.p_classificacao;t.versao++;t.atualizado_em=agora();return {ok:true}},
    salvar_atleta:p=>{
      const a=p.p_id&&db.atletas[p.p_id];
      if(!a)return {ok:true,...novoAtleta(p.p_nome,p.p_situacao,{observacoes:p.p_observacoes||null,lesionado:!!p.p_lesionado})};
      if(a.versao!==p.p_versao_esperada)return {ok:false,conflito:true,versao_servidor:a.versao};
      if(Object.values(db.atletas).some(x=>x!==a&&x.nome.toLowerCase()===norm(p.p_nome).toLowerCase()))erro('atleta_ja_existe');
      Object.assign(a,{nome:norm(p.p_nome),apelido:p.p_apelido||null,situacao:p.p_situacao||a.situacao,observacoes:p.p_observacoes||null,lesionado:p.p_lesionado==null?a.lesionado:!!p.p_lesionado,versao:a.versao+1,atualizado_em:agora()});
      return {ok:true,...a};
    },
    garantir_atletas:p=>p.p_nomes.map(n=>{n=norm(n);return n?Object.values(db.atletas).find(a=>a.nome.toLowerCase()===n.toLowerCase())||novoAtleta(n,p.p_situacao):null}),
    salvar_regulamento:p=>{
      const r=db.regulamentos[p.p_temporada_id]||{};if(p.p_pdf_base64)erro('nao_no_teste');
      if(p.p_texto!=null)r.texto=p.p_texto.trim()?p.p_texto:null;r.atualizado_em=agora();db.regulamentos[p.p_temporada_id]=r;return rpc.obter_regulamento(p);
    },
    obter_regulamento:p=>{const r=db.regulamentos[p.p_temporada_id];return r&&r.texto?{texto:r.texto,tem_pdf:false,pdf_nome:null,atualizado_em:r.atualizado_em,pdf:null}:null},
    temporadas_encerradas:()=>Object.values(db.temporadas).filter(t=>t.status==='encerrada'&&t.visivel&&t.classificacao).sort((a,b)=>String(b.inicio).localeCompare(String(a.inicio))).map(t=>({id:t.id,nome:t.nome,inicio:t.inicio,classificacao:t.classificacao})),
    consulta_publica:()=>{ // mesmo recorte do servidor: só o que está visível
      const ts=Object.values(db.temporadas).filter(t=>t.visivel&&['andamento','encerrada'].includes(t.status)).sort((a,b)=>String(b.inicio).localeCompare(String(a.inicio))),vis=new Set(ts.map(t=>t.id));
      const linha=l=>({id:l.id,nome:l.nome,data:l.data,status:l.status,etapa:l.etapa,temporada_id:l.temporada_id,etapa_numero:l.etapa_numero,participantes:l.participantes,versao:l.versao,atualizado_em:l.atualizado_em,excluida_em:null,dados:l.dados});
      const ls=Object.values(db.ligas).filter(l=>l.visivel&&!l.excluida_em),etapas=ls.filter(l=>vis.has(l.temporada_id)).sort((a,b)=>a.etapa_numero-b.etapa_numero).map(linha);
      const ids=new Set(etapas.flatMap(l=>[...(l.dados.ids||[]),...(l.dados.subs||[]).concat(l.dados.gsubs||[]).map(s=>s&&s.atleta&&s.atleta.id)]));
      const temporadas=ts.map(t=>({id:t.id,nome:t.nome,inicio:t.inicio,status:t.status,regras:t.regras,dados:{ajustes:((t.dados||{}).ajustes||[]).map(x=>({id:x.id,atleta_id:x.atleta_id,etapa:x.etapa,pontos:x.pontos,motivo:x.motivo})),datas:(t.dados||{}).datas||{},desempates:(t.dados||{}).desempates||[],desempates_geral:(t.dados||{}).desempates_geral||[]}}));
      temporadas.forEach(t=>t.dados.ajustes.forEach(x=>ids.add(x.atleta_id)));
      return {temporadas,etapas,relampagos:ls.filter(l=>!l.temporada_id&&l.status!=='arquivada').sort((a,b)=>String(b.data).localeCompare(String(a.data))).slice(0,30).map(linha),
        atletas:Object.values(db.atletas).filter(a=>ids.has(a.id)||a.situacao!=='inativo').sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')).map(a=>({id:a.id,nome:a.nome,situacao:a.situacao,lesionado:!!a.lesionado}))};
    }
  };
  const tabela=nome=>{
    let filtros=[],ordens=[],cols='*',um=false,max=0;
    const f=op=>(k,v)=>{filtros.push(r=>op(r[k]??null,v));return b};
    const b={select(c){cols=c||'*';return b},order(k,o={}){ordens.push([k,o.ascending===false?-1:1]);return b},limit(n){max=n;return b},single(){um=true;return b},
      eq:f((x,v)=>x===v),neq:f((x,v)=>x!==v),lt:f((x,v)=>x<v),lte:f((x,v)=>x<=v),in:f((x,v)=>v.includes(x)),
      then(ok,ko){
        const t=db[nome];if(!t)return Promise.resolve({data:null,error:{message:'nao_no_teste'}}).then(ok,ko);
        let r=(Array.isArray(t)?t:Object.values(t)).filter(x=>filtros.every(g=>g(x)));
        r=r.slice().sort((x,y)=>{for(const [k,s] of ordens){const p=x[k]??'',q=y[k]??'',c=typeof p==='number'&&typeof q==='number'?p-q:String(p).localeCompare(String(q),'pt-BR');if(c)return c*s}return 0});
        if(max)r=r.slice(0,max);
        r=copia(r).map(x=>cols.includes('ids:dados->ids')?{...x,ids:x.dados&&x.dados.ids||null}:x);
        return Promise.resolve(um?(r[0]?{data:r[0],error:null}:{data:null,error:{message:'PGRST116'}}):{data:r,error:null}).then(ok,ko);
      }};
    return b;
  };
  window.testeVerComo=id=>{db.verComo=id||null;guardar()};
  window.testeQuem=()=>db.verComo;
  return {
    auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}}),signOut:async()=>({error:null})},
    from:tabela,
    rpc:async(n,p={})=>{
      if(!Object.hasOwn(rpc,n))return {data:null,error:{message:'nao_no_teste'}};
      const antes=JSON.stringify(db);
      try{const r=copia(rpc[n](copia(p)));if(JSON.stringify(db)!==antes)guardar();return {data:r,error:null}}
      catch(e){db=JSON.parse(antes);return {data:null,error:{message:e&&e.message||String(e)}}}
    }
  };
}

/* ---------- Faixa e atalhos ---------- */
function faixaTeste(){
  const el=$('faixa-teste');if(!el)return;
  let bt='';
  if(view==='liga'&&S&&L&&L.status!=='arquivada'){
    if(S.status==='draft'&&S.names.some(n=>!n.trim()))bt='<button onclick="testeAtletas()">Preencher atletas</button>';
    else if(S.status==='drawn'&&!complete())bt='<button onclick="testePlacares()">Preencher placares</button>';
    else if(S.status==='drawn'&&!chavePronta())bt='<button onclick="testeEmpates()">Resolver empates</button>';
    else if(S.status==='drawn'&&!['q1','q2','q3','q4','s1','s2','f','t'].every(k=>valid(S.finals[k])))bt='<button onclick="testeMata()">Preencher mata-mata</button>';
  }
  el.innerHTML=`<div class="faixa-teste"><div>🧪 MODO DE TESTE<small>Nada aqui é real</small></div><div class="row">${bt}<button onclick="sairTeste()">Sair</button></div></div>`;
}
function atalhosTeste(){
  const ops=atletas.filter(a=>a.situacao!=='inativo').slice().sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')),q=testeQuem();
  return `<section class="atalhos-teste"><h2>Atalhos do teste</h2><p class="muted" style="margin-top:6px">Dentro da liga, a faixa laranja tem os botões para preencher atletas e placares. Finanças, contas e notificações não entram no teste.</p>
   <label style="display:block;margin-top:10px">Ver a consulta como<select id="testeQuem" onchange="testeVerComo(this.value)"><option value="">— escolher atleta —</option>${ops.map(a=>`<option value="${a.id}"${a.id===q?' selected':''}>${esc(a.nome)}</option>`).join('')}</select></label>
   <div class="panel-actions"><button class="secondary" onclick="pAtleta=null;abrirConsulta()">Ver como atleta</button><button class="danger" onclick="apagarTeste()">🗑 Apagar o teste</button></div></section>`;
}
const testeSorte=n=>Math.floor(Math.random()*n);
const testePlacar=()=>{const p=[[6,testeSorte(5)],[6,testeSorte(5)],[7,5],[7,6]][testeSorte(4)];return testeSorte(2)?p:[p[1],p[0]]};
// completa as vagas vazias com atletas do cadastro; se faltar gente, cria "Atleta de teste"
async function testeAtletas(){
  if(S.status!=='draft')return;
  const usados=new Set(S.ids.filter(Boolean)),livres=atletas.filter(a=>a.situacao!=='inativo'&&!a.lesionado&&!usados.has(a.id)).map(a=>[a.situacao==='membro'?0:1,Math.random(),a]).sort((x,y)=>x[0]-y[0]||x[1]-y[1]).map(x=>x[2]);
  const vagas=S.names.map((n,i)=>n.trim()?-1:i).filter(i=>i>=0),faltam=vagas.length-livres.length;
  if(faltam>0){
    const nomes=new Set(atletas.map(a=>a.nome.toLowerCase())),novos=[];for(let k=1;novos.length<faltam;k++){const n='Atleta de teste '+String(k).padStart(2,'0');if(!nomes.has(n.toLowerCase()))novos.push(n)}
    const {data,error}=await sb.rpc('garantir_atletas',{p_nomes:novos});if(error)return alert(traduzErro(error));
    data.forEach(atualizarAtletaLocal);livres.push(...data);
  }
  vagas.forEach((i,k)=>{S.names[i]=livres[k].nome;S.ids[i]=livres[k].id});
  persist([{tipo:'atletas',descricao:'Teste: '+vagas.length+' atletas preenchidos'}]);render();
}
function testePlacares(){
  if(S.status!=='drawn')return;
  let n=0;
  for(const g of groupIndexes())for(const m of games(g))if(!valid(S.scores[m.id])){S.scores[m.id]=testePlacar();n++}
  delete S.breaks;persist([{tipo:'placar',descricao:'Teste: '+n+' placares dos grupos preenchidos'}]);render();
}
// define no sorteio os empates que ainda pedem decisão (grupos primeiro, depois os rankings gerais)
function testeEmpates(){
  if(S.status!=='drawn'||!complete())return;
  S.breaks=S.breaks||{};
  const resolver=(sc,list,lim)=>blocks(list).forEach(b=>{if(b.length>1&&list.indexOf(b[0])<lim&&order(sc,b).length<b.length-1)S.breaks[key(sc,b)]=b.map(x=>[Math.random(),x.i]).sort((x,y)=>x[0]-y[0]).map(x=>x[1])});
  groupIndexes().forEach(g=>{const r=rank(g);resolver('g'+g,r,r.length)});
  const c=FORMATS[capacity()].counts;listsGeneral().forEach((l,k)=>{if(c[k])resolver('r'+k,l,c[k])});
  persist([{tipo:'desempate',descricao:'Teste: empates resolvidos no sorteio'}]);render();
}
function testeMata(){
  for(const id of ['q1','q2','q3','q4','s1','s2','f','t']){
    if(valid(S.finals[id]))continue;
    const c=chavePronta();if(!c)return;
    if(c.aguardando.some(x=>x.id===id)){const e=sortearDuplas(id);if(e)return alert(e)}
    aplicarPlacar(id,'finals',testePlacar());
  }
  render();
}
