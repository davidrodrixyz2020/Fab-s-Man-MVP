/**
 * Servidor Backend & API REST — Fab's Bar (Bartender • Drinks • Eventos)
 *
 * Desenvolvido em Node.js puro (sem dependências externas) para que
 * qualquer integrante da equipe consiga rodar apenas com: `node server.js`
 */

const http = require('node:http');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'database.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const IMG_DIR = path.join(PUBLIC_DIR, 'img');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

// ============================================================================
// Utilitários de Banco de Dados (JSON Persistente)
// ============================================================================

async function lerBanco() {
  const conteudo = await fs.readFile(DB_PATH, 'utf-8');
  return JSON.parse(conteudo);
}

async function salvarBanco(dados) {
  await fs.writeFile(DB_PATH, JSON.stringify(dados, null, 2), 'utf-8');
}

// ============================================================================
// Utilitários HTTP
// ============================================================================

function responderJSON(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(payload));
}

async function lerBodyJSON(req, limiteBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let bruto = '';
    req.on('data', (chunk) => {
      bruto += chunk;
      if (bruto.length > limiteBytes) {
        req.destroy();
        reject(new Error('Payload muito grande.'));
      }
    });
    req.on('end', () => {
      if (!bruto) return resolve({});
      try {
        resolve(JSON.parse(bruto));
      } catch {
        reject(new Error('JSON inválido na requisição.'));
      }
    });
    req.on('error', reject);
  });
}

// ============================================================================
// Motor de Cruzamento de Dados em Tempo Real (Fab's Bar)
// ============================================================================

