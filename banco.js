// =====================================================================
//  Camada de dados - Angelu's Sistemas
//  Modo "supabase" (online) ou "demo" (localStorage, para testes)
// =====================================================================
(function () {
  const C = window.CONFIG_SUPABASE || {};
  const MODO = (C.url && C.chave) ? 'supabase' : 'demo';
  const URL_SB = (C.url || '').replace(/\/+$/, '');

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }
  function hojeISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  const CONFIG_PADRAO = {
    nome: 'Barbearia', whatsapp: '', endereco: '', intervalo: 30, antecedenciaDias: 14,
    pausaInicio: '12:00', pausaFim: '13:00', senhaDemo: '1234',
    horarios: {
      0: null, 1: { abre: '09:00', fecha: '19:00' }, 2: { abre: '09:00', fecha: '19:00' },
      3: { abre: '09:00', fecha: '19:00' }, 4: { abre: '09:00', fecha: '19:00' },
      5: { abre: '09:00', fecha: '19:00' }, 6: { abre: '08:00', fecha: '14:00' }
    }
  };

  // Comissão: desconto reduz a comissão na mesma proporção (igual ao banco)
  function calcularVenda(itens, desconto, barbeiro) {
    let serv = 0, prod = 0;
    itens.forEach(i => {
      const v = Math.max(1, Number(i.qtd) || 1) * Math.max(0, Number(i.preco) || 0);
      if (i.tipo === 'produto') prod += v; else serv += v;
    });
    const bruto = serv + prod;
    const desc = Math.min(Math.max(Number(desconto) || 0, 0), bruto);
    const total = bruto - desc;
    const com = bruto > 0 ? Math.round(((serv * (barbeiro.comissao_servico ?? 50) + prod * (barbeiro.comissao_produto ?? 10)) / 100 * (total / bruto)) * 100) / 100 : 0;
    return { serv, prod, desc, total, com };
  }

  // ------------------------------------------------------------------
  //  MODO DEMONSTRAÇÃO (tudo no navegador)
  // ------------------------------------------------------------------
  const CHAVE_DEMO = 'barbearia_demo_v2';
  function lerDemo() {
    try { const d = JSON.parse(localStorage.getItem(CHAVE_DEMO)); if (d && d.config) return d; } catch (e) { }
    const b1 = uid(), b2 = uid();
    const d = {
      config: JSON.parse(JSON.stringify(CONFIG_PADRAO)),
      servicos: [['Corte de cabelo', 35, 30], ['Barba', 25, 30], ['Corte + Barba', 55, 60], ['Sobrancelha', 10, 15]]
        .map(([nome, preco, duracao], i) => ({ id: uid(), nome, preco, duracao, ativo: true, ordem: i })),
      barbeiros: [{ id: b1, nome: 'Barbeiro 1', ativo: true, comissao_servico: 50, comissao_produto: 10 },
                  { id: b2, nome: 'Barbeiro 2', ativo: true, comissao_servico: 50, comissao_produto: 10 }],
      perfis: [{ email: 'dono@teste.com', papel: 'dono', barbeiro_id: null, nome: 'Dono' },
               { email: 'barbeiro1@teste.com', papel: 'barbeiro', barbeiro_id: b1, nome: 'Barbeiro 1' }],
      produtos: [['Coca-Cola lata', 'Bebidas', 6], ['Cerveja lata', 'Bebidas', 7], ['Água sem gás', 'Bebidas', 3], ['Pomada modeladora', 'Produtos', 35]]
        .map(([nome, categoria, preco]) => ({ id: uid(), nome, categoria, preco, estoque: 10, estoque_minimo: 3, ativo: true })),
      agendamentos: [], vendas: [], caixas: [], movimentos: []
    };
    gravarDemo(d); return d;
  }
  function gravarDemo(d) { localStorage.setItem(CHAVE_DEMO, JSON.stringify(d)); }
  function perfilDemo() { try { return JSON.parse(localStorage.getItem('barb_demo_perfil')); } catch (e) { return null; } }
  function vePerfil(lista, campo = 'barbeiro_id') {
    const p = perfilDemo(); if (!p) return [];
    return p.papel === 'dono' ? lista : lista.filter(x => x[campo] === p.barbeiro_id);
  }
  function exigeDono() { const p = perfilDemo(); if (!p || p.papel !== 'dono') throw new Error('Só o dono pode fazer isso.'); }
  function salvarEm(lista, obj, chave = 'id') { const i = lista.findIndex(x => x[chave] === obj[chave]); if (i >= 0) lista[i] = { ...lista[i], ...obj }; else lista.push(obj); }

  const demo = {
    async getConfig() { return { ...CONFIG_PADRAO, ...lerDemo().config }; },
    async salvarConfig(c) { exigeDono(); const d = lerDemo(); d.config = c; gravarDemo(d); },
    async listarServicos() { return lerDemo().servicos.sort((a, b) => (a.ordem || 0) - (b.ordem || 0)); },
    async salvarServico(s) { exigeDono(); const d = lerDemo(); salvarEm(d.servicos, s); gravarDemo(d); },
    async excluirServico(id) { exigeDono(); const d = lerDemo(); d.servicos = d.servicos.filter(x => x.id !== id); gravarDemo(d); },
    async listarBarbeiros() { return lerDemo().barbeiros; },
    async listarBarbeirosPublico() { return lerDemo().barbeiros.map(({ id, nome, ativo }) => ({ id, nome, ativo })); },
    async salvarBarbeiro(b) { exigeDono(); const d = lerDemo(); salvarEm(d.barbeiros, b); gravarDemo(d); },
    async excluirBarbeiro(id) { exigeDono(); const d = lerDemo(); d.barbeiros = d.barbeiros.filter(x => x.id !== id); gravarDemo(d); },
    async ocupados(data) {
      return lerDemo().agendamentos.filter(a => a.data === data && a.status !== 'cancelado')
        .map(a => ({ hora: a.hora, duracao: a.duracao, barbeiro_id: a.barbeiro_id }));
    },
    async criarAgendamento(a) { const d = lerDemo(); d.agendamentos.push({ id: uid(), status: 'marcado', criado_em: new Date().toISOString(), ...a }); gravarDemo(d); },
    async listarAgendamentos(data) { return vePerfil(lerDemo().agendamentos.filter(a => a.data === data)).sort((a, b) => a.hora.localeCompare(b.hora)); },
    async atualizarStatus(id, status) { const d = lerDemo(); const a = vePerfil(d.agendamentos).find(x => x.id === id); if (a) a.status = status; gravarDemo(d); },

    async login(email, senha) {
      const d = lerDemo();
      const p = d.perfis.find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
      if (!p || String(senha) !== String(d.config.senhaDemo || '1234')) throw new Error('E-mail ou senha incorretos.');
      localStorage.setItem('barb_demo_perfil', JSON.stringify(p));
      localStorage.setItem('barb_sessao', JSON.stringify({ t: 'demo', exp: Date.now() + 12 * 3600e3 }));
    },
    async criarSenha() { throw new Error('No modo demonstração a senha de todos é 1234.'); },
    async meuPerfil() { return perfilDemo(); },
    async listarPerfis() { exigeDono(); return lerDemo().perfis; },
    async salvarPerfil(p) { exigeDono(); const d = lerDemo(); p.email = p.email.trim().toLowerCase(); salvarEm(d.perfis, p, 'email'); gravarDemo(d); },
    async excluirPerfil(email) { exigeDono(); const d = lerDemo(); d.perfis = d.perfis.filter(x => x.email !== email); gravarDemo(d); },

    async listarProdutos() { return lerDemo().produtos.sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome)); },
    async salvarProduto(p) { exigeDono(); const d = lerDemo(); salvarEm(d.produtos, p); gravarDemo(d); },
    async excluirProduto(id) { exigeDono(); const d = lerDemo(); d.produtos = d.produtos.filter(x => x.id !== id); gravarDemo(d); },
    async movimentarEstoque(id, qtd, tipo, obs) {
      exigeDono(); const d = lerDemo(); const p = d.produtos.find(x => x.id === id); if (!p) return;
      p.estoque += qtd;
      d.movimentos.push({ id: uid(), produto_id: id, produto_nome: p.nome, qtd, tipo, observacao: obs, feito_por: perfilDemo().email, criado_em: new Date().toISOString() });
      gravarDemo(d);
    },
    async listarMovimentos() { exigeDono(); return lerDemo().movimentos.slice().reverse().slice(0, 50); },

    async registrarVenda(v) {
      const d = lerDemo(), p = perfilDemo();
      if (!p) throw new Error('Sem permissão.');
      if (p.papel === 'barbeiro' && v.barbeiro_id !== p.barbeiro_id) throw new Error('Você só pode lançar no seu próprio caixa.');
      const b = d.barbeiros.find(x => x.id === v.barbeiro_id); if (!b) throw new Error('Barbeiro não encontrado.');
      const hoje = hojeISO();
      let cx = d.caixas.find(x => x.barbeiro_id === b.id && x.data === hoje);
      if (cx && cx.fechado_em) throw new Error('O caixa de hoje deste barbeiro já foi fechado.');
      if (!cx) d.caixas.push(cx = { id: uid(), barbeiro_id: b.id, data: hoje, valor_abertura: 0, aberto_em: new Date().toISOString(), fechado_em: null });
      const r = calcularVenda(v.itens, v.desconto, b);
      if (r.serv + r.prod <= 0) throw new Error('Adicione pelo menos um item.');
      const id = uid();
      v.itens.filter(i => i.tipo === 'produto').forEach(i => {
        const pr = d.produtos.find(x => x.id === i.id); if (pr) pr.estoque -= i.qtd;
        d.movimentos.push({ id: uid(), produto_id: i.id, produto_nome: i.nome, qtd: -i.qtd, tipo: 'venda', venda_id: id, feito_por: p.email, criado_em: new Date().toISOString() });
      });
      d.vendas.push({ id, data: hoje, criado_em: new Date().toISOString(), barbeiro_id: b.id, barbeiro_nome: b.nome, agendamento_id: v.agendamento_id || null,
        cliente_nome: v.cliente_nome || null, itens: v.itens, total_servicos: r.serv, total_produtos: r.prod, desconto: r.desc, total: r.total,
        forma_pagamento: v.forma_pagamento, comissao: r.com, status: 'ok', feito_por: p.email });
      if (v.agendamento_id) { const a = d.agendamentos.find(x => x.id === v.agendamento_id); if (a) a.status = 'concluido'; }
      gravarDemo(d); return id;
    },
    async cancelarVenda(id) {
      exigeDono(); const d = lerDemo(); const v = d.vendas.find(x => x.id === id); if (!v || v.status === 'cancelada') return;
      v.itens.filter(i => i.tipo === 'produto').forEach(i => { const pr = d.produtos.find(x => x.id === i.id); if (pr) pr.estoque += i.qtd; });
      v.status = 'cancelada';
      if (v.agendamento_id) { const a = d.agendamentos.find(x => x.id === v.agendamento_id); if (a && a.status === 'concluido') a.status = 'marcado'; }
      gravarDemo(d);
    },
    async listarVendas(de, ate) { return vePerfil(lerDemo().vendas.filter(v => v.data >= de && v.data <= ate)).sort((a, b) => b.criado_em.localeCompare(a.criado_em)); },
    async listarCaixas(data) { return vePerfil(lerDemo().caixas.filter(c => c.data === data)); },
    async abrirCaixa(barbeiro_id, data, valor) {
      const d = lerDemo(); const p = perfilDemo();
      if (p.papel !== 'dono' && p.barbeiro_id !== barbeiro_id) throw new Error('Sem permissão.');
      let cx = d.caixas.find(x => x.barbeiro_id === barbeiro_id && x.data === data);
      if (cx) { cx.valor_abertura = valor; cx.fechado_em = null; }
      else d.caixas.push({ id: uid(), barbeiro_id, data, valor_abertura: valor, aberto_em: new Date().toISOString(), fechado_em: null });
      gravarDemo(d);
    },
    async fecharCaixa(id, contado, obs) {
      const d = lerDemo(); const cx = vePerfil(d.caixas).find(x => x.id === id); if (!cx) throw new Error('Caixa não encontrado.');
      cx.fechado_em = new Date().toISOString(); cx.valor_contado = contado; cx.observacao = obs; gravarDemo(d);
    }
  };

  // ------------------------------------------------------------------
  //  MODO SUPABASE (online, via API REST - sem precisar de biblioteca)
  // ------------------------------------------------------------------
  function lerSessao() { try { return JSON.parse(localStorage.getItem('barb_sessao')); } catch (e) { return null; } }
  function gravarSessao(j) {
    localStorage.setItem('barb_sessao', JSON.stringify({
      t: j.access_token, r: j.refresh_token, exp: Date.now() + ((Number(j.expires_in) || 3600) - 60) * 1000
    }));
  }
  // Volta do link de confirmação de e-mail: o Supabase manda a sessão no endereço (#access_token=...)
  try {
    if (MODO === 'supabase' && location.hash.includes('access_token=')) {
      const h = new URLSearchParams(location.hash.slice(1));
      if (h.get('access_token') && h.get('refresh_token')) {
        gravarSessao({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in') });
        history.replaceState(null, '', location.pathname + location.search);
      }
    }
  } catch (e) { }

  function sessao() {
    const s = lerSessao();
    if (!s) return null;
    if (s.t === 'demo') return s.exp > Date.now() ? s : null;
    return s.r ? s : null;
  }
  async function renovarSeNecessario() {
    const s = lerSessao();
    if (!s || s.t === 'demo' || s.exp > Date.now() || !s.r) return;
    const r = await fetch(URL_SB + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: C.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.r })
    });
    if (r.ok) gravarSessao(await r.json()); else localStorage.removeItem('barb_sessao');
  }
  function traduzirErro(txt) {
    try {
      const j = JSON.parse(txt);
      const m = j.message || j.msg || j.error_description || txt;
      if (/duplicate key|23505/.test(m + (j.code || ''))) return 'HORARIO_OCUPADO';
      if (/row-level security|permission denied/i.test(m)) return 'Você não tem permissão para fazer isso.';
      return m;
    } catch (e) { return txt; }
  }
  async function sb(caminho, opcoes = {}) {
    await renovarSeNecessario();
    const s = sessao();
    const cab = { apikey: C.chave, Authorization: 'Bearer ' + (s && s.t !== 'demo' ? s.t : C.chave), 'Content-Type': 'application/json' };
    if (opcoes.prefer) cab.Prefer = opcoes.prefer;
    const r = await fetch(URL_SB + '/rest/v1/' + caminho, {
      method: opcoes.method || 'GET', headers: cab, body: opcoes.body ? JSON.stringify(opcoes.body) : undefined
    });
    if (r.status === 401 && s && s.t !== 'demo') localStorage.removeItem('barb_sessao');
    const t = await r.text();
    if (!r.ok) throw new Error(traduzirErro(t) || ('Erro ' + r.status));
    return t ? JSON.parse(t) : null;
  }
  const rpc = (nome, args) => sb('rpc/' + nome, { method: 'POST', body: args });
  const UPSERT = 'resolution=merge-duplicates,return=minimal';
  const enc = encodeURIComponent;

  const supa = {
    async getConfig() {
      const r = await sb('config?id=eq.1&select=dados');
      return { ...CONFIG_PADRAO, ...((r && r[0] && r[0].dados) || {}) };
    },
    async salvarConfig(c) { const copia = { ...c }; delete copia.senhaDemo; await sb('config', { method: 'POST', body: { id: 1, dados: copia }, prefer: UPSERT }); },
    async listarServicos() { return sb('servicos?select=*&order=ordem.asc,nome.asc'); },
    async salvarServico(s) { await sb('servicos', { method: 'POST', body: s, prefer: UPSERT }); },
    async excluirServico(id) { await sb('servicos?id=eq.' + enc(id), { method: 'DELETE' }); },
    async listarBarbeiros() { return sb('barbeiros?select=*&order=nome.asc'); },
    async listarBarbeirosPublico() { return sb('barbeiros?select=id,nome,ativo&order=nome.asc'); },
    async salvarBarbeiro(b) { await sb('barbeiros', { method: 'POST', body: b, prefer: UPSERT }); },
    async excluirBarbeiro(id) { await sb('barbeiros?id=eq.' + enc(id), { method: 'DELETE' }); },
    async ocupados(data) { return sb('horarios_ocupados?select=hora,duracao,barbeiro_id&data=eq.' + data); },
    async criarAgendamento(a) { await sb('agendamentos', { method: 'POST', body: a, prefer: 'return=minimal' }); },
    async listarAgendamentos(data) { return sb('agendamentos?select=*&order=hora.asc&data=eq.' + data); },
    async atualizarStatus(id, status) { await sb('agendamentos?id=eq.' + enc(id), { method: 'PATCH', body: { status } }); },

    async login(email, senha) {
      const r = await fetch(URL_SB + '/auth/v1/token?grant_type=password', {
        method: 'POST', headers: { apikey: C.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: String(email).trim(), password: senha })
      });
      if (!r.ok) {
        const t = await r.text();
        if (/not confirmed/i.test(t)) throw new Error('Confirme seu e-mail primeiro: abra o e-mail que o sistema enviou e clique no link.');
        throw new Error('E-mail ou senha incorretos.');
      }
      gravarSessao(await r.json());
    },
    // Primeiro acesso do barbeiro: só funciona para e-mail liberado pelo dono
    async criarSenha(email, senha) {
      email = String(email).trim().toLowerCase();
      const ok = await rpc('email_liberado', { e: email });
      if (!ok) throw new Error('Esse e-mail ainda não foi liberado pelo dono da barbearia.');
      const volta = location.href.startsWith('http') ? location.href.split('#')[0] : '';
      const r = await fetch(URL_SB + '/auth/v1/signup' + (volta ? '?redirect_to=' + enc(volta) : ''), {
        method: 'POST', headers: { apikey: C.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: senha })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const m = j.msg || j.message || '';
        if (/already registered|already exists/i.test(m)) throw new Error('Esse e-mail já tem senha. Use "Entrar" ou peça ao dono para redefinir.');
        if (/password/i.test(m)) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        throw new Error(m || 'Não foi possível criar a senha.');
      }
      if (j.access_token) { gravarSessao(j); return 'logado'; }
      return 'confirmar';
    },
    async meuPerfil() {
      const s = lerSessao(); if (!s || !s.t) return null;
      let email = '';
      try { email = JSON.parse(atob(s.t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch (e) { }
      const r = await sb('perfis?select=*&email=eq.' + enc(email.toLowerCase()));
      return r && r[0] ? r[0] : { email, papel: null };
    },
    async listarPerfis() { return sb('perfis?select=*&order=papel.asc,nome.asc'); },
    async salvarPerfil(p) { p.email = p.email.trim().toLowerCase(); await sb('perfis', { method: 'POST', body: p, prefer: UPSERT }); },
    async excluirPerfil(email) { await sb('perfis?email=eq.' + enc(email), { method: 'DELETE' }); },

    async listarProdutos() { return sb('produtos?select=*&order=categoria.asc,nome.asc'); },
    async salvarProduto(p) { await sb('produtos', { method: 'POST', body: p, prefer: UPSERT }); },
    async excluirProduto(id) { await sb('produtos?id=eq.' + enc(id), { method: 'DELETE' }); },
    async movimentarEstoque(id, qtd, tipo, obs) { await rpc('movimentar_estoque', { p_produto: id, p_qtd: qtd, p_tipo: tipo, p_obs: obs || null }); },
    async listarMovimentos() { return sb('estoque_movimentos?select=*&order=criado_em.desc&limit=50'); },

    async registrarVenda(v) { return rpc('registrar_venda', { p: v }); },
    async cancelarVenda(id) { await rpc('cancelar_venda', { p_id: id }); },
    async listarVendas(de, ate) { return sb(`vendas?select=*&data=gte.${de}&data=lte.${ate}&order=criado_em.desc`); },
    async listarCaixas(data) { return sb('caixas?select=*&data=eq.' + data); },
    async abrirCaixa(barbeiro_id, data, valor) {
      await sb('caixas?on_conflict=barbeiro_id,data', { method: 'POST', prefer: UPSERT,
        body: { barbeiro_id, data, valor_abertura: valor, fechado_em: null } });
    },
    async fecharCaixa(id, contado, obs) {
      await sb('caixas?id=eq.' + enc(id), { method: 'PATCH', body: { fechado_em: new Date().toISOString(), valor_contado: contado, observacao: obs || null } });
    }
  };

  window.DB = Object.assign(MODO === 'supabase' ? supa : demo, {
    modo: MODO, uid, hojeISO, calcularVenda,
    logado: () => !!sessao(),
    sair: () => { localStorage.removeItem('barb_sessao'); localStorage.removeItem('barb_demo_perfil'); }
  });
})();
