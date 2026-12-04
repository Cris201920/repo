/* Estatísticas do painel e notificações (tudo calculado a partir dos dados reais, nada inventado) */
(() => {
  const { rota, cliNome, hojeISO, desc } = LocalAPI;
  const pad = (n) => String(n).padStart(2, '0');
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mesDe = (s) => String(s || '').slice(0, 7);
  const diasEntre = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
  function ultimosMeses(n) {
    const h = new Date(), l = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(h.getFullYear(), h.getMonth() - i, 1); l.push({ chave: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, rotulo: MES[d.getMonth()] + (d.getMonth() === 0 || i === n - 1 ? ` ${String(d.getFullYear()).slice(2)}` : '') }); }
    return l;
  }
  const serie = (meses, itens, campo) => { const c = new Map(); for (const x of itens) c.set(mesDe(x[campo]), (c.get(mesDe(x[campo])) || 0) + 1); return meses.map((m) => ({ rotulo: m.rotulo, v: c.get(m.chave) || 0 })); };
  const contar = (itens, f) => { const c = new Map(); for (const x of itens) { const k = f(x); c.set(k, (c.get(k) || 0) + 1); } return [...c.entries()].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v); };

  rota('GET', '/painel/estatisticas', () => {
    const hoje = hojeISO(), meses = ultimosMeses(12);
    const clientes = Dados.lista('clientes'), processos = Dados.lista('processos'), atend = Dados.lista('atendimentos'), docs = Dados.lista('documentos'), pend = Dados.lista('pendencias'), aud = Dados.lista('auditoria');
    const ativos = new Set(clientes.filter((c) => c.ativo).map((c) => c.id)), abertas = pend.filter((p) => p.status === 'pendente' && ativos.has(p.cliente_id));
    const prazoP = abertas.filter((p) => p.prazo).map((p) => String(p.prazo).slice(0, 10)), prazoA = atend.filter((a) => !a.concluido && a.prazo).map((a) => String(a.prazo).slice(0, 10));
    const todosPrazos = [...prazoP, ...prazoA];
    const statusProc = contar(processos, (p) => p.status || 'em_andamento');
    return {
      hoje,
      totais: {
        clientes: clientes.length, clientesAtivos: ativos.size, clientesArquivados: clientes.length - ativos.size,
        processos: processos.length, emAndamento: processos.filter((p) => p.status === 'em_andamento').length, consultivos: processos.filter((p) => p.status === 'consultivo').length, suspensos: processos.filter((p) => p.status === 'suspenso').length, encerrados: processos.filter((p) => p.status === 'encerrado').length,
        atendimentos: atend.length, documentos: docs.length, pendenciasAbertas: abertas.length, pendenciasConcluidas: pend.filter((p) => p.status === 'ok').length, pendenciasDispensadas: pend.filter((p) => p.status === 'dispensado').length,
        prazosVencidos: todosPrazos.filter((p) => p < hoje).length, prazosProximos7: todosPrazos.filter((p) => p >= hoje && diasEntre(hoje, p) <= 7).length, prazosFuturos: todosPrazos.filter((p) => p >= hoje).length,
      },
      series: {
        clientesPorMes: serie(meses, clientes, 'criado_em'), atendimentosPorMes: serie(meses, atend, 'data_hora'), processosPorMes: serie(meses, processos, 'criado_em'), documentosPorMes: serie(meses, docs, 'criado_em'),
        atividadesPorMes: serie(meses, aud.filter((a) => ['criar', 'editar', 'concluir', 'situacao', 'enviar'].includes(a.acao)), 'criado_em'),
      },
      processosPorArea: contar(processos, (p) => p.area || 'Sem área').slice(0, 8), situacaoProcessos: statusProc,
      // pendências não têm "prioridade" cadastrada: a urgência vem do prazo
      pendenciasPorUrgencia: [
        { k: 'Vencidas', v: prazoP.filter((p) => p < hoje).length, cor: 'err' }, { k: 'Vencem em até 7 dias', v: prazoP.filter((p) => p >= hoje && diasEntre(hoje, p) <= 7).length, cor: 'warn' },
        { k: 'Depois de 7 dias', v: prazoP.filter((p) => diasEntre(hoje, p) > 7).length, cor: 'info' }, { k: 'Sem prazo', v: abertas.filter((p) => !p.prazo).length, cor: 'mut' },
      ],
      atendimentosPorCanal: contar(atend, (a) => a.canal || 'outro').slice(0, 6),
      recentes: {
        clientes: [...clientes].sort(desc('id')).slice(0, 5).map((c) => ({ id: c.id, nome: c.nome, criado_em: c.criado_em })),
        processos: [...processos].sort(desc('atualizado_em')).slice(0, 5).map((p) => ({ id: p.id, titulo: p.titulo, cliente: cliNome(p.cliente_id), status: p.status, atualizado_em: p.atualizado_em })),
      },
    };
  });

  // ---------- notificações: lembretes internos gerados dos dados; NÃO são movimentações nem avisos oficiais de tribunal ----------
  const TIPOS_ATIV = { 'criar:clientes': ['Novo cliente cadastrado', 'users'], 'criar:processos': ['Novo caso cadastrado', 'scale'], 'criar:documentos': ['Documento adicionado', 'file'], 'enviar:documentos': ['Documento adicionado', 'file'], 'criar:pendencias': ['Pendência criada', 'check'], 'criar:atendimentos': ['Atendimento registrado', 'chat'], 'editar:processos': ['Caso alterado', 'scale'], 'concluir:atendimentos': ['Providência concluída', 'check'], 'situacao:pendencias': ['Pendência atualizada', 'check'] };
  rota('GET', '/notificacoes', () => {
    const hoje = hojeISO(), itens = [];
    const ativos = new Set(Dados.lista('clientes').filter((c) => c.ativo).map((c) => c.id));
    for (const p of Dados.lista('pendencias').filter((x) => x.status === 'pendente' && x.prazo && ativos.has(x.cliente_id))) {
      const prazo = String(p.prazo).slice(0, 10), d = diasEntre(hoje, prazo);
      if (d < 0) itens.push({ id: `pv-${p.id}-${prazo}`, cat: 'prazos', tipo: 'Pendência vencida', nivel: 'err', titulo: p.titulo, detalhe: `${cliNome(p.cliente_id)} · prazo interno em ${prazo.split('-').reverse().join('/')} (vencida há ${-d} dia(s))`, quando: prazo, link: `#/clientes/${p.cliente_id}`, icone: 'clock' });
      else if (d <= 3) itens.push({ id: `pp-${p.id}-${prazo}`, cat: 'prazos', tipo: 'Compromisso próximo', nivel: 'warn', titulo: p.titulo, detalhe: `${cliNome(p.cliente_id)} · prazo interno ${d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`} (${prazo.split('-').reverse().join('/')})`, quando: prazo, link: `#/clientes/${p.cliente_id}`, icone: 'clock' });
    }
    for (const a of Dados.lista('atendimentos').filter((x) => !x.concluido && x.prazo)) {
      const prazo = String(a.prazo).slice(0, 10), d = diasEntre(hoje, prazo);
      if (d < 0) itens.push({ id: `av-${a.id}-${prazo}`, cat: 'prazos', tipo: 'Providência vencida', nivel: 'err', titulo: a.assunto, detalhe: `${cliNome(a.cliente_id)} · prazo interno em ${prazo.split('-').reverse().join('/')} (vencida há ${-d} dia(s))`, quando: prazo, link: `#/atendimentos/${a.id}`, icone: 'clock' });
      else if (d <= 3) itens.push({ id: `ap-${a.id}-${prazo}`, cat: 'prazos', tipo: 'Compromisso próximo', nivel: 'warn', titulo: a.assunto, detalhe: `${cliNome(a.cliente_id)} · providência ${d === 0 ? 'para hoje' : d === 1 ? 'para amanhã' : `em ${d} dias`} (${prazo.split('-').reverse().join('/')})`, quando: prazo, link: `#/atendimentos/${a.id}`, icone: 'clock' });
    }
    for (const x of Dados.lista('auditoria').sort(desc('id')).slice(0, 120)) {
      const t = TIPOS_ATIV[`${x.acao}:${x.entidade}`]; if (!t || !t[0]) continue;
      const link = x.entidade === 'clientes' && x.entidade_id ? `#/clientes/${x.entidade_id}` : x.entidade === 'processos' && x.entidade_id ? `#/processos/${x.entidade_id}` : x.entidade === 'atendimentos' && x.entidade_id ? `#/atendimentos/${x.entidade_id}` : x.entidade === 'documentos' ? '#/documentos' : '';
      itens.push({ id: `au-${x.id}`, cat: 'atividade', tipo: t[0], nivel: 'info', titulo: x.detalhe || t[0], detalhe: `Por ${x.usuario_nome || 'alguém da equipe'}`, quando: x.criado_em, link, icone: t[1] });
      if (itens.filter((i) => i.cat === 'atividade').length >= 40) break;
    }
    return { itens: itens.sort((a, b) => String(b.quando).localeCompare(String(a.quando))), hoje };
  });
})();
