// Testes do núcleo da versão HTML (criptografia, dados, API local) em Node, sem navegador.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { nucleo } = require('../lib/montar');

const RAIZ = path.join(__dirname, '..', '..');
const req = (m) => require(path.join(RAIZ, 'node_modules', m));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let pdfjs;
async function carregar() {
  pdfjs = pdfjs || await import(path.join(RAIZ, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs'));
  const mammoth = req('mammoth');
  const mammothShim = { extractRawText: ({ arrayBuffer }) => mammoth.extractRawText({ buffer: Buffer.from(arrayBuffer) }) };
  const fn = new Function('FIRMA', 'PDFLib', 'fflate', 'pdfjsLib', 'mammoth', nucleo() + '\nreturn { Cofre, Dados, Contas, Docs, IA, LocalAPI, Arq, criarBackendLocal, Modelos, Minutas, jsonTolerante };');
  return fn({ nome: 'Escritório Teste', assistenteNome: 'Assistente Jurídico' }, req('pdf-lib'), req('fflate'), pdfjs, mammothShim);
}
async function ambiente({ backend, master, meta, uid = 'u1', nome = 'Dra. Ana' } = {}) {
  const M = await carregar();
  const b = backend || M.criarBackendLocal({ memoria: true });
  if (!backend) await b.iniciar();
  let m = master;
  if (!m) { const c = await M.Cofre.criar('SenhaDeTeste123', 1000); m = c.master; meta = c.meta; }
  await M.Dados.abrir(m, b, uid);
  M.LocalAPI.definirUsuario({ id: uid, nome, papel: 'admin' });
  b.salvos = []; b.salvar = async (n, d) => { b.salvos.push({ nome: n, dados: d }); };
  const call = async (metodo, url, corpo) => { try { return { status: 200, data: await M.LocalAPI.handle(metodo, url, corpo) }; } catch (e) { return { status: e.status || 500, data: { erro: e.message } }; } };
  return { M, b, master: m, meta, call };
}
const arquivo = (nome, conteudo, tipo = 'text/plain') => new File([conteudo], nome, { type: tipo });
async function enviar(call, nome, conteudo, extra = {}, tipo) {
  const fd = new FormData(); fd.append('arquivos', arquivo(nome, conteudo, tipo));
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return call('POST', '/documentos', fd);
}

test('cofre: senha certa abre, errada não; troca de senha mantém a chave; verificador da chave salva', async () => {
  const { Cofre } = await carregar();
  const { master, meta } = await Cofre.criar('FraseLongaSegura2026', 1000);
  assert.ok(await Cofre.abrir(meta, 'FraseLongaSegura2026')); assert.equal(await Cofre.abrir(meta, 'senha-errada-123'), null);
  const c = await Cofre.campo(master, { nome: 'Maria' }); assert.ok(!c.includes('Maria'));
  assert.deepEqual(await Cofre.lerCampo(await Cofre.abrir(meta, 'FraseLongaSegura2026'), c), { nome: 'Maria' });
  const meta2 = await Cofre.trocarSenha(master, 'OutraFraseNova9999', 1000);
  assert.equal(await Cofre.abrir(meta2, 'FraseLongaSegura2026'), null); const m2 = await Cofre.abrir(meta2, 'OutraFraseNova9999');
  assert.deepEqual(await Cofre.lerCampo(m2, c), { nome: 'Maria' }, 'a chave mestra é a mesma: dados antigos continuam abrindo');
  assert.ok(await Cofre.abrirComChaveSalva(meta, await Cofre.exportar(master))); assert.equal(await Cofre.abrirComChaveSalva(meta, Cofre.b64(new Uint8Array(32))), null);
  assert.ok(Cofre.avaliarSenha('curta1')); assert.ok(Cofre.avaliarSenha('somenteletrasaqui')); assert.equal(Cofre.avaliarSenha('Frase longa 2026 ok'), null);
});

test('o armazenamento só guarda texto cifrado (nada legível), e os dados voltam ao reabrir com a senha', async () => {
  const { call, b, M, master, meta } = await ambiente();
  const id = (await call('POST', '/clientes', { nome: 'Maria da Silva Sigilosa', documento: '123.456.789-00', telefone: '(54) 9999-1111' })).data.id;
  await call('POST', '/atendimentos', { cliente_id: id, data_hora: '2026-11-05T10:00', assunto: 'Assunto confidencial XYZ', resumo: 'Relato reservado do cliente' });
  await enviar(call, 'contrato.txt', 'CONTRATO SECRETO de locação entre as partes', { cliente_id: id });
  const bruto = JSON.stringify([await b.listar('clientes'), await b.listar('atendimentos'), await b.listar('documentos'), await b.listar('textos')]);
  for (const segredo of ['Maria da Silva', 'Sigilosa', '123.456.789', 'confidencial', 'reservado', 'CONTRATO SECRETO']) assert.ok(!bruto.includes(segredo), `não pode aparecer em claro: ${segredo}`);
  const arqs = await b.listar('documentos'); const idAsset = await M.Cofre.lerCampo(master, arqs[0].data.asset_id);
  assert.ok(!(await b.lerArquivo(idAsset)).includes('CONTRATO'), 'o arquivo guardado também está cifrado');
  // outro aparelho (mesmo armazenamento, mesma chave) lê tudo; chave errada não lê
  const outro = await ambiente({ backend: b, master, meta, uid: 'u2', nome: 'Bia' });
  assert.equal((await outro.call('GET', '/clientes')).data[0].nome, 'Maria da Silva Sigilosa');
  const errada = (await M.Cofre.criar('OutraSenhaQualquer1', 1000)).master;
  const intruso = await ambiente({ backend: b, master: errada, uid: 'u3' });
  assert.ok(!JSON.stringify((await intruso.call('GET', '/clientes')).data).includes('Maria'), 'chave errada não decifra nada');
});

test('cadastros: cliente, caso, atendimento, painel, busca e validações', async () => {
  const { call } = await ambiente();
  const c = (await call('POST', '/clientes', { nome: 'João Pereira', documento: '987.654.321-00', email: 'j@x.com' })).data.id;
  assert.equal((await call('POST', '/clientes', { nome: '' })).status, 400);
  const p = (await call('POST', '/processos', { cliente_id: c, titulo: 'Ação de cobrança', numero: '5009999-11.2026.8.21.0001', area: 'Cível', valor_causa: 5000 })).data.id;
  const at = (await call('POST', '/atendimentos', { cliente_id: c, processo_id: p, data_hora: '2026-11-05T09:00', assunto: 'Consulta', prazo: '2026-11-10' })).data.id;
  const outro = (await call('POST', '/clientes', { nome: 'Outro' })).data.id;
  assert.equal((await call('POST', '/atendimentos', { cliente_id: outro, processo_id: p, data_hora: '2026-11-05T09:00', assunto: 'x' })).status, 400, 'caso de outro cliente');
  const painel = (await call('GET', '/painel')).data;
  assert.equal(painel.prazos.length, 1); assert.equal(painel.totais.clientes, 2); assert.equal(painel.totais.processos, 1);
  assert.equal((await call('GET', '/busca?q=cobranca')).data.processos.length, 1, 'busca ignora acentos');
  assert.equal((await call('GET', '/clientes?q=pereira')).data[0].n_processos, 1);
  const det = (await call('GET', `/clientes/${c}`)).data; assert.equal(det.atendimentos.length, 1); assert.equal(det.versao, 1);
  assert.equal((await call('POST', `/atendimentos/${at}/concluir`, { concluido: true })).status, 200);
  assert.equal((await call('GET', '/painel')).data.prazos.length, 0);
});

test('edição simultânea: duas pessoas, aviso 409, nada é sobrescrito e as mudanças aparecem ao vivo no outro aparelho', async () => {
  const A = await ambiente();
  const B = await ambiente({ backend: A.b, master: A.master, meta: A.meta, uid: 'u2', nome: 'Bia' });
  const id = (await A.call('POST', '/clientes', { nome: 'Concorrência', telefone: '111', email: 'a@a.com' })).data.id;
  await new Promise((r) => setTimeout(r, 30));                                   // o aparelho B recebe pelo "tempo real"
  const formA = (await A.call('GET', `/clientes/${id}`)).data, formB = (await B.call('GET', `/clientes/${id}`)).data;
  assert.equal(formB.nome, 'Concorrência', 'B viu o que A criou');
  assert.equal((await A.call('PUT', `/clientes/${id}`, { ...formA, telefone: '999' })).status, 200);
  const rB = await B.call('PUT', `/clientes/${id}`, { ...formB, email: 'novo@b.com' });
  assert.equal(rB.status, 409); assert.match(rB.data.erro, /alterado por outra pessoa/);
  await new Promise((r) => setTimeout(r, 30));
  const atual = (await B.call('GET', `/clientes/${id}`)).data;
  assert.deepEqual([atual.telefone, atual.email, atual.versao], ['999', 'a@a.com', 2]);
  assert.equal((await B.call('PUT', `/clientes/${id}`, { ...atual, email: 'novo@b.com' })).status, 200);
  await new Promise((r) => setTimeout(r, 30));
  const fim = (await A.call('GET', `/clientes/${id}`)).data; assert.deepEqual([fim.telefone, fim.email, fim.versao], ['999', 'novo@b.com', 3]);
  const at = (await A.call('POST', '/atendimentos', { cliente_id: id, data_hora: '2026-11-05T10:00', assunto: 'X', prazo: '2026-12-01' })).data.id;
  const f1 = (await A.call('GET', `/atendimentos/${at}`)).data; await A.call('POST', `/atendimentos/${at}/concluir`, { concluido: true });
  assert.equal((await A.call('PUT', `/atendimentos/${at}`, { ...f1, resumo: 'x' })).status, 409);
});

test('documentos: envio cifrado, busca no texto, download idêntico, ZIP, escaneamento, exclusão', async () => {
  const { call, M, b } = await ambiente();
  const cli = (await call('POST', '/clientes', { nome: 'Doc Cliente' })).data.id;
  const r = await enviar(call, 'contrato.txt', 'CONTRATO DE LOCAÇÃO\nLocador: João. Locatário: Maria.', { cliente_id: cli, categoria: 'contrato' });
  assert.equal(r.status, 200); const id = r.data.ids[0];
  assert.equal((await call('GET', '/documentos?q=Locatário')).data.length, 1, 'busca dentro do texto');
  assert.equal((await call('GET', '/documentos?q=locatario')).data.length, 1, 'sem acento também');
  const { u8 } = await M.LocalAPI.bytesDoc(id); assert.equal(new TextDecoder().decode(u8), 'CONTRATO DE LOCAÇÃO\nLocador: João. Locatário: Maria.');
  assert.equal((await enviar(call, 'x.exe', 'zzz')).status, 400, 'tipo proibido');
  assert.equal((await call('POST', '/documentos', new FormData())).status, 400);
  // escanear: fotos viram um só PDF
  const fd = new FormData(); fd.append('arquivos', arquivo('p1.png', PNG, 'image/png')); fd.append('arquivos', arquivo('p2.png', PNG, 'image/png'));
  fd.append('juntar_pdf', '1'); fd.append('titulo', 'RG escaneado'); fd.append('cliente_id', cli);
  const sc = await call('POST', '/documentos', fd); assert.equal(sc.status, 200);
  const pdf = await M.Docs.carregarPdf((await M.LocalAPI.bytesDoc(sc.data.ids[0])).u8); assert.equal(pdf.getPageCount(), 2);
  assert.equal((await call('GET', '/documentos')).data.find((d) => d.id === sc.data.ids[0]).origem, 'scanner');
  // ZIP
  const z = await M.LocalAPI.blob('/documentos/zip', { ids: [id, sc.data.ids[0]] });
  const arq = req('fflate').unzipSync(new Uint8Array(await z.arrayBuffer())); assert.deepEqual(Object.keys(arq).sort(), ['RG escaneado.pdf', 'contrato.txt']);
  await assert.rejects(() => M.LocalAPI.blob('/documentos/zip', { ids: [] }));
  // download passa pela entrega da plataforma (ZIP para extensões não permitidas)
  await M.LocalAPI.baixarDoc(id); assert.equal(b.salvos[0].nome, 'contrato.txt');
  // exclusão limpa tudo
  assert.equal((await call('DELETE', `/documentos/${id}`)).status, 200); assert.equal((await call('GET', '/documentos')).data.some((d) => d.id === id), false);
});

test('pastas, observações e pendências (modelos, conferir, lote)', async () => {
  const { call } = await ambiente();
  const c1 = (await call('POST', '/clientes', { nome: 'Pastas Um' })).data.id, c2 = (await call('POST', '/clientes', { nome: 'Pastas Dois' })).data.id;
  const raiz = (await call('POST', '/pastas', { nome: 'Contratos', cliente_id: c1 })).data.id;
  const sub = (await call('POST', '/pastas', { nome: '2026', cliente_id: c1, parent_id: raiz })).data.id;
  assert.equal((await call('POST', '/pastas', { nome: 'contratos', cliente_id: c1 })).status, 400);
  assert.equal((await call('POST', '/pastas', { nome: 'x', cliente_id: c2, parent_id: raiz })).status, 400);
  assert.equal((await call('PUT', `/pastas/${raiz}`, { nome: 'Contratos', parent_id: sub })).status, 400, 'sem ciclos');
  const geral = (await call('POST', '/pastas', { nome: 'Modelos' })).data.id;
  assert.deepEqual((await call('GET', '/pastas?geral=1')).data.map((p) => p.nome), ['Modelos']);
  const d = (await enviar(call, 'c.txt', 'contrato x', { pasta_id: sub })).data.ids[0];
  assert.equal((await call('GET', `/documentos?pasta_id=${sub}`)).data[0].cliente_id, c1, 'pasta do cliente vincula o cliente');
  assert.equal((await call('POST', '/pastas/mover-docs', { ids: [d], pasta_id: geral })).status, 400);
  assert.equal((await call('POST', '/pastas/padrao', { cliente_id: c2 })).data.criadas, 6); assert.equal((await call('POST', '/pastas/padrao', { cliente_id: c2 })).data.criadas, 0);
  assert.equal((await call('DELETE', `/pastas/${raiz}`)).status, 200);
  assert.equal((await call('GET', '/documentos')).data.find((x) => x.id === d).pasta_id, null, 'documento preservado, sem pasta');
  // observações
  const n = (await call('POST', '/notas', { entidade: 'cliente', entidade_id: c1, texto: 'Prefere à tarde' })).data.id;
  await call('POST', '/notas', { entidade: 'cliente', entidade_id: c1, texto: 'Honorários em 3x', fixada: true });
  const notas = (await call('GET', `/notas?entidade=cliente&id=${c1}`)).data; assert.equal(notas[0].texto, 'Honorários em 3x');
  assert.equal((await call('POST', '/notas', { entidade: 'cliente', entidade_id: 999, texto: 'x' })).status, 404); assert.equal((await call('DELETE', `/notas/${n}`)).status, 200);
  // pendências
  const cl = (await call('POST', '/clientes', { nome: 'Checklist' })).data.id;
  assert.equal((await call('POST', '/pendencias/modelo', { cliente_id: cl, modelo: 'basico' })).data.criados, 7);
  assert.equal((await call('POST', '/pendencias/modelo', { cliente_id: cl, modelo: 'basico' })).data.criados, 0, 'não duplica');
  for (const [nome, titulo, cat] of [['a.txt', 'RG — Checklist', 'identificacao'], ['b.txt', 'Conta de energia (comprovante de residência)', 'comprovante'], ['c.txt', 'Foto da fachada', 'prova']]) {
    const id = (await enviar(call, nome, titulo, { cliente_id: cl, categoria: cat, titulo })).data.ids[0]; assert.ok(id);
  }
  const conf = (await call('POST', '/pendencias/conferir', { cliente_id: cl })).data;
  assert.deepEqual(conf.propostas.map((x) => x.pendencia).sort(), ['Comprovante de residência', 'RG ou CNH']);
  await call('POST', '/pendencias/lote', { itens: conf.propostas.map((x) => ({ id: x.pendencia_id, status: 'ok', documento_id: x.documento_id })) });
  const todas = (await call('GET', `/pendencias?cliente_id=${cl}`)).data;
  assert.equal(todas.filter((x) => x.status === 'ok').length, 2); assert.ok(todas.find((x) => x.titulo === 'RG ou CNH').documento);
  assert.equal((await call('GET', '/painel')).data.pendencias.abertas, 5);
});

test('organizar com IA: vínculo por CPF/processo/nome, sem enviar a lista de clientes; separar PDF; lacunas', async () => {
  const { call, M, b } = await ambiente();
  const cli = (await call('POST', '/clientes', { nome: 'Maria da Silva', documento: '123.456.789-00' })).data.id;
  await call('POST', '/clientes', { nome: 'Zé Reservado Sigiloso', documento: '999.888.777-66' });
  const p2 = (await call('POST', '/processos', { cliente_id: cli, titulo: 'Execução', numero: '5001234-56.2026.8.21.0001' })).data.id;
  const seg = (o) => ({ pagina_inicial: 1, pagina_final: 1, categoria: 'outros', titulo: 'Doc', resumo: 'r', partes: [], ...o });
  let ultimo = null, resposta = { documentos: [] };
  b.iaSimulada = async (entrada, opcoes) => { ultimo = { entrada, opcoes }; return { text: JSON.stringify(resposta), truncated: false }; };
  const id = (await enviar(call, 'scan001.txt', 'PROCURAÇÃO\nOutorgante: Maria da Silva, CPF 123.456.789-00')).data.ids[0];
  resposta = { documentos: [seg({ categoria: 'procuracao', titulo: 'Procuração — Maria', data_documento: '2026-03-12', tags: ['locação'], partes: [{ nome: 'Maria da Silva', documento: '123.456.789-00' }] })] };
  const r = (await call('POST', `/documentos/${id}/organizar`)).data;
  assert.equal(r.segmentos[0].vinculo.cliente_id, cli); assert.equal(r.segmentos[0].vinculo.confianca, 'alta');
  assert.ok(String(ultimo.entrada).includes('PROCURAÇÃO') && !String(ultimo.entrada).includes('Zé Reservado') && !String(ultimo.entrada).includes('999.888'), 'a lista de clientes não vai para a IA');
  resposta = { documentos: [seg({ categoria: 'decisao', numero_processo: '50012345620268210001' })] };
  const v = (await call('POST', `/documentos/${id}/organizar`)).data.segmentos[0].vinculo; assert.equal(v.processo_id, p2); assert.equal(v.confianca, 'alta');
  resposta = { documentos: [seg({ partes: [{ nome: 'MARIA DA SILVA' }] })] };
  assert.equal((await call('POST', `/documentos/${id}/organizar`)).data.segmentos[0].vinculo.confianca, 'media');
  const ap = await call('POST', `/documentos/${id}/organizar/aplicar`, { segmentos: [{ titulo: 'Procuração — Maria', categoria: 'procuracao', cliente_id: cli, processo_id: p2, resumo: 'Outorga poderes', data_documento: '2026-03-12', tags: ['locação', 'despejo'] }] });
  assert.equal(ap.status, 200);
  const d = (await call('GET', '/documentos?q=outorga')).data.find((x) => x.id === id);
  assert.deepEqual([d.titulo, d.categoria, d.cliente_id, d.processo_id, d.tags, d.ia_status], ['Procuração — Maria', 'procuracao', cli, p2, 'locação, despejo', 'aplicado']);
  await call('POST', '/pastas/padrao', { cliente_id: cli });
  // PDF com 3 páginas de texto: a IA só devolve as páginas 1 e 3 -> a 2 vira "não identificada"
  const PDFLib = req('pdf-lib'), src = await PDFLib.PDFDocument.create(), fonte = await src.embedFont(PDFLib.StandardFonts.Helvetica);
  ['CARTEIRA DE IDENTIDADE Maria da Silva CPF 123.456.789-00 registro geral expedido pela SSP', 'CADASTRO DE PESSOA FISICA CPF Maria da Silva situacao cadastral regular receita federal', 'COMPROVANTE DE RESIDENCIA conta de energia titular Maria da Silva endereco Rua das Flores 100'].forEach((t) => src.addPage([600, 400]).drawText(t, { x: 20, y: 300, size: 9, font: fonte }));
  const pdfId = (await enviar(call, 'tudo.pdf', Buffer.from(await src.save()), {}, 'application/pdf')).data.ids[0];
  resposta = { documentos: [seg({ pagina_inicial: 1, pagina_final: 1, categoria: 'identificacao', titulo: 'RG — Maria' }), seg({ pagina_inicial: 3, pagina_final: 3, categoria: 'comprovante', titulo: 'Comprovante — Maria' })] };
  const s = (await call('POST', `/documentos/${pdfId}/organizar`)).data;
  assert.deepEqual(s.segmentos.map((x) => [x.pagina_inicial, x.pagina_final]), [[1, 1], [2, 2], [3, 3]]); assert.match(s.segmentos[1].titulo, /não identificada/);
  assert.ok(String(ultimo.entrada).includes('=== Página 3 ==='), 'a IA recebe o texto com marcadores de página');
  const sep = await call('POST', `/documentos/${pdfId}/organizar/aplicar`, { remover_original: true, segmentos: [
    { pagina_inicial: 1, pagina_final: 2, titulo: 'RG e CPF — Maria', categoria: 'identificacao', cliente_id: cli }, { pagina_inicial: 3, pagina_final: 3, titulo: 'Comprovante', categoria: 'comprovante', cliente_id: cli }] });
  assert.equal(sep.status, 200); assert.equal(sep.data.removido, true);
  assert.equal((await M.Docs.carregarPdf((await M.LocalAPI.bytesDoc(sep.data.ids[0])).u8)).getPageCount(), 2);
  const lista = (await call('GET', '/documentos')).data;
  assert.equal(lista.find((x) => x.id === sep.data.ids[0]).pasta, 'Identificação', 'foi para a pasta do tipo'); assert.equal(lista.some((x) => x.id === pdfId), false, 'original removido');
  assert.equal((await call('POST', `/documentos/${id}/organizar/aplicar`, { segmentos: [{ pagina_inicial: 1, pagina_final: 2, titulo: 'A' }, { pagina_inicial: 2, pagina_final: 3, titulo: 'B' }] })).status, 400, 'só PDF separa');
});

test('assistente: contexto do caso e documento chegam à IA, conversa é guardada e cortada quando cresce; Word gerado é válido', async () => {
  const { call, M, b } = await ambiente();
  const cli = (await call('POST', '/clientes', { nome: 'Cliente IA', documento: '111.222.333-44' })).data.id;
  const proc = (await call('POST', '/processos', { cliente_id: cli, titulo: 'Ação de despejo', area: 'Cível' })).data.id;
  await call('POST', '/atendimentos', { cliente_id: cli, processo_id: proc, data_hora: '2026-11-05T10:00', assunto: 'Consulta inicial', resumo: 'atraso de aluguel de três meses' });
  const doc = (await enviar(call, 'contrato.txt', 'CONTRATO DE LOCAÇÃO valor R$ 1.500,00', { cliente_id: cli })).data.ids[0];
  let visto = null; b.iaSimulada = async (entrada, opcoes) => { visto = { entrada, opcoes }; opcoes.onText && opcoes.onText({ text: '## Resumo\nOk', delta: '## Resumo\nOk' }); return { text: '## Resumo\nContrato de **locação**. [PREENCHER: valor]', truncated: false }; };
  const conv = (await call('POST', '/ia/conversas', { cliente_id: cli, processo_id: proc, documentos_ids: [doc] })).data.id;
  const parcial = []; const r = await M.LocalAPI.enviarMensagem(conv, 'Resuma o contrato', { onText: (u) => parcial.push(u.text) });
  assert.match(r.texto, /locação/); assert.ok(parcial.length >= 1);
  const turnos = visto.entrada; assert.equal(turnos[0].role, 'user'); assert.equal(turnos[turnos.length - 1].role, 'user');
  const tudo = turnos.map((t) => t.content).join('\n');
  for (const trecho of ['Cliente IA', 'Ação de despejo', 'atraso de aluguel', 'CONTRATO DE LOCAÇÃO', 'Resuma o contrato', 'Regras de ouro']) assert.ok(tudo.includes(trecho), `a IA deve receber: ${trecho}`);
  assert.equal(visto.opcoes.cache, false);
  const hist = (await call('GET', `/ia/conversas/${conv}`)).data; assert.equal(hist.mensagens.length, 2); assert.equal(hist.titulo, 'Resuma o contrato'); assert.equal(hist.documentos[0].id, doc);
  // conversa longa: o histórico antigo é descartado para caber no limite de cada registro
  b.iaSimulada = async () => ({ text: 'x'.repeat(30000), truncated: false });
  for (let i = 0; i < 6; i++) await M.LocalAPI.enviarMensagem(conv, 'pergunta ' + i, {});
  const longa = (await call('GET', `/ia/conversas/${conv}`)).data; assert.ok(JSON.stringify(longa.mensagens).length <= 130000, 'cabe no limite do registro'); assert.equal(longa.mensagens.at(-1).conteudo.length, 30000);
  // interrupção guarda a resposta parcial
  b.iaSimulada = async () => { const e = new Error('c'); e.code = 'cancelled'; e.text = 'parte da resposta'; throw e; };
  await assert.rejects(() => M.LocalAPI.enviarMensagem(conv, 'interrompe', {}), (e) => e.code === 'cancelled');
  assert.match((await call('GET', `/ia/conversas/${conv}`)).data.mensagens.at(-1).conteudo, /parte da resposta[\s\S]*interrompida/);
  // Word
  const docx = await M.LocalAPI.blob('/ia/exportar-docx', { texto: '# PETIÇÃO\n\nTexto com **negrito** e [PREENCHER: valor].\n\n- item um\n- item dois\n\n1. primeiro\n\n> citação' });
  const zip = req('fflate').unzipSync(new Uint8Array(await docx.arrayBuffer())); assert.ok(zip['word/document.xml'] && zip['[Content_Types].xml']);
  const texto = (await req('mammoth').extractRawText({ buffer: Buffer.from(await docx.arrayBuffer()) })).value; assert.match(texto, /PETIÇÃO/); assert.match(texto, /negrito/); assert.match(texto, /item um/);
  const salvo = await call('POST', '/ia/exportar-docx', { texto: '# Minuta\n\nTexto.', titulo: 'Minuta de teste', salvar: true, cliente_id: cli, processo_id: proc });
  assert.equal(salvo.status, 200); assert.equal((await call('GET', `/documentos?cliente_id=${cli}`)).data.find((d) => d.id === salvo.data.id).origem, 'ia');
});

test('conversas são privadas de cada pessoa; senha do escritório pode ser trocada; auditoria registra as ações', async () => {
  const A = await ambiente();
  const B = await ambiente({ backend: A.b, master: A.master, meta: A.meta, uid: 'u2', nome: 'Bia' });
  await A.call('POST', '/ia/conversas', { titulo: 'Conversa da Ana' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await A.call('GET', '/ia/conversas')).data.length, 1); assert.equal((await B.call('GET', '/ia/conversas')).data.length, 0, 'conversa de A não aparece para B');
  await A.b.definir('config', 'seguranca', A.meta);
  assert.equal((await A.call('POST', '/auth/senha', { atual: 'errada-123456', nova: 'NovaSenhaSegura2026' })).status, 400);
  assert.equal((await A.call('POST', '/auth/senha', { atual: 'SenhaDeTeste123', nova: 'curta' })).status, 400);
  assert.equal((await A.call('POST', '/auth/senha', { atual: 'SenhaDeTeste123', nova: 'NovaSenhaSegura2026' })).status, 200);
  const nova = await A.b.obter('config', 'seguranca'); assert.equal(await A.M.Cofre.abrir(nova, 'SenhaDeTeste123'), null); assert.ok(await A.M.Cofre.abrir(nova, 'NovaSenhaSegura2026'));
  const aud = (await A.call('GET', '/admin/auditoria')).data; assert.ok(aud.length >= 1 && aud.some((x) => x.acao === 'senha_alterada' && x.usuario_nome === 'Dra. Ana'));
});

test('agenda de prazos, CPF/CNPJ em dobro e restauração da cópia de segurança (não sobrescreve, recupera arquivos)', async () => {
  const fflate = req('fflate');
  const A = await ambiente();
  const c1 = (await A.call('POST', '/clientes', { nome: 'Maria da Silva', documento: '111.444.777-35' })).data.id;
  const dup = await A.call('POST', '/clientes', { nome: 'Maria S.', documento: '11144477735' });
  assert.equal(dup.status, 400); assert.match(dup.data.erro, /Já existe um cliente com este CPF\/CNPJ: Maria da Silva/);
  const c2 = (await A.call('POST', '/clientes', { nome: 'João Pereira' })).data.id;
  assert.equal((await A.call('PUT', '/clientes/' + c2, { nome: 'João Pereira', documento: '111.444.777-35', versao: 1 })).status, 400);
  const p1 = (await A.call('POST', '/processos', { cliente_id: c1, titulo: 'Ação de alimentos' })).data.id;
  const at = (await A.call('POST', '/atendimentos', { cliente_id: c1, processo_id: p1, data_hora: '2026-11-05T10:00', assunto: 'Reunião', providencias: 'Protocolar', prazo: '2020-01-10' })).data.id;
  await A.call('POST', '/atendimentos', { cliente_id: c1, data_hora: '2026-11-05T11:00', assunto: 'Sem prazo' });
  const pe = (await A.call('POST', '/pendencias', { cliente_id: c2, titulo: 'Trazer RG', prazo: '2099-12-31' })).data.id;
  await A.call('POST', '/pendencias', { cliente_id: c2, titulo: 'Sem data' });
  const ag = (await A.call('GET', '/agenda')).data;
  assert.deepEqual(ag.itens.map((i) => [i.origem, i.titulo, i.prazo, i.cliente]), [['atendimento', 'Reunião', '2020-01-10', 'Maria da Silva'], ['pendencia', 'Trazer RG', '2099-12-31', 'João Pereira']]);
  assert.equal(ag.itens[0].processo, 'Ação de alimentos'); assert.equal(ag.semPrazo, 1);
  await A.call('POST', `/atendimentos/${at}/concluir`, { concluido: true }); await A.call('POST', `/pendencias/${pe}/status`, { status: 'ok' });
  assert.equal((await A.call('GET', '/agenda')).data.itens.length, 0);

  const doc = (await enviar(A.call, 'contrato.txt', 'Contrato de honorários entre Maria da Silva e o escritório, cláusula penal.', { cliente_id: c1 })).data.ids[0];
  // monta a cópia como a tela faz
  const dump = {}; for (const n of ['clientes', 'processos', 'atendimentos', 'documentos', 'pastas', 'notas', 'pendencias']) dump[n] = A.M.Dados.lista(n);
  const arquivos = { 'dados.json': new TextEncoder().encode(JSON.stringify({ escritorio: 'X', exportado_em: 'agora', dados: dump })) };
  arquivos[`arquivos/${doc}-contrato.txt`] = await A.M.Arq.ler(A.M.Dados.obter('documentos', doc).asset_id);
  const zip = fflate.unzipSync(fflate.zipSync(arquivos));

  // restaurar por cima do mesmo sistema: nada muda
  const copia = A.M.LocalAPI.lerCopia(new TextDecoder().decode(zip['dados.json']));
  assert.equal(A.M.LocalAPI.planoRestauracao(copia).clientes.novos, 0);
  const r0 = await A.M.LocalAPI.restaurar(copia, zip); assert.equal(r0.adicionados, 0); assert.ok(r0.existentes >= 5);

  // restaurar em um sistema vazio (outra senha): tudo volta, inclusive o arquivo e a busca no texto
  const B = await ambiente();
  await B.call('POST', '/clientes', { nome: 'Cliente que já estava lá' });
  const copiaB = B.M.LocalAPI.lerCopia(new TextDecoder().decode(zip['dados.json']));
  const plano = B.M.LocalAPI.planoRestauracao(copiaB); assert.equal(plano.clientes.novos, 2); assert.equal(plano.documentos.novos, 1);
  const passos = []; const r = await B.M.LocalAPI.restaurar(copiaB, zip, { aoAvancar: (f, t) => passos.push([f, t]) });
  assert.equal(r.falhas, 0); assert.equal(r.semArquivo, 0); assert.deepEqual(passos.at(-1), [passos.length, passos.length]);
  assert.equal((await B.call('GET', '/clientes')).data.length, 3);
  assert.equal((await B.call('GET', '/clientes/' + c1)).data.nome, 'Maria da Silva');
  const bytes = (await B.M.LocalAPI.bytesDoc(doc)).u8; assert.match(new TextDecoder().decode(bytes), /cláusula penal/);
  assert.equal((await B.call('GET', '/documentos?q=' + encodeURIComponent('cláusula penal'))).data.length, 1);
  assert.equal((await B.call('GET', '/atendimentos')).data.length, 2);

  // cópia sem o arquivo do documento: o registro não é criado pela metade
  const C = await ambiente();
  const semArq = { 'dados.json': zip['dados.json'] };
  const rc = await C.M.LocalAPI.restaurar(C.M.LocalAPI.lerCopia(new TextDecoder().decode(zip['dados.json'])), semArq);
  assert.equal(rc.semArquivo, 1); assert.equal((await C.call('GET', '/documentos')).data.length, 0);
  // arquivo que não é cópia, e quem não administra
  assert.throws(() => C.M.LocalAPI.lerCopia('{"qualquer":1}'), /não é uma cópia de segurança/); assert.throws(() => C.M.LocalAPI.lerCopia('{{'), /corrompido/);
  C.M.LocalAPI.definirUsuario({ id: 'u2', nome: 'Colega', papel: 'advogado' });
  await assert.rejects(C.M.LocalAPI.restaurar(copia, zip), /Só quem administra/);
});

test('ficha do cliente em Word (conteúdo e arquivo válido) e aniversariantes no painel', async () => {
  const fflate = req('fflate');
  const A = await ambiente();
  const hoje = new Date(), dd = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const em = (n) => { const d = new Date(hoje); d.setDate(d.getDate() + n); return d; };
  const c1 = (await A.call('POST', '/clientes', { nome: 'Maria da Silva', documento: '111.444.777-35', nascimento: '1980-' + dd(em(3)), telefone: '(51) 99999-0000', observacoes: 'Linha 1\nLinha **2**' })).data.id;
  await A.call('POST', '/clientes', { nome: 'Fez ontem', nascimento: '1990-' + dd(em(-1)) });
  await A.call('POST', '/clientes', { nome: 'Empresa Ltda', tipo: 'PJ', nascimento: '2001-' + dd(em(2)) });
  await A.call('POST', '/clientes', { nome: 'Hoje Mesmo', nascimento: '2000-' + dd(em(0)) });
  const an = (await A.call('GET', '/painel')).data.aniversarios;
  assert.deepEqual(an.map((x) => [x.nome, x.em]), [['Hoje Mesmo', 0], ['Maria da Silva', 3]]);
  assert.equal(an[1].idade, em(3).getFullYear() - 1980); assert.equal(an[0].dia, dd(em(0)).split('-').reverse().join('/'));

  const p = (await A.call('POST', '/processos', { cliente_id: c1, titulo: 'Ação de alimentos', numero: '5001234-56.2026.8.21.0001', parte_contraria: 'Carlos' })).data.id;
  await A.call('POST', '/atendimentos', { cliente_id: c1, processo_id: p, data_hora: '2026-11-05T10:00', assunto: 'Consulta inicial', resumo: 'Relato do cliente.', providencias: 'Protocolar', prazo: '2026-12-01' });
  await A.call('POST', '/pendencias', { cliente_id: c1, titulo: 'Trazer RG', prazo: '2026-11-30' });
  await A.call('POST', '/notas', { entidade: 'cliente', entidade_id: c1, texto: 'Prefere WhatsApp' });
  await enviar(A.call, 'procuracao.txt', 'Procuração', { cliente_id: c1 });
  const md = A.M.LocalAPI.fichaMarkdown(c1).markdown;
  for (const t of ['# Ficha do cliente', '## Maria da Silva', '**CPF / CNPJ:** 111.444.777-35', '**Observações internas:** Linha 1 / Linha 2', 'Ação de alimentos** — nº 5001234-56.2026.8.21.0001', 'parte contrária: Carlos',
    '- Trazer RG — prazo: 30/11/2026', '### 05/11/2026 — Consulta inicial', '**Providências:** Protocolar (prazo: 01/12/2026)', 'procuracao (procuracao.txt)', 'Dra. Ana: Prefere WhatsApp']) assert.ok(md.includes(t), 'falta na ficha: ' + t + '\n' + md);
  const f = await A.M.LocalAPI.fichaBlob(c1);
  assert.equal(f.nome, 'Ficha - Maria da Silva.docx');
  const zip = fflate.unzipSync(new Uint8Array(await f.blob.arrayBuffer())), doc = new TextDecoder().decode(zip['word/document.xml']);
  assert.ok(doc.includes('Maria da Silva') && doc.includes('Consulta inicial')); assert.ok(new TextDecoder().decode(zip['word/footer1.xml']).includes('sigilo profissional'));
  assert.equal((await A.call('GET', '/admin/auditoria')).data.filter((x) => x.acao === 'exportar_ficha').length, 1);
  await assert.rejects(A.M.LocalAPI.fichaBlob(999), /não encontrad/i);
});

test('camada de dados: atualização atrasada não apaga o que acabou de ser salvo; falha na gravação desfaz na tela', async () => {
  const M = await carregar();
  const real = M.criarBackendLocal({ memoria: true }); await real.iniciar();
  const cbs = {}; let falhar = null;
  // backend "lento": as atualizações só chegam quando o teste entrega, e as gravações podem falhar
  const b = Object.create(real);
  b.assinar = (c, cb) => { cbs[c] = cb; queueMicrotask(async () => cb(await real.listar(c))); return () => {}; };
  for (const m of ['definir', 'atualizar', 'remover']) b[m] = async (...a) => { if (falhar) { const e = new Error(falhar); e.code = 'permission_denied'; throw e; } return real[m](...a); };
  const { master } = await M.Cofre.criar('SenhaDeTeste123', 1000);
  await M.Dados.abrir(master, b, 'u1');
  const D = M.Dados, nomes = () => D.lista('clientes').map((c) => c.nome).sort();

  await D.gravar('clientes', { id: 1, nome: 'Ana' });
  const antigo = await real.listar('clientes');                       // fotografia tirada antes do próximo registro
  await D.gravar('clientes', { id: 2, nome: 'Bia' });
  await cbs.clientes(antigo);                                          // chega atrasada, sem a Bia
  assert.deepEqual(nomes(), ['Ana', 'Bia'], 'o registro novo não pode sumir com uma atualização atrasada');
  await cbs.clientes(await real.listar('clientes'));                  // confirmação
  assert.deepEqual(nomes(), ['Ana', 'Bia']);
  // depois de confirmado, se outra pessoa apagar, some normalmente
  await real.remover('clientes', '2'); await cbs.clientes(await real.listar('clientes'));
  assert.deepEqual(nomes(), ['Ana']);

  // duas atualizações quase juntas: a mais nova vale, mesmo que a antiga demore mais para ser decifrada
  await real.definir('clientes', '3', { nome: await M.Cofre.campo(master, 'Caio') }); const s1 = await real.listar('clientes');
  await real.definir('clientes', '4', { nome: await M.Cofre.campo(master, 'Duda') }); const s2 = await real.listar('clientes');
  await Promise.all([cbs.clientes(s1), cbs.clientes(s2)]);
  assert.deepEqual(nomes(), ['Ana', 'Caio', 'Duda']);

  // gravação recusada: nada fica na tela como se tivesse sido salvo
  falhar = 'Sem permissão para gravar.';
  await assert.rejects(D.gravar('clientes', { id: 5, nome: 'Fantasma' }), /Sem permissão/); assert.equal(D.obter('clientes', 5), null);
  await assert.rejects(D.alterar('clientes', 1, { nome: 'Ana alterada' }), /Sem permissão/); assert.equal(D.obter('clientes', 1).nome, 'Ana');
  await assert.rejects(D.remover('clientes', 1), /Sem permissão/); assert.equal(D.obter('clientes', 1).nome, 'Ana');
  falhar = null;
  await D.alterar('clientes', 1, { nome: 'Ana Souza' }); assert.equal(D.obter('clientes', 1).nome, 'Ana Souza');
  await D.remover('clientes', 1); await cbs.clientes(antigo.filter((d) => d.id === '1').concat(await real.listar('clientes')));   // atualização atrasada ainda com a Ana
  assert.equal(D.obter('clientes', 1), null, 'o que foi excluído não volta com uma atualização atrasada');
});

test('chave de recuperação: abre sem a senha, troca de senha mantém a chave, chave errada/ausente não abre', async () => {
  const { Cofre } = await carregar();
  const { master, meta } = await Cofre.criar('FraseLongaSegura2026', 1000);
  assert.equal(await Cofre.abrirComRecuperacao(meta, 'QUALQUER'), null, 'sem chave configurada não abre');
  const chave = Cofre.gerarChaveRecuperacao(); assert.match(chave, /^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/);
  assert.notEqual(chave, Cofre.gerarChaveRecuperacao());
  const comRec = await Cofre.comRecuperacao(meta, master, chave);
  assert.ok(await Cofre.abrir(comRec, 'FraseLongaSegura2026'), 'a senha continua abrindo');
  const viaChave = await Cofre.abrirComRecuperacao(comRec, chave); assert.ok(viaChave);
  assert.deepEqual(await Cofre.lerCampo(viaChave, await Cofre.campo(master, { x: 1 })), { x: 1 }, 'é a mesma chave mestra');
  assert.ok(await Cofre.abrirComRecuperacao(comRec, chave.toLowerCase().replace(/-/g, ' ')), 'minúsculas e espaços no lugar dos hifens também valem');
  assert.equal(await Cofre.abrirComRecuperacao(comRec, 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA'), null);
  // esqueceu a senha: cria outra com a chave; a chave segue valendo e a senha antiga deixa de valer
  const novo = await Cofre.trocarSenha(viaChave, 'SenhaNovaDepois2027', 1000, comRec);
  assert.equal(await Cofre.abrir(novo, 'FraseLongaSegura2026'), null); assert.ok(await Cofre.abrir(novo, 'SenhaNovaDepois2027')); assert.ok(await Cofre.abrirComRecuperacao(novo, chave));
  assert.ok(!JSON.stringify(comRec).includes(chave));

  // pela API: só o administrador gera, exige a senha atual, grava e audita; trocar a senha preserva a chave
  const A = await ambiente();
  await A.b.definir('config', 'seguranca', A.meta);                       // o cadastro de segurança deste ambiente (senha SenhaDeTeste123)
  assert.equal((await A.call('GET', '/auth/recuperacao')).data.ativa, false);
  assert.equal((await A.call('POST', '/auth/recuperacao', { atual: 'errada-errada-1' })).status, 400);
  const g = await A.call('POST', '/auth/recuperacao', { atual: 'SenhaDeTeste123' }); assert.equal(g.status, 200); assert.match(g.data.chave, /^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/);
  assert.equal((await A.call('GET', '/auth/recuperacao')).data.ativa, true);
  const salvo = await A.b.obter('config', 'seguranca'); assert.ok(await A.M.Cofre.abrirComRecuperacao(salvo, g.data.chave), 'a chave devolvida abre o cadastro gravado');
  assert.ok(salvo.rec && !JSON.stringify(salvo).includes(g.data.chave));
  assert.equal((await A.call('POST', '/auth/senha', { atual: 'SenhaDeTeste123', nova: 'OutraSenhaNova2027' })).status, 200);
  assert.ok((await A.b.obter('config', 'seguranca')).rec, 'trocar a senha mantém a chave de recuperação');
  A.M.LocalAPI.definirUsuario({ id: 'u2', nome: 'Colega', papel: 'advogado' });
  assert.equal((await A.call('POST', '/auth/recuperacao', { atual: 'OutraSenhaNova2027' })).status, 403);
});

test('senha padrão ADV2027 é aceita (única exceção à regra dos 12 caracteres) e a chave de recuperação aceita qualquer texto', async () => {
  const { Cofre } = await carregar();
  assert.equal(Cofre.avaliarSenha('ADV2027'), null); assert.ok(Cofre.avaliarSenha('adv2027')); assert.ok(Cofre.avaliarSenha('ADV2028')); assert.ok(Cofre.avaliarSenha('curta1'));
  const { master, meta } = await Cofre.criar('ADV2027', 1000);
  assert.ok(await Cofre.abrir(meta, 'ADV2027'));
  const rec = await Cofre.comRecuperacao(meta, master, 'ADV2027');
  assert.ok(await Cofre.abrirComRecuperacao(rec, 'ADV2027')); assert.ok(await Cofre.abrirComRecuperacao(rec, 'adv 2027'));
  assert.equal(await Cofre.abrirComRecuperacao(rec, 'ADV2028'), null);
});

test('minutas: valor por extenso, dados do cliente, pendências destacadas e salvamento nos documentos', async () => {
  const fflate = req('fflate');
  const A = await ambiente(); const { Minutas } = A.M;
  const ext = (v) => Minutas.reaisExtenso(v);
  assert.equal(ext(1), 'um real'); assert.equal(ext(1500), 'mil e quinhentos reais'); assert.equal(ext(2000), 'dois mil reais'); assert.equal(ext(2100), 'dois mil e cem reais'); assert.equal(ext(2150.5), 'dois mil cento e cinquenta reais e cinquenta centavos');
  assert.equal(ext(100), 'cem reais'); assert.equal(ext(101), 'cento e um reais'); assert.equal(ext(0.01), 'um centavo'); assert.equal(ext(1000000), 'um milhão de reais'); assert.equal(ext(3250000.75), 'três milhões duzentos e cinquenta mil reais e setenta e cinco centavos');
  assert.equal(Minutas.lerValor('R$ 1.500,00'), 1500); assert.equal(Minutas.lerValor('3000'), 3000); assert.equal(Minutas.lerValor('2.000'), 2000); assert.equal(Minutas.lerValor('abc'), null);

  const c = (await A.call('POST', '/clientes', { nome: 'Maria da Silva', documento: '111.444.777-35', rg: '1234567890', estado_civil: 'casada', profissao: 'professora', endereco: 'Rua das Acácias, 120, Porto Alegre/RS' })).data.id;
  const c2 = (await A.call('POST', '/clientes', { nome: 'João Pereira' })).data.id;
  const p = (await A.call('POST', '/processos', { cliente_id: c, titulo: 'Ação de alimentos', numero: '5001234-56.2026.8.21.0001', juizo: '2ª Vara de Família' })).data.id;
  const base = { cliente_id: c, processo_id: p, advogado: 'Dra. Ana Forgiarini', oab: 'RS 12345', endereco_escritorio: 'Av. Central, 10', cidade: 'Porto Alegre' };

  const proc = A.M.Minutas.montar('procuracao', { cliente: A.M.Dados.obter('clientes', c), processo: A.M.Dados.obter('processos', p), advogado: { nome: 'Dra. Ana', oab: 'RS 12345', endereco: 'Av. Central, 10' }, cidade: 'Porto Alegre' });
  for (const t of ['# PROCURAÇÃO', '**Maria da Silva**', 'casada, professora', 'RG nº 1234567890', 'CPF sob o nº 111.444.777-35', 'ad judicia et extra', 'processo nº 5001234-56.2026.8.21.0001', 'Porto Alegre,']) assert.ok(proc.markdown.includes(t), 'falta: ' + t);
  assert.deepEqual(proc.faltando, []);

  const prev = (await A.call('POST', '/minutas/previa', { ...base, cliente_id: c2, processo_id: '', modelo: 'procuracao' })).data;
  assert.ok(['estado civil', 'profissão', 'RG', 'CPF', 'endereço'].every((x) => prev.faltando.includes(x)), 'cliente incompleto lista o que falta: ' + prev.faltando);
  assert.equal((await A.call('POST', '/minutas/previa', { ...base, modelo: 'contrato' })).status, 400, 'contrato exige o valor');
  assert.equal((await A.call('POST', '/minutas/previa', { ...base, modelo: 'inexistente' })).status, 400);
  assert.equal((await A.call('POST', '/minutas/previa', { ...base, cliente_id: c2, modelo: 'procuracao' })).status, 400, 'o caso precisa ser do cliente');

  const contrato = { ...base, modelo: 'contrato', valores: { valor: '3.000,00', parcelas: '3', vencimento: '10', exito: '20' } };
  const f = await A.M.LocalAPI.minutaBlob(contrato);
  assert.match(f.nome, /^Contrato de honorários advocatícios - Maria da Silva\.docx$/); assert.deepEqual(f.faltando, []);
  const zip = fflate.unzipSync(new Uint8Array(await f.blob.arrayBuffer())), xml = new TextDecoder().decode(zip['word/document.xml']);
  for (const t of ['R$ 3.000,00', 'três mil reais', 'em 3 (três) parcelas', 'R$ 1.000,00', 'todo dia 10', '20% (vinte por cento)', 'Lei nº 8.906/1994', 'comarca de Porto Alegre']) assert.ok(xml.includes(t), 'falta no contrato: ' + t);
  assert.ok(new TextDecoder().decode(zip['word/footer1.xml']).includes('Maria da Silva') && !new TextDecoder().decode(zip['word/footer1.xml']).includes('IA'));
  const vazio = A.M.Minutas.montar('contrato', { cliente: A.M.Dados.obter('clientes', c), valores: {}, advogado: {} });
  assert.ok(vazio.markdown.includes('[PREENCHER: valor]') && vazio.faltando.includes('número da OAB'));

  const rec = await A.M.LocalAPI.minutaBlob({ ...base, modelo: 'recibo', valores: { valor: '1.000,00', referente: '1ª parcela', forma: 'PIX' } });
  assert.ok(new TextDecoder().decode(fflate.unzipSync(new Uint8Array(await rec.blob.arrayBuffer()))['word/document.xml']).includes('mil reais'));

  const s = (await A.call('POST', '/minutas/salvar', contrato)).data;
  const doc = A.M.Dados.obter('documentos', s.id); assert.equal(doc.cliente_id, c); assert.equal(doc.processo_id, p); assert.equal(doc.categoria, 'contrato'); assert.equal(doc.origem, 'minuta');
  assert.ok((await A.call('GET', '/admin/auditoria')).data.some((x) => x.acao === 'gerar_minuta'));
});

test('contas: primeiro acesso, login por e-mail e senha, equipe, redefinição, desativação e migração do sistema antigo', async () => {
  const M = await carregar(), { Contas, Cofre, Dados } = M;
  const b = M.criarBackendLocal({ memoria: true }); await b.iniciar();
  assert.equal(await Contas.temContas(b), false);
  await assert.rejects(Contas.criarPrimeiro(b, { nome: '', email: 'a@b.com', senha: 'Tigre2030a' }), /nome/); await assert.rejects(Contas.criarPrimeiro(b, { nome: 'Ana', email: 'sem-arroba', senha: 'Tigre2030a' }), /e-mail válido/);
  await assert.rejects(Contas.criarPrimeiro(b, { nome: 'Ana', email: 'ana@exemplo.com', senha: 'curta1' }), /ao menos 8/); await assert.rejects(Contas.criarPrimeiro(b, { nome: 'Ana', email: 'ana@exemplo.com', senha: 'somenteletras' }), /letras e números/);
  const ana = await Contas.criarPrimeiro(b, { nome: 'Dra. Ana', email: 'Ana@Exemplo.com ', senha: 'Direito2030' });
  assert.equal(ana.perfil.papel, 'admin'); assert.equal(ana.perfil.email, 'ana@exemplo.com');
  await assert.rejects(Contas.criarPrimeiro(b, { nome: 'Outra', email: 'o@x.com', senha: 'Tigre2030a' }), /Já existe uma conta/);

  // nada em claro no armazenamento: nem e-mail, nem nome, nem a chave
  const bruto = JSON.stringify([...(await b.listar('config'))]); assert.ok(!/ana@exemplo|Dra\. Ana/i.test(bruto), 'e-mail e nome não ficam em claro');
  const meta = await b.obter('config', 'seguranca'); assert.ok(!meta.wrapped && meta.ver, 'sistema novo não tem senha única');

  // login
  const l1 = await Contas.entrar(b, ' ANA@exemplo.com', 'Direito2030'); assert.ok(l1.master); assert.equal(l1.perfil.nome, 'Dra. Ana');
  assert.match((await Contas.entrar(b, 'ana@exemplo.com', 'errada1234')).erro, /incorretos/); assert.match((await Contas.entrar(b, 'naoexiste@x.com', 'Direito2030')).erro, /incorretos/);
  await Dados.abrir(l1.master, b, 'u1'); const eu = l1.perfil.id;
  assert.ok(await Contas.retomar(b, l1.master, eu)); assert.equal(await Contas.retomar(b, l1.master, 'u-' + '0'.repeat(24)), null);

  // equipe: conta nova entra com a senha padrão e é obrigada a trocar
  await assert.rejects(Contas.adicionar({ nome: 'Bia', email: 'ana@exemplo.com', papel: 'advogado' }), /Já existe uma conta/); await assert.rejects(Contas.adicionar({ nome: 'Bia', email: 'bia@exemplo.com', papel: 'chefe' }), /Escolha o perfil/);
  const bia = await Contas.adicionar({ nome: 'Bia Souza', email: 'bia@exemplo.com', papel: 'estagiario' }, 'Dra. Ana');
  const l2 = await Contas.entrar(b, 'bia@exemplo.com', 'ADV2027'); assert.ok(l2.master && l2.perfil.trocar === true && l2.perfil.papel === 'estagiario');
  // as duas pessoas abrem a MESMA chave mestra (veem os mesmos dados)
  assert.deepEqual(await Cofre.lerCampo(l2.master, await Cofre.campo(l1.master, { oi: 1 })), { oi: 1 });
  await assert.rejects(Contas.trocarPropria(bia.id, 'errada1234', 'NovaSenha99'), /atual está incorreta/);
  await assert.rejects(Contas.trocarPropria(bia.id, 'ADV2027', 'ADV2027'), /diferente/); await assert.rejects(Contas.trocarPropria(bia.id, 'ADV2027', 'fraca'), /ao menos 8/); await assert.rejects(Contas.trocarPropria(bia.id, 'ADV2027', 'bia@exemplo123'), /e-mail/);
  assert.ok(await Contas.trocarPropria(bia.id, 'ADV2027', 'NovaSenha99'));
  assert.match((await Contas.entrar(b, 'bia@exemplo.com', 'ADV2027')).erro, /incorretos/); const l3 = await Contas.entrar(b, 'bia@exemplo.com', 'NovaSenha99'); assert.ok(l3.master && l3.perfil.trocar === false);

  // esqueceu a senha: o administrador redefine (senha temporária + troca obrigatória)
  const rd = await Contas.redefinir(bia.id); assert.equal(rd.senha, 'ADV2027');
  assert.match((await Contas.entrar(b, 'bia@exemplo.com', 'NovaSenha99')).erro, /incorretos/); assert.equal((await Contas.entrar(b, 'bia@exemplo.com', 'ADV2027')).perfil.trocar, true);

  // perfis, desativação e proteção do último administrador
  assert.equal((await Contas.alterar(bia.id, { papel: 'advogado' }, eu)).papel, 'advogado'); assert.ok(await Contas.entrar(b, 'bia@exemplo.com', 'ADV2027'), 'mudar o perfil não muda a senha');
  await assert.rejects(Contas.alterar(eu, { papel: 'advogado' }, eu), /pelo menos um/); await assert.rejects(Contas.alterar(eu, { ativo: false }, eu), /pelo menos um|própria conta/);
  await Contas.alterar(bia.id, { ativo: false }, eu); assert.match((await Contas.entrar(b, 'bia@exemplo.com', 'ADV2027')).erro, /incorretos|desativada/);
  assert.equal((await Contas.listar()).find((u) => u.id === bia.id).ativo, false); const slotBia = await b.obter('config', bia.id); assert.equal(slotBia.wrapped, null, 'desativar remove o acesso à chave');
  await assert.rejects(Contas.redefinir(bia.id), /desativada/);
  const re = await Contas.alterar(bia.id, { ativo: true }, eu); assert.ok(re.reativada); assert.equal((await Contas.entrar(b, 'bia@exemplo.com', 'ADV2027')).perfil.trocar, true);
  const lista = await Contas.listar(); assert.deepEqual(lista.map((u) => u.nome), ['Bia Souza', 'Dra. Ana']);
  const cia = await Contas.adicionar({ nome: 'Cia', email: 'cia@exemplo.com', papel: 'admin' }); await Contas.alterar(eu, { papel: 'advogado' }, cia.id);   // com outro admin ativo pode

  // chave de recuperação (opcional): permite criar nova senha sem outra pessoa
  const rec = Cofre.gerarChaveRecuperacao(); await b.definir('config', 'seguranca', await Cofre.comRecuperacao(await b.obter('config', 'seguranca'), l1.master, rec));
  await assert.rejects(Contas.redefinirComChave(b, 'ana@exemplo.com', 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', 'Outra2027x'), /Chave de recuperação incorreta/); await assert.rejects(Contas.redefinirComChave(b, 'ninguem@exemplo.com', rec, 'Outra2027x'), /Não há conta/);
  const rr = await Contas.redefinirComChave(b, 'ana@exemplo.com', rec, 'Outra2027x'); assert.ok(rr.master); assert.match((await Contas.entrar(b, 'ana@exemplo.com', 'Direito2030')).erro, /incorretos/); assert.ok((await Contas.entrar(b, 'ana@exemplo.com', 'Outra2027x')).master);

  // sistema antigo (senha única): entra com ela e cria a primeira conta; a senha única pode ser desativada
  const b2 = M.criarBackendLocal({ memoria: true }); await b2.iniciar();
  const velho = await Cofre.criar('ADV2027', 1000); await b2.definir('config', 'seguranca', velho.meta);
  assert.ok(await Cofre.abrir(await b2.obter('config', 'seguranca'), 'ADV2027'));
  const mig = await Contas.criarPrimeiro(b2, { nome: 'Dono', email: 'dono@exemplo.com', senha: 'Direito2030', master: velho.master, meta: velho.meta, desativarSenhaUnica: true });
  assert.equal(await Cofre.abrir(await b2.obter('config', 'seguranca'), 'ADV2027'), null, 'senha única desativada');
  const lm = await Contas.entrar(b2, 'dono@exemplo.com', 'Direito2030'); assert.deepEqual(await Cofre.lerCampo(lm.master, await Cofre.campo(velho.master, 7)), 7, 'a conta abre a mesma chave dos dados antigos');
  void mig;
});