function calcularHorarios(horaInicio = '20:00', duracaoHoras = 4) {
  const partes = String(horaInicio).split(':');
  const h = Number.parseInt(partes[0], 10);
  const m = Number.parseInt(partes[1] || '0', 10);

  if (Number.isNaN(h) || Number.isNaN(m)) {
    return {
      horaInicio: '20:00',
      horaChegadaMontagem: '19:00',
      horaTermino: '00:00'
    };
  }

  const formatar = (totalMinutos) => {
    const normalizado = ((totalMinutos % 1440) + 1440) % 1440;
    const hh = String(Math.floor(normalizado / 60)).padStart(2, '0');
    const mm = String(normalizado % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const inicioMin = h * 60 + m;
  const chegadaMin = inicioMin - 60;
  const terminoMin = inicioMin + Number(duracaoHoras) * 60;

  return {
    horaInicio: formatar(inicioMin),
    horaChegadaMontagem: formatar(chegadaMin),
    horaTermino: formatar(terminoMin)
  };
}

function formatarDataBR(dataISO) {
  if (!dataISO || !/^\d{4}-\d{2}-\d{2}$/.test(dataISO)) return 'A definir';
  const [ano, mes, dia] = dataISO.split('-');
  return `${dia}/${mes}/${ano}`;
}

function verificarDisponibilidadeData(db, dataISO) {
  if (!dataISO) {
    return { status: 'pendente', disponivel: true, mensagem: 'Selecione a data da festa para consultar a agenda.' };
  }

  const hojeISO = new Date().toISOString().slice(0, 10);
  if (dataISO < hojeISO) {
    return { status: 'invalida', disponivel: false, mensagem: 'A data escolhida já passou. Escolha uma data futura.' };
  }

  const bloqueadaManual = (db.datasOcupadas || []).includes(dataISO);
  const reservadaPorComanda = (db.comandas || []).some(
    (cmd) => cmd.dataFesta === dataISO && cmd.status === 'Confirmada'
  );

  if (bloqueadaManual || reservadaPorComanda) {
    return {
      status: 'ocupada',
      disponivel: false,
      mensagem: 'Data com agenda já reservada! Consulte disponibilidade de equipe extra no WhatsApp.'
    };
  }

  return {
    status: 'disponivel',
    disponivel: true,
    mensagem: 'Data disponível na agenda do Fab\'s Bar!'
  };
}

function formatarVolumeInsumo(totalMl, totalUnidades) {
  if (totalMl > 0) {
    if (totalMl >= 1000) {
      return `${(totalMl / 1000).toFixed(1).replace('.', ',')} L`;
    }
    return `${Math.ceil(totalMl / 10) * 10} ml`;
  }
  if (totalUnidades > 0) {
    return `${Math.ceil(totalUnidades)} unid./porções`;
  }
  return 'Q.B.';
}

function rotuloModoPreparo(drink, modoEscolhido) {
  if (!drink.aceitaSemAlcool) return 'Com Álcool';
  if (modoEscolhido === 'zero') return 'Somente Sem Álcool';
  if (modoEscolhido === 'alcool') return 'Somente Com Álcool';
  return 'Com & Sem Álcool';
}

function montarTextoWhatsapp({
  nomeMarca,
  codigoComanda,
  nomeCliente,
  telefoneCliente,
  dataFesta,
  cronograma,
  duracaoHoras,
  convidados,
  localFesta,
  fornecedor,
  observacoes,
  drinksSelecionados,
  dimensionamento,
  insumosConsolidados
}) {
  const titulo = codigoComanda
    ? `*COMANDA DE ORÇAMENTO ${codigoComanda}* — *${nomeMarca}*`
    : `*PRÉVIA DE COMANDA* — *${nomeMarca}*`;

  const papelFornecedor =
    fornecedor === 'cliente'
      ? 'Cliente fornecerá os ingredientes/insumos (contratando mão de obra + estrutura do Bartender)'
      : 'Fab\'s Bar fornecerá todos os ingredientes, insumos e estrutura completa';

  const linhasDrinks = drinksSelecionados.length
    ? drinksSelecionados
        .map((d, idx) => `  ${idx + 1}. *${d.nome}* [${d.modoRotulo}] (${d.base})`)
        .join('\n')
    : '  - Nenhum drink selecionado ainda';

  const linhasInsumos = insumosConsolidados.length
    ? insumosConsolidados
        .map((ins) => `  • ${ins.item} [${ins.tipo}]: aprox. ${ins.quantidadeFormatada}`)
        .join('\n')
    : '  • Aguardando seleção de drinks';

  const linhas = [
    titulo,
    '',
    '*1. DADOS DO CLIENTE E EVENTO*',
    `• *Cliente:* ${nomeCliente || 'Não informado'}`,
    telefoneCliente ? `• *Contato:* ${telefoneCliente}` : null,
    `• *Data da Festa:* ${formatarDataBR(dataFesta)}`,
    `• *Horário do Bar:* ${cronograma.horaInicio} às ${cronograma.horaTermino} (${duracaoHoras}h de serviço | montagem às ${cronograma.horaChegadaMontagem})`,
    `• *Convidados estimados:* ${convidados} pessoas`,
    `• *Local do Evento:* ${localFesta || 'Não informado'}`,
    '',
    '*2. MODALIDADE DE FORNECIMENTO*',
    `• ${papelFornecedor}`,
    '',
    `*3. CARDÁPIO ESCOLHIDO (${drinksSelecionados.length} opções)*`,
    linhasDrinks,
    '',
    '*4. ESPECIFICAÇÕES TÉCNICAS CRUZADAS*',
    `• *Estimativa de saída:* ~${dimensionamento.dosesEstimadasTotais} drinks no evento`,
    `• *Equipe sugerida:* ${dimensionamento.equipeRecomendada} bartender(s)`,
    `• *Gelo estimado:* ~${dimensionamento.geloEstimadoKg} kg`,
    `• *Bases do cardápio:* ${dimensionamento.basesResumo.join(', ') || '-'}`,
    '',
    fornecedor === 'cliente'
      ? '*5. LISTA ESTIMADA DE INSUMOS (PARA COMPRA DO CLIENTE)*'
      : '*5. MAPA DE INSUMOS (FORNECIMENTO DO FAB\'S BAR)*',
    linhasInsumos,
    observacoes ? `\n*6. OBSERVAÇÕES / PEDIDOS ESPECIAIS*\n• ${observacoes}` : null,
    '',
    'Olá! Gostaria de confirmar a disponibilidade e receber o orçamento do Fab\'s Bar para essa comanda.'
  ].filter((linha) => linha !== null);

  return linhas.join('\n');
}

function cruzarDadosComanda(db, payload = {}, codigoComanda = null) {
  const drinkIds = Array.isArray(payload.drinkIds) ? payload.drinkIds : [];
  const modosDrinks = payload.modosDrinks && typeof payload.modosDrinks === 'object' ? payload.modosDrinks : {};
  const duracaoHoras = Math.min(12, Math.max(2, Number(payload.duracaoHoras) || 4));
  const convidados = Math.min(500, Math.max(10, Number(payload.convidados) || 40));
  const horaInicio = payload.horaInicio || '20:00';
  const fornecedor = payload.fornecedor === 'cliente' ? 'cliente' : 'barman';
  const dataFesta = payload.dataFesta || '';
  const localFesta = (payload.localFesta || '').trim();
  const nomeCliente = (payload.nomeCliente || '').trim();
  const telefoneCliente = (payload.telefoneCliente || '').trim();
  const observacoes = (payload.observacoes || '').trim();

  // 1. Filtra os drinks selecionados preservando ficha técnica e modo Com/Sem álcool
  const drinksSelecionadosBrutos = drinkIds
    .map((id) => db.drinks.find((d) => d.id === id))
    .filter(Boolean);

  const drinksSelecionados = drinksSelecionadosBrutos.map((d) => {
    const modo = d.aceitaSemAlcool ? modosDrinks[d.id] || 'ambos' : 'alcool';
    return {
      ...d,
      modoEscolhido: modo,
      modoRotulo: rotuloModoPreparo(d, modo)
    };
  });

  // 2. Calcula cronograma do evento
  const cronograma = calcularHorarios(horaInicio, duracaoHoras);

  // 3. Dimensionamento técnico em tempo real
  const fatorDoses = db.config.dosesMediasPorConvidadoHora || 0.9;
  const dosesEstimadasTotais = drinksSelecionados.length
    ? Math.ceil(convidados * duracaoHoras * fatorDoses)
    : 0;
  const dosesPorDrinkMedia = drinksSelecionados.length
    ? dosesEstimadasTotais / drinksSelecionados.length
    : 0;
  const equipeRecomendada = Math.max(
    1,
    Math.ceil(convidados / (db.config.convidadosPorBarman || 50))
  );
  const geloEstimadoKg = Math.ceil(convidados * (duracaoHoras / 4) * 0.85);

  const basesSet = new Set();
  for (const d of drinksSelecionados) {
    if (d.modoEscolhido === 'zero') {
      basesSet.add('Sem Álcool');
    } else if (d.modoEscolhido === 'ambos') {
      basesSet.add(d.base.replace(' ou Sem Álcool', ''));
      basesSet.add('Sem Álcool');
    } else {
      basesSet.add(d.base.replace(' ou Sem Álcool', ''));
    }
  }
  const basesResumo = [...basesSet];
  const coposNecessarios = [...new Set(drinksSelecionados.map((d) => d.copo))];
  const incluiSemAlcool = drinksSelecionados.some(
    (d) => d.aceitaSemAlcool && (d.modoEscolhido === 'ambos' || d.modoEscolhido === 'zero')
  );

  // 4. Consolidação cruzada de ingredientes respeitando modo Com/Sem Álcool
  const mapaInsumos = new Map();
  for (const drink of drinksSelecionados) {
    for (const ing of drink.ingredientes || []) {
      // Se o cliente marcou "Somente Sem Álcool" neste drink, não soma o destilado alcoólico!
      if (ing.alcoolico && drink.modoEscolhido === 'zero') continue;

      // Se marcou "Com & Sem Álcool", dimensiona ~65% das doses daquele drink com destilado
      const fatorAlcool = ing.alcoolico && drink.modoEscolhido === 'ambos' ? 0.65 : 1;

      const chave = ing.item.replace(' (versão alcoólica)', '').toLowerCase();
      const nomeLimpo = ing.item.replace(' (versão alcoólica)', '');

      const atual = mapaInsumos.get(chave) || {
        item: nomeLimpo,
        tipo: ing.tipo,
        totalMl: 0,
        totalUnidades: 0,
        usadoEm: []
      };

      if (ing.mlPorDose) {
        atual.totalMl += ing.mlPorDose * dosesPorDrinkMedia * fatorAlcool;
      }
      if (ing.unidadesPorDose) {
        atual.totalUnidades += ing.unidadesPorDose * dosesPorDrinkMedia;
      }
      if (!atual.usadoEm.includes(drink.nome)) {
        atual.usadoEm.push(drink.nome);
      }
      mapaInsumos.set(chave, atual);
    }
  }

  const insumosConsolidados = Array.from(mapaInsumos.values()).map((ins) => ({
    item: ins.item,
    tipo: ins.tipo,
    usadoEm: ins.usadoEm,
    quantidadeFormatada: formatarVolumeInsumo(ins.totalMl, ins.totalUnidades)
  }));

  // 5. Recomendações inteligentes de cardápio
  const avisosCardapio = [];
  if (drinksSelecionados.length > 0 && !incluiSemAlcool) {
    avisosCardapio.push(
      'Dica: Seu cardápio atual só possui drinks alcoólicos. Adicione um Cremoso ou o Tropical Fizz para atender convidados que não bebem álcool!'
    );
  }
  if (drinksSelecionados.length > 6) {
    avisosCardapio.push(
      'Nota técnica: Cardápios entre 4 e 6 opções garantem preparo ainda mais rápido na fila do bar.'
    );
  }

  // 6. Consulta disponibilidade da data na agenda
  const disponibilidadeData = verificarDisponibilidadeData(db, dataFesta);

  const dimensionamento = {
    dosesEstimadasTotais,
    dosesPorDrinkMedia: Math.round(dosesPorDrinkMedia),
    equipeRecomendada,
    geloEstimadoKg,
    basesResumo,
    coposNecessarios,
    incluiSemAlcool
  };

  // 7. Monta a mensagem em tempo real para o WhatsApp
  const mensagemWhatsapp = montarTextoWhatsapp({
    nomeMarca: db.config.nomeMarca || "Fab's Bar",
    codigoComanda,
    nomeCliente,
    telefoneCliente,
    dataFesta,
    cronograma,
    duracaoHoras,
    convidados,
    localFesta,
    fornecedor,
    observacoes,
    drinksSelecionados,
    dimensionamento,
    insumosConsolidados
  });

  const numeroLimpo = String(db.config.whatsappBarman || '').replace(/\D/g, '');
  const whatsappUrl = `https://api.whatsapp.com/send?phone=${numeroLimpo}&text=${encodeURIComponent(
    mensagemWhatsapp
  )}`;

  return {
    nomeCliente,
    telefoneCliente,
    dataFesta,
    dataFormatada: formatarDataBR(dataFesta),
    horaInicio: cronograma.horaInicio,
    duracaoHoras,
    convidados,
    localFesta,
    fornecedor,
    observacoes,
    cronograma,
    disponibilidadeData,
    drinksSelecionados: drinksSelecionados.map((d) => ({
      id: d.id,
      codigo: d.codigo,
      nome: d.nome,
      categoriaNome: d.categoriaNome,
      base: d.base,
      teor: d.teor,
      copo: d.copo,
      perfil: d.perfil,
      imagem: d.imagem,
      aceitaSemAlcool: d.aceitaSemAlcool,
      modoEscolhido: d.modoEscolhido,
      modoRotulo: d.modoRotulo
    })),
    dimensionamento,
    insumosConsolidados,
    avisosCardapio,
    mensagemWhatsapp,
    whatsappUrl
  };
}

// ============================================================================
// Rotas da API e Servidor de Arquivos Estáticos
// ============================================================================

async function servirArquivoEstatico(res, pathname) {
  const caminhoRelativo = pathname === '/' ? '/index.html' : pathname;
  const caminhoSeguro = path.normalize(caminhoRelativo).replace(/^(\.\.[/\\])+/, '');
  const caminhoCompleto = path.join(PUBLIC_DIR, caminhoSeguro);

  if (!caminhoCompleto.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Acesso negado');
  }

  try {
    const conteudo = await fs.readFile(caminhoCompleto);
    const ext = path.extname(caminhoCompleto).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
    });
    res.end(conteudo);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Página ou arquivo não encontrado.');
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return responderJSON(res, 204, {});
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = urlObj;

  try {
    // 1. GET /api/catalogo -> Dados iniciais + filtros dinâmicos de drinks
    if (req.method === 'GET' && (pathname === '/api/catalogo' || pathname === '/api/drinks')) {
      const db = await lerBanco();
      const categoria = (searchParams.get('categoria') || '').trim().toLowerCase();
      const base = (searchParams.get('base') || '').trim().toLowerCase();
      const busca = (searchParams.get('busca') || '').trim().toLowerCase();
      const ordenar = searchParams.get('ordenar') || 'destaque';

      let drinksFiltrados = [...db.drinks];

      if (categoria && categoria !== 'todas') {
        if (categoria === 'opcao-sem-alcool') {
          drinksFiltrados = drinksFiltrados.filter((d) => d.aceitaSemAlcool === true);
        } else {
          drinksFiltrados = drinksFiltrados.filter((d) => d.categoria.toLowerCase() === categoria);
        }
      }

      if (base && base !== 'todas') {
        if (base === 'sem álcool' || base === 'sem alcool') {
          drinksFiltrados = drinksFiltrados.filter((d) => d.aceitaSemAlcool === true);
        } else {
          drinksFiltrados = drinksFiltrados.filter((d) => d.base.toLowerCase().includes(base));
        }
      }

      if (busca) {
        drinksFiltrados = drinksFiltrados.filter((d) => {
          const textoIngredientes = (d.ingredientes || []).map((i) => i.item).join(' ');
          const alvo = `${d.nome} ${d.base} ${d.perfil} ${d.descricao} ${textoIngredientes}`.toLowerCase();
          return alvo.includes(busca);
        });
      }

      if (ordenar === 'az') {
        drinksFiltrados.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      } else if (ordenar === 'za') {
        drinksFiltrados.sort((a, b) => b.nome.localeCompare(a.nome, 'pt-BR'));
      } else {
        drinksFiltrados.sort((a, b) => Number(b.destaque) - Number(a.destaque));
      }

      const basesDisponiveis = ['Rum', 'Cachaça', 'Vodka', 'Sem Álcool'];

      return responderJSON(res, 200, {
        config: db.config,
        categorias: db.categorias,
        basesDisponiveis,
        avaliacoes: db.avaliacoes,
        totalDrinks: drinksFiltrados.length,
        drinks: drinksFiltrados
      });
    }

    // 2. POST /api/salvar-logo-transparente -> Persiste o PNG sem fundo em public/img/logo-fabs-bar.png
    if (req.method === 'POST' && pathname === '/api/salvar-logo-transparente') {
      const body = await lerBodyJSON(req);
      const dataUrl = String(body.dataUrl || '');
      const prefixo = 'data:image/png;base64,';

      if (!dataUrl.startsWith(prefixo)) {
        return responderJSON(res, 400, { erro: 'Formato PNG inválido.' });
      }

      await fs.mkdir(IMG_DIR, { recursive: true });
      const bufferPng = Buffer.from(dataUrl.slice(prefixo.length), 'base64');
      const destinoPng = path.join(IMG_DIR, 'logo-fabs-bar.png');
      await fs.writeFile(destinoPng, bufferPng);

      return responderJSON(res, 201, { salvo: true, url: '/img/logo-fabs-bar.png' });
    }

    // 3. GET /api/agenda?data=YYYY-MM-DD -> Verifica disponibilidade da data em tempo real
    if (req.method === 'GET' && pathname === '/api/agenda') {
      const db = await lerBanco();
      const data = searchParams.get('data') || '';
      const resultado = verificarDisponibilidadeData(db, data);
      return responderJSON(res, 200, resultado);
    }

    // 4. POST /api/comandas/preview -> Cruzamento de dados da Comanda em Tempo Real
    if (req.method === 'POST' && pathname === '/api/comandas/preview') {
      const db = await lerBanco();
      const body = await lerBodyJSON(req);
      const cruzamento = cruzarDadosComanda(db, body, null);
      return responderJSON(res, 200, cruzamento);
    }

    // 5. POST /api/comandas -> Valida, Salva a Comanda no Banco e gera link oficial WhatsApp
    if (req.method === 'POST' && pathname === '/api/comandas') {
      const db = await lerBanco();
      const body = await lerBodyJSON(req);

      const erros = [];
      if (!Array.isArray(body.drinkIds) || body.drinkIds.length === 0) {
        erros.push('Selecione pelo menos 1 drink do cardápio para montar a comanda.');
      }
      if (!body.nomeCliente || String(body.nomeCliente).trim().length < 2) {
        erros.push('Informe o seu nome na comanda.');
      }
      if (!body.dataFesta) {
        erros.push('Informe a data da festa.');
      }
      if (!body.localFesta || String(body.localFesta).trim().length < 3) {
        erros.push('Informe o local/endereço do evento.');
      }

      const disp = verificarDisponibilidadeData(db, body.dataFesta);
      if (disp.status === 'invalida') {
        erros.push(disp.mensagem);
      }

      if (erros.length > 0) {
        return responderJSON(res, 400, { erro: erros[0], erros });
      }

      const sequencial = String((db.comandas || []).length + 1).padStart(3, '0');
      const codigoComanda = `#FAB-${sequencial}`;
      const cruzamento = cruzarDadosComanda(db, body, codigoComanda);

      const novaComanda = {
        codigo: codigoComanda,
        criadaEm: new Date().toISOString(),
        status: 'Aguardando Orçamento no WhatsApp',
        ...cruzamento
      };

      db.comandas = db.comandas || [];
      db.comandas.unshift(novaComanda);
      await salvarBanco(db);

      return responderJSON(res, 201, {
        mensagem: 'Comanda registrada com sucesso!',
        comanda: novaComanda,
        whatsappUrl: novaComanda.whatsappUrl
      });
    }

    // 6. GET /api/comandas -> Lista comandas salvas (para o Painel do Barman)
    if (req.method === 'GET' && pathname === '/api/comandas') {
      const db = await lerBanco();
      return responderJSON(res, 200, {
        total: (db.comandas || []).length,
        comandas: db.comandas || [],
        mensagensContato: db.mensagensContato || []
      });
    }

    // 7. PATCH /api/comandas/:codigo -> Atualiza status da comanda no Painel do Barman
    if (req.method === 'PATCH' && pathname.startsWith('/api/comandas/')) {
      const codigoAlvo = decodeURIComponent(pathname.replace('/api/comandas/', ''));
      const body = await lerBodyJSON(req);
      const db = await lerBanco();

      const idx = (db.comandas || []).findIndex((c) => c.codigo === codigoAlvo);
      if (idx === -1) {
        return responderJSON(res, 404, { erro: 'Comanda não encontrada.' });
      }

      if (body.status) {
        db.comandas[idx].status = body.status;
      }
      await salvarBanco(db);
      return responderJSON(res, 200, { comanda: db.comandas[idx] });
    }

    // 8. POST /api/contatos -> Formulário de Contato da Home
    if (req.method === 'POST' && pathname === '/api/contatos') {
      const body = await lerBodyJSON(req);
      if (!body.nome || !body.mensagem) {
        return responderJSON(res, 400, { erro: 'Preencha ao menos seu nome e a mensagem.' });
      }

      const db = await lerBanco();
      const registro = {
        id: Date.now(),
        criadoEm: new Date().toISOString(),
        nome: String(body.nome).trim(),
        telefone: String(body.telefone || '').trim(),
        email: String(body.email || '').trim(),
        assunto: String(body.assunto || 'Contato pelo Site').trim(),
        mensagem: String(body.mensagem).trim()
      };

      db.mensagensContato = db.mensagensContato || [];
      db.mensagensContato.unshift(registro);
      await salvarBanco(db);

      return responderJSON(res, 201, {
        mensagem: 'Mensagem recebida pelo Fab\'s Bar! Entraremos em contato em breve.',
        registro
      });
    }

    // 9. Arquivos estáticos do Frontend
    return servirArquivoEstatico(res, pathname);
  } catch (err) {
    console.error('Erro interno no servidor:', err);
    return responderJSON(res, 500, { erro: err.message || 'Erro interno no servidor.' });
  }
});

server.listen(PORT, () => {
  console.log('============================================================');
  console.log(`🍸 Fab's Bar rodando em:          http://localhost:${PORT}`);
  console.log(`📋 Painel de Comandas do Barman:  http://localhost:${PORT}/painel.html`);
  console.log('============================================================');
});
