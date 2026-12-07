// =====================================================================
//  Camada de dados - Angelu's Sistemas
//  Funciona em dois modos: "demo" (localStorage) ou "supabase" (online)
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

  const CONFIG_PADRAO = {
    nome: 'Barbearia Exemplo',
    whatsapp: '',
    endereco: '',
    intervalo: 30,          // de quantos em quantos minutos aparecem os horários
    antecedenciaDias: 14,   // quantos dias para frente o cliente pode agendar
    pausaInicio: '12:00',   // pausa do almoço (deixe vazio se não tiver)
    pausaFim: '13:00',
    senhaDemo: '1234',      // senha do painel no modo demonstração
    horarios: {             // 0 = domingo ... 6 = sábado (null = fechado)
      0: null,
      1: { abre: '09:00', fecha: '19:00' },
      2: { abre: '09:00', fecha: '19:00' },
      3: { abre: '09:00', fecha: '19:00' },
      4: { abre: '09:00', fecha: '19:00' },
      5: { abre: '09:00', fecha: '19:00' },
      6: { abre: '08:00', fecha: '14:00' }
    }
  };

  const SERVICOS_PADRAO = [
    { nome: 'Corte de cabelo', preco: 35, duracao: 30 },
    { nome: 'Barba', preco: 25, duracao: 30 },
    { nome: 'Corte + Barba', preco: 55, duracao: 60 },
    { nome: 'Sobrancelha', preco: 10, duracao: 15 },
    { nome: 'Pigmentação', preco: 40, duracao: 30 }
  ];
  const BARBEIROS_PADRAO = [{ nome: 'Barbeiro 1' }, { nome: 'Barbeiro 2' }];

  // ------------------------------------------------------------------
  //  MODO DEMONSTRAÇÃO (localStorage)
  // ------------------------------------------------------------------
  const CHAVE_DEMO = 'barbearia_demo_v1';
  function lerDemo() {
    try {
      const d = JSON.parse(localStorage.getItem(CHAVE_DEMO));
      if (d && d.config) return d;
    } catch (e) { }
    const d = {
      config: JSON.parse(JSON.stringify(CONFIG_PADRAO)),
      servicos: SERVICOS_PADRAO.map((s, i) => ({ id: uid(), ativo: true, ordem: i, ...s })),
      barbeiros: BARBEIROS_PADRAO.map(b => ({ id: uid(), ativo: true, ...b })),
      agendamentos: []
    };
    gravarDemo(d);
    return d;
  }
  function gravarDemo(d) { localStorage.setItem(CHAVE_DEMO, JSON.stringify(d)); }

  const demo = {
    async getConfig() { return { ...CONFIG_PADRAO, ...lerDemo().config }; },
    async salvarConfig(c) { const d = lerDemo(); d.config = c; gravarDemo(d); },
    async listarServicos() { return lerDemo().servicos.sort((a, b) => (a.ordem || 0) - (b.ordem || 0)); },
    async salvarServico(s) {
      const d = lerDemo(); const i = d.servicos.findIndex(x => x.id === s.id);
      if (i >= 0) d.servicos[i] = s; else d.servicos.push(s); gravarDemo(d);
    },
    async excluirServico(id) { const d = lerDemo(); d.servicos = d.servicos.filter(x => x.id !== id); gravarDemo(d); },
    async listarBarbeiros() { return lerDemo().barbeiros; },
    async salvarBarbeiro(b) {
      const d = lerDemo(); const i = d.barbeiros.findIndex(x => x.id === b.id);
      if (i >= 0) d.barbeiros[i] = b; else d.barbeiros.push(b); gravarDemo(d);
    },
    async excluirBarbeiro(id) { const d = lerDemo(); d.barbeiros = d.barbeiros.filter(x => x.id !== id); gravarDemo(d); },
    async ocupados(data) {
      return lerDemo().agendamentos
        .filter(a => a.data === data && a.status !== 'cancelado')
        .map(a => ({ hora: a.hora, duracao: a.duracao, barbeiro_id: a.barbeiro_id }));
    },
    async criarAgendamento(a) {
      const d = lerDemo();
      d.agendamentos.push({ id: uid(), status: 'marcado', criado_em: new Date().toISOString(), ...a });
      gravarDemo(d);
    },
    async listarAgendamentos(data) {
      return lerDemo().agendamentos.filter(a => a.data === data).sort((a, b) => a.hora.localeCompare(b.hora));
    },
    async atualizarStatus(id, status) {
      const d = lerDemo(); const a = d.agendamentos.find(x => x.id === id);
      if (a) a.status = status; gravarDemo(d);
    },
    async login(email, senha) {
      const c = await this.getConfig();
      if (String(senha) !== String(c.senhaDemo || '1234')) throw new Error('Senha incorreta.');
      localStorage.setItem('barb_sessao', JSON.stringify({ t: 'demo', exp: Date.now() + 12 * 3600e3 }));
    }
  };

  // ------------------------------------------------------------------
  //  MODO SUPABASE (online, via API REST - sem precisar de biblioteca)
  // ------------------------------------------------------------------
  // A sessão fica guardada no aparelho (localStorage) e é renovada sozinha.
  function lerSessao() {
    try { return JSON.parse(localStorage.getItem('barb_sessao')); } catch (e) { return null; }
  }
  function gravarSessao(j) {
    localStorage.setItem('barb_sessao', JSON.stringify({
      t: j.access_token, r: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000
    }));
  }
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
      method: 'POST',
      headers: { apikey: C.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.r })
    });
    if (r.ok) gravarSessao(await r.json());
    else localStorage.removeItem('barb_sessao');
  }

  async function sb(caminho, opcoes = {}) {
    await renovarSeNecessario();
    const s = sessao();
    const cab = {
      apikey: C.chave,
      Authorization: 'Bearer ' + (s && s.t !== 'demo' ? s.t : C.chave),
      'Content-Type': 'application/json'
    };
    if (opcoes.prefer) cab.Prefer = opcoes.prefer;
    const r = await fetch(URL_SB + '/rest/v1/' + caminho, {
      method: opcoes.method || 'GET',
      headers: cab,
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined
    });
    if (r.status === 401 && s && s.t !== 'demo') { localStorage.removeItem('barb_sessao'); }
    if (!r.ok) {
      const txt = await r.text();
      if (txt.includes('duplicate key') || txt.includes('23505')) throw new Error('HORARIO_OCUPADO');
      throw new Error(txt || ('Erro ' + r.status));
    }
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  const UPSERT = 'resolution=merge-duplicates,return=minimal';

  const supa = {
    async getConfig() {
      const r = await sb('config?id=eq.1&select=dados');
      return { ...CONFIG_PADRAO, ...((r && r[0] && r[0].dados) || {}) };
    },
    async salvarConfig(c) {
      const copia = { ...c }; delete copia.senhaDemo;
      await sb('config', { method: 'POST', body: { id: 1, dados: copia }, prefer: UPSERT });
    },
    async listarServicos() { return sb('servicos?select=*&order=ordem.asc,nome.asc'); },
    async salvarServico(s) { await sb('servicos', { method: 'POST', body: s, prefer: UPSERT }); },
    async excluirServico(id) { await sb('servicos?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }); },
    async listarBarbeiros() { return sb('barbeiros?select=*&order=nome.asc'); },
    async salvarBarbeiro(b) { await sb('barbeiros', { method: 'POST', body: b, prefer: UPSERT }); },
    async excluirBarbeiro(id) { await sb('barbeiros?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }); },
    async ocupados(data) {
      return sb('horarios_ocupados?select=hora,duracao,barbeiro_id&data=eq.' + data);
    },
    async criarAgendamento(a) {
      await sb('agendamentos', { method: 'POST', body: a, prefer: 'return=minimal' });
    },
    async listarAgendamentos(data) {
      return sb('agendamentos?select=*&order=hora.asc&data=eq.' + data);
    },
    async atualizarStatus(id, status) {
      await sb('agendamentos?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: { status } });
    },
    async login(email, senha) {
      const r = await fetch(URL_SB + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: C.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: senha })
      });
      if (!r.ok) throw new Error('E-mail ou senha incorretos.');
      gravarSessao(await r.json());
    }
  };

  window.DB = Object.assign(MODO === 'supabase' ? supa : demo, {
    modo: MODO,
    uid,
    logado: () => !!sessao(),
    sair: () => localStorage.removeItem('barb_sessao')
  });
})();
