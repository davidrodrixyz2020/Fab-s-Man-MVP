/**
 * Lógica do Frontend — Fab's Bar (Bartender • Drinks • Eventos)
 *
 * Responsabilidades:
 * 1. Remover o fundo preto da logo do Fab's Bar (gerando e persistindo PNG transparente)
 * 2. Consumir o cardápio e aplicar filtros em tempo real via API (/api/catalogo)
 * 3. Gerenciar drinks e modos Com/Sem Álcool na comanda (localStorage)
 * 4. Cruzar dados em tempo real com o Backend (/api/comandas/preview)
 * 5. Registrar a comanda oficial (/api/comandas) e abrir o WhatsApp
 */

const STORAGE_KEY = 'fabs_bar_comanda_rascunho_v2';

const estado = {
  catalogoCompleto: [],
  drinksExibidos: [],
  drinkIdsSelecionados: [],
  modosDrinks: {}, // { [drinkId]: 'ambos' | 'alcool' | 'zero' }
  filtrosIniciaisCarregados: false,
  timerPreview: null
};

// ============================================================================
// Remoção Automática do Fundo Preto da Logo Fab's Bar (Gera PNG Transparente)
// ============================================================================

function removerFundoPretoLogo(imgOriginal) {
  const w = imgOriginal.naturalWidth;
  const h = imgOriginal.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imgOriginal, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    const maxC = Math.max(r, g, b);
    const calorDourado = Math.max(0, r - b);
    // Preserva reflexos bronze escuros dentro da coqueteleira e remove 100% do preto puro
    const sinal = maxC + calorDourado * 0.85;

    let alpha = 255;
    if (sinal <= 18) {
      alpha = 0;
    } else if (sinal < 56) {
      const fator = (sinal - 18) / (56 - 18);
      alpha = Math.round(fator * 255);
      // Desfaz pré-multiplicação com o preto da borda para evitar halo escuro
      d[i] = Math.min(255, Math.round(r / fator));
      d[i + 1] = Math.min(255, Math.round(g / fator));
      d[i + 2] = Math.min(255, Math.round(b / fator));
    }

    d[i + 3] = alpha;

    if (alpha > 20) {
      const px = (i / 4) % w;
      const py = Math.floor(i / 4 / w);
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Recorta margens vazias ao redor da logo para ela ficar nítida no Header e Rodapé
  if (maxX > minX && maxY > minY) {
    const margem = 10;
    const cropX = Math.max(0, minX - margem);
    const cropY = Math.max(0, minY - margem);
    const cropW = Math.min(w - cropX, maxX - minX + margem * 2);
    const cropH = Math.min(h - cropY, maxY - minY + margem * 2);

    const canvasRecortado = document.createElement('canvas');
    canvasRecortado.width = cropW;
    canvasRecortado.height = cropH;
    canvasRecortado
      .getContext('2d')
      .drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    return canvasRecortado.toDataURL('image/png');
  }

  return canvas.toDataURL('image/png');
}

function inicializarLogoTransparente() {
  const logos = document.querySelectorAll('.js-fabs-logo');
  if (!logos.length) return;

  const testePng = new Image();
  testePng.onload = () => {
    logos.forEach((el) => {
      el.classList.remove('is-raw-fallback');
      el.src = '/img/logo-fabs-bar.png';
    });
  };

  testePng.onerror = () => {
    // Enquanto processa na 1ª vez, exibe o JPG com mix-blend-mode: screen (fundo invisível imediato)
    logos.forEach((el) => {
      el.classList.add('is-raw-fallback');
      el.src = '/img/logo-fabs-bar-raw.jpg';
    });

    const rawImg = new Image();
    rawImg.crossOrigin = 'anonymous';
    rawImg.onload = async () => {
      try {
        const dataUrlTransparente = removerFundoPretoLogo(rawImg);

        logos.forEach((el) => {
          el.classList.remove('is-raw-fallback');
          el.src = dataUrlTransparente;
        });

        const fav = document.getElementById('siteFavicon');
        if (fav) fav.href = dataUrlTransparente;

        // Salva definitivamente em public/img/logo-fabs-bar.png no servidor
        await fetch('/api/salvar-logo-transparente', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl: dataUrlTransparente })
        });
      } catch (err) {
        console.warn('Não foi possível salvar o PNG transparente:', err);
      }
    };
    rawImg.src = '/img/logo-fabs-bar-raw.jpg';
  };

  testePng.src = '/img/logo-fabs-bar.png';
}

// ============================================================================
// Persistência Local do Rascunho da Comanda
// ============================================================================

function carregarRascunhoLocal() {
  try {
    const salvo = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (Array.isArray(salvo.drinkIds)) {
      estado.drinkIdsSelecionados = salvo.drinkIds;
    }
    if (salvo.modosDrinks && typeof salvo.modosDrinks === 'object') {
      estado.modosDrinks = salvo.modosDrinks;
    }
    if (salvo.campos) {
      const { nome, telefone, data, horaInicio, duracao, convidados, local, observacoes, fornecedor } = salvo.campos;
      if (nome) document.getElementById('cmdNome').value = nome;
      if (telefone) document.getElementById('cmdTelefone').value = telefone;
      if (data) document.getElementById('cmdData').value = data;
      if (horaInicio) document.getElementById('cmdHoraInicio').value = horaInicio;
      if (duracao) document.getElementById('cmdDuracao').value = duracao;
      if (convidados) document.getElementById('cmdConvidados').value = convidados;
      if (local) document.getElementById('cmdLocal').value = local;
      if (observacoes) document.getElementById('cmdObservacoes').value = observacoes;
      if (fornecedor) {
        const radio = document.querySelector(`input[name="fornecedor"][value="${fornecedor}"]`);
        if (radio) radio.checked = true;
      }
    }
  } catch {
    // Sem bloqueio
  }
}

function salvarRascunhoLocal() {
  try {
    const payload = obterPayloadFormularioComanda();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        drinkIds: estado.drinkIdsSelecionados,
        modosDrinks: estado.modosDrinks,
        campos: {
          nome: payload.nomeCliente,
          telefone: payload.telefoneCliente,
          data: payload.dataFesta,
          horaInicio: payload.horaInicio,
          duracao: payload.duracaoHoras,
          convidados: payload.convidados,
          local: payload.localFesta,
          observacoes: payload.observacoes,
          fornecedor: payload.fornecedor
        }
      })
    );
  } catch {
    // Sem bloqueio
  }
}

function escaparHTML(texto = '') {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// Carregamento e Filtragem do Cardápio via API
// ============================================================================

async function carregarCatalogo() {
  const busca = document.getElementById('inputBusca').value.trim();
  const categoria = document.getElementById('selectCategoria').value;
  const base = document.getElementById('selectBase').value;
  const ordenar = document.getElementById('selectOrdenar').value;

  const params = new URLSearchParams({
    busca,
    categoria,
    base,
    ordenar
  });

  try {
    const resp = await fetch(`/api/catalogo?${params.toString()}`);
    const dados = await resp.json();

    if (!estado.filtrosIniciaisCarregados) {
      estado.catalogoCompleto = dados.drinks || [];
      // Remove eventuais IDs antigos que não existam mais no cardápio atual
      const idsValidos = new Set(estado.catalogoCompleto.map((d) => d.id));
      estado.drinkIdsSelecionados = estado.drinkIdsSelecionados.filter((id) => idsValidos.has(id));
      atualizarBadgesComanda();

      popularSelectsIniciais(dados.categorias || [], dados.basesDisponiveis || []);
      renderizarAvaliacoes(dados.avaliacoes || []);
      atualizarCanaisContato(dados.config || {});
      estado.filtrosIniciaisCarregados = true;
    }

    estado.drinksExibidos = dados.drinks || [];
    renderizarGridDrinks();
  } catch (erro) {
    document.getElementById('contadorResultados').textContent =
      'Erro ao conectar com a API. Reinicie o servidor Node (node server.js) para carregar o novo cardápio.';
    console.error(erro);
  }
}

function popularSelectsIniciais(categorias, bases) {
  const selectCat = document.getElementById('selectCategoria');
  categorias.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.nome;
    selectCat.appendChild(opt);
  });

  const selectBase = document.getElementById('selectBase');
  bases.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b.toLowerCase();
    opt.textContent = b;
    selectBase.appendChild(opt);
  });
}

function atualizarCanaisContato(config) {
  if (config.telefoneExibicao) {
    document.getElementById('txtTelefone1').textContent = config.telefoneExibicao;
    document.getElementById('txtTelefone2').textContent = `WhatsApp: ${config.telefoneExibicao}`;
  }
  if (config.emailContato) {
    const linkEmail = document.getElementById('linkEmailContato');
    linkEmail.textContent = config.emailContato;
    linkEmail.href = `mailto:${config.emailContato}`;
  }
}

function renderizarAvaliacoes(avaliacoes) {
  const container = document.getElementById('reviewsGrid');
  container.innerHTML = avaliacoes
    .map(
      (av) => `
      <article class="review-card">
        <div class="review-stars" aria-label="${av.nota} de 5 estrelas">${'★'.repeat(av.nota || 5)}</div>
        <p class="review-quote">“${escaparHTML(av.comentario)}”</p>
        <div class="review-author">
          <strong>${escaparHTML(av.autor)}</strong><br />
          <span>${escaparHTML(av.evento)}</span>
        </div>
      </article>
    `
    )
    .join('');
}

function renderizarGridDrinks() {
  const grid = document.getElementById('drinksGrid');
  const contador = document.getElementById('contadorResultados');
  const qtd = estado.drinksExibidos.length;

  contador.textContent =
    qtd === 1 ? 'Mostrando 1 opção do cardápio' : `Mostrando todas as ${qtd} opções do cardápio`;

  if (qtd === 0) {
    grid.innerHTML = `
      <div class="comanda-block" style="grid-column: 1 / -1; text-align: center; padding: 32px;">
        <p>Nenhum drink encontrado com esses filtros.</p>
        <div>
          <button type="button" class="btn btn-primary btn-sm" id="btnResetVazioGrid">Limpar filtros</button>
        </div>
      </div>
    `;
    const btnReset = document.getElementById('btnResetVazioGrid');
    if (btnReset) btnReset.addEventListener('click', limparFiltros);
    return;
  }

  grid.innerHTML = estado.drinksExibidos
    .map((drink) => {
      const selecionado = estado.drinkIdsSelecionados.includes(drink.id);
      return `
        <article class="drink-card ${selecionado ? 'is-selected' : ''}">
          <div class="drink-card-media" data-acao="ver" data-id="${escaparHTML(drink.id)}" title="Clique para ver a ficha completa de ${escaparHTML(drink.nome)}">
            <img src="${escaparHTML(drink.imagem)}" alt="Cardápio Fab's Bar — ${escaparHTML(drink.nome)}" loading="lazy" />
          </div>

          <div class="drink-card-body">
            <div class="drink-tags-row">
              <span class="badge-chip">${escaparHTML(drink.categoriaNome)}</span>
              <span class="badge-chip ${drink.aceitaSemAlcool ? 'zero' : ''}">
                ${drink.aceitaSemAlcool ? 'Com ou Sem Álcool' : `${escaparHTML(drink.base)} · ${escaparHTML(drink.teor)}`}
              </span>
            </div>

            <div class="drink-card-actions">
              <button type="button" class="btn btn-dark" data-acao="ver" data-id="${escaparHTML(drink.id)}">
                Ver Ficha
              </button>
              <button
                type="button"
                class="btn ${selecionado ? 'btn-selected-comanda' : 'btn-primary'}"
                data-acao="toggle-comanda"
                data-id="${escaparHTML(drink.id)}"
              >
                ${selecionado ? '✓ Na Comanda' : '+ Comanda'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function limparFiltros() {
  document.getElementById('inputBusca').value = '';
  document.getElementById('selectCategoria').value = 'todas';
  document.getElementById('selectBase').value = 'todas';
  document.getElementById('selectOrdenar').value = 'destaque';
  carregarCatalogo();
}

// ============================================================================
// Modal de Ficha Técnica do Drink
// ============================================================================

function abrirModalDrink(drinkId) {
  const drink =
    estado.drinksExibidos.find((d) => d.id === drinkId) ||
    estado.catalogoCompleto.find((d) => d.id === drinkId);

  if (!drink) return;

  const selecionado = estado.drinkIdsSelecionados.includes(drink.id);
  const modal = document.getElementById('modalDrink');
  const conteudo = document.getElementById('modalDrinkConteudo');

  const listaIngredientesHTML = (drink.ingredientes || [])
    .map(
      (ing) => `
      <li>
        <span>${escaparHTML(ing.item)}</span>
        <small style="color: var(--cream-muted)">${escaparHTML(ing.tipo)}</small>
      </li>
    `
    )
    .join('');

  conteudo.innerHTML = `
    <img src="${escaparHTML(drink.imagem)}" alt="${escaparHTML(drink.nome)}" class="drink-detail-img" />
    <h2 id="modalDrinkTitulo" class="drink-detail-title">${escaparHTML(drink.nome)}</h2>
    <p class="drink-detail-desc">${escaparHTML(drink.descricao)}</p>

    <div class="drink-specs-table">
      <div>
        <span>Base</span>
        <strong>${escaparHTML(drink.base)}</strong>
      </div>
      <div>
        <span>Versão</span>
        <strong>${escaparHTML(drink.teor)}</strong>
      </div>
      <div>
        <span>Serviço</span>
        <strong>${escaparHTML(drink.copo)}</strong>
      </div>
      <div>
        <span>Código</span>
        <strong>${escaparHTML(drink.codigo)}</strong>
      </div>
    </div>

    <h3 style="font-family: var(--font-heading); font-size: 1.05rem;">Ingredientes da Receita</h3>
    <ul class="drink-ing-list">${listaIngredientesHTML}</ul>

    <p class="drink-availability">● Disponível no cardápio de eventos do Fab's Bar</p>

    <div class="form-row-2">
      <button
        type="button"
        class="btn ${selecionado ? 'btn-selected-comanda' : 'btn-primary'}"
        id="btnModalToggleComanda"
      >
        ${selecionado ? '✓ REMOVER DA COMANDA' : 'ADICIONAR À COMANDA'}
      </button>
      <button type="button" class="btn btn-dark" id="btnModalVoltarCatalogo">
        VOLTAR AO CARDÁPIO
      </button>
    </div>
  `;

  document.getElementById('btnModalToggleComanda').addEventListener('click', () => {
    alternarDrinkNaComanda(drink.id);
    abrirModalDrink(drink.id);
  });

  document.getElementById('btnModalVoltarCatalogo').addEventListener('click', fecharModalDrink);

  modal.hidden = false;
}

function fecharModalDrink() {
  document.getElementById('modalDrink').hidden = true;
}

// ============================================================================
// Gerenciamento da Comanda & Cruzamento de Dados em Tempo Real
// ============================================================================

function alternarDrinkNaComanda(drinkId) {
  const idx = estado.drinkIdsSelecionados.indexOf(drinkId);
  if (idx >= 0) {
    estado.drinkIdsSelecionados.splice(idx, 1);
  } else {
    estado.drinkIdsSelecionados.push(drinkId);
    if (!estado.modosDrinks[drinkId]) {
      estado.modosDrinks[drinkId] = 'ambos';
    }
  }

  atualizarBadgesComanda();
  renderizarGridDrinks();
  salvarRascunhoLocal();
  agendarCruzamentoTempoReal();
}

function atualizarBadgesComanda() {
  const total = estado.drinkIdsSelecionados.length;
  document.getElementById('comandaBadge').textContent = total;
  document.getElementById('comandaBadgeMobile').textContent = total;
  document.getElementById('comandaContadorCatalogo').textContent = total;
  document.getElementById('comandaQtdDrinks').textContent = total;
}

function abrirDrawerComanda() {
  document.getElementById('drawerComandaBackdrop').hidden = false;
  document.getElementById('drawerComanda').hidden = false;
  document.getElementById('menuMobile').hidden = true;
  executarCruzamentoTempoReal();
}

function fecharDrawerComanda() {
  document.getElementById('drawerComandaBackdrop').hidden = true;
  document.getElementById('drawerComanda').hidden = true;
}

function obterPayloadFormularioComanda() {
  const radioFornecedor = document.querySelector('input[name="fornecedor"]:checked');
  return {
    drinkIds: estado.drinkIdsSelecionados,
    modosDrinks: estado.modosDrinks,
    fornecedor: radioFornecedor ? radioFornecedor.value : 'barman',
    nomeCliente: document.getElementById('cmdNome').value,
    telefoneCliente: document.getElementById('cmdTelefone').value,
    dataFesta: document.getElementById('cmdData').value,
    horaInicio: document.getElementById('cmdHoraInicio').value || '20:00',
    duracaoHoras: Number(document.getElementById('cmdDuracao').value) || 4,
    convidados: Number(document.getElementById('cmdConvidados').value) || 50,
    localFesta: document.getElementById('cmdLocal').value,
    observacoes: document.getElementById('cmdObservacoes').value
  };
}

function agendarCruzamentoTempoReal() {
  clearTimeout(estado.timerPreview);
  estado.timerPreview = setTimeout(executarCruzamentoTempoReal, 180);
}

async function executarCruzamentoTempoReal() {
  salvarRascunhoLocal();
  const payload = obterPayloadFormularioComanda();

  try {
    const resp = await fetch('/api/comandas/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const dados = await resp.json();
    renderizarPainelCruzado(dados);
  } catch (err) {
    console.error('Falha ao cruzar dados da comanda:', err);
  }
}

function renderizarPainelCruzado(dados) {
  // 1. Lista de drinks na comanda (com seletor Com/Sem Álcool para drinks versáteis)
  const vaziaBox = document.getElementById('comandaVaziaBox');
  const listaEl = document.getElementById('listaDrinksComanda');
  const drinks = dados.drinksSelecionados || [];

  if (drinks.length === 0) {
    vaziaBox.hidden = false;
    listaEl.hidden = true;
    listaEl.innerHTML = '';
  } else {
    vaziaBox.hidden = true;
    listaEl.hidden = false;
    listaEl.innerHTML = drinks
      .map((d) => {
        const seletorModoHTML = d.aceitaSemAlcool
          ? `
            <select class="modo-drink-select" data-modo-id="${escaparHTML(d.id)}" aria-label="Versão de ${escaparHTML(d.nome)}">
              <option value="ambos" ${d.modoEscolhido === 'ambos' ? 'selected' : ''}>Servir Com &amp; Sem Álcool</option>
              <option value="alcool" ${d.modoEscolhido === 'alcool' ? 'selected' : ''}>Somente Com Álcool</option>
              <option value="zero" ${d.modoEscolhido === 'zero' ? 'selected' : ''}>Somente Sem Álcool</option>
            </select>
          `
          : `<small>Versão tradicional (${escaparHTML(d.base)})</small>`;

        return `
          <div class="comanda-drink-item">
            <img src="${escaparHTML(d.imagem)}" alt="${escaparHTML(d.nome)}" />
            <div class="comanda-drink-info">
              <strong>${escaparHTML(d.nome)}</strong>
              ${seletorModoHTML}
            </div>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-remover-id="${escaparHTML(d.id)}"
            >
              Remover
            </button>
          </div>
        `;
      })
      .join('');
  }

  // 2. Avisos inteligentes do cardápio
  const avisosBox = document.getElementById('avisosCardapioBox');
  const avisos = dados.avisosCardapio || [];
  if (avisos.length > 0) {
    avisosBox.hidden = false;
    avisosBox.innerHTML = avisos
      .map((av) => `<div class="comanda-alert-item">${escaparHTML(av)}</div>`)
      .join('');
  } else {
    avisosBox.hidden = true;
  }

  // 3. Status da Agenda em Tempo Real
  const badgeAgenda = document.getElementById('statusAgendaMsg');
  const disp = dados.disponibilidadeData || { status: 'pendente', mensagem: '' };
  badgeAgenda.className = `agenda-badge agenda-${disp.status}`;
  badgeAgenda.textContent = disp.mensagem;

  // 4. KPIs de Cronograma e Dimensionamento
  document.getElementById('specHorario').textContent =
    `${dados.cronograma.horaInicio} às ${dados.cronograma.horaTermino} (${dados.duracaoHoras}h)`;
  document.getElementById('specMontagem').textContent =
    `Chegada p/ montagem às ${dados.cronograma.horaChegadaMontagem}`;

  document.getElementById('specDoses').textContent =
    `~${dados.dimensionamento.dosesEstimadasTotais} drinks`;
  document.getElementById('specEquipe').textContent =
    `${dados.dimensionamento.equipeRecomendada} bartender(s) · ~${dados.dimensionamento.geloEstimadoKg} kg de gelo`;

  // 5. Mapa Consolidado de Insumos Cruzados
  const tituloInsumos = document.getElementById('tituloListaInsumos');
  tituloInsumos.textContent =
    dados.fornecedor === 'cliente'
      ? 'Checklist Estimado de Compras (Fornecimento do Cliente)'
      : 'Mapa de Insumos Cruzados (Fornecimento Completo Fab\'s Bar)';

  const listaInsumosEl = document.getElementById('listaInsumosCruzados');
  const insumos = dados.insumosConsolidados || [];

  if (insumos.length === 0) {
    listaInsumosEl.innerHTML =
      '<li class="muted-item">Selecione ao menos 1 drink para cruzar os ingredientes e quantidades.</li>';
  } else {
    listaInsumosEl.innerHTML = insumos
      .map(
        (ins) => `
        <li>
          <span>
            <strong>${escaparHTML(ins.item)}</strong>
            <small style="color: var(--cream-muted)"> (${escaparHTML(ins.tipo)})</small>
          </span>
          <span class="insumo-qty">~${escaparHTML(ins.quantidadeFormatada)}</span>
        </li>
      `
      )
      .join('');
  }

  // 6. Prévia ao vivo da mensagem para o WhatsApp
  document.getElementById('previaTextoWhatsapp').textContent = dados.mensagemWhatsapp || '';
}

// ============================================================================
// Submissão Final da Comanda -> Salva na API + Abre WhatsApp
// ============================================================================

async function enviarComandaOficial(evento) {
  evento.preventDefault();

  const erroEl = document.getElementById('erroComandaMsg');
  const sucessoEl = document.getElementById('sucessoComandaBox');
  const btnSubmit = document.getElementById('btnEnviarComandaWhatsapp');

  erroEl.hidden = true;
  sucessoEl.hidden = true;

  const payload = obterPayloadFormularioComanda();
  btnSubmit.disabled = true;
  btnSubmit.textContent = 'REGISTRANDO COMANDA...';

  try {
    const resp = await fetch('/api/comandas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const resultado = await resp.json();

    if (!resp.ok) {
      erroEl.textContent = resultado.erro || 'Verifique os dados informados na comanda.';
      erroEl.hidden = false;
      return;
    }

    sucessoEl.innerHTML = `
      <strong>✓ Comanda ${escaparHTML(resultado.comanda.codigo)} salva no sistema!</strong><br />
      Abriremos o WhatsApp do Fab's Bar com todas as especificações preenchidas. Caso o navegador bloqueie a nova aba,
      <a href="${escaparHTML(resultado.whatsappUrl)}" target="_blank" rel="noopener" style="text-decoration: underline; font-weight: 600;">
        clique aqui para abrir a conversa no WhatsApp
      </a>.
    `;
    sucessoEl.hidden = false;

    window.open(resultado.whatsappUrl, '_blank', 'noopener');
  } catch (err) {
    erroEl.textContent = 'Erro de conexão com a API ao registrar a comanda.';
    erroEl.hidden = false;
    console.error(err);
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = 'REGISTRAR COMANDA E ENVIAR NO WHATSAPP';
  }
}

// ============================================================================
// Formulário de Contato da Home
// ============================================================================

async function enviarFormularioContato(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const feedback = document.getElementById('feedbackContato');
  feedback.hidden = true;

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  try {
    const resp = await fetch('/api/contatos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const dados = await resp.json();

    if (!resp.ok) {
      feedback.textContent = dados.erro || 'Não foi possível enviar a mensagem.';
      feedback.hidden = false;
      return;
    }

    feedback.textContent = dados.mensagem;
    feedback.hidden = false;
    form.reset();
  } catch {
    feedback.textContent = 'Erro de comunicação com o servidor.';
    feedback.hidden = false;
  }
}

// ============================================================================
// Inicialização e Eventos de Interface
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  inicializarLogoTransparente();

  const hoje = new Date().toISOString().slice(0, 10);
  document.getElementById('cmdData').min = hoje;

  carregarRascunhoLocal();
  atualizarBadgesComanda();
  carregarCatalogo();

  // Eventos de filtro do cardápio
  let timerBusca = null;
  document.getElementById('inputBusca').addEventListener('input', () => {
    clearTimeout(timerBusca);
    timerBusca = setTimeout(carregarCatalogo, 220);
  });
  document.getElementById('selectCategoria').addEventListener('change', carregarCatalogo);
  document.getElementById('selectBase').addEventListener('change', carregarCatalogo);
  document.getElementById('selectOrdenar').addEventListener('change', carregarCatalogo);
  document.getElementById('btnLimparFiltros').addEventListener('click', limparFiltros);

  // Ícone de lupa do Header
  document.getElementById('btnHeaderBusca').addEventListener('click', () => {
    const campo = document.getElementById('inputBusca');
    campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => campo.focus(), 350);
  });

  // Menu mobile
  const btnMenu = document.getElementById('btnMenuMobile');
  const menuMobile = document.getElementById('menuMobile');
  btnMenu.addEventListener('click', () => {
    const aberto = !menuMobile.hidden;
    menuMobile.hidden = aberto;
    btnMenu.setAttribute('aria-expanded', String(!aberto));
  });
  menuMobile.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      menuMobile.hidden = true;
    });
  });

  // Delegação de clique nos cards e nas artes do cardápio
  document.getElementById('drinksGrid').addEventListener('click', (e) => {
    const alvoAcao = e.target.closest('[data-acao]');
    if (!alvoAcao) return;
    const id = alvoAcao.getAttribute('data-id');
    const acao = alvoAcao.getAttribute('data-acao');

    if (acao === 'ver') abrirModalDrink(id);
    if (acao === 'toggle-comanda') alternarDrinkNaComanda(id);
  });

  // Delegação de clique e troca de versão Com/Sem Álcool dentro do Drawer da Comanda
  const listaComandaEl = document.getElementById('listaDrinksComanda');
  listaComandaEl.addEventListener('click', (e) => {
    const btnRemover = e.target.closest('button[data-remover-id]');
    if (!btnRemover) return;
    alternarDrinkNaComanda(btnRemover.getAttribute('data-remover-id'));
  });
  listaComandaEl.addEventListener('change', (e) => {
    const selectModo = e.target.closest('select[data-modo-id]');
    if (!selectModo) return;
    const drinkId = selectModo.getAttribute('data-modo-id');
    estado.modosDrinks[drinkId] = selectModo.value;
    agendarCruzamentoTempoReal();
  });

  // Abertura e fechamento do Drawer da Comanda
  document.getElementById('btnAbrirComanda').addEventListener('click', abrirDrawerComanda);
  document.getElementById('btnMenuAbrirComanda').addEventListener('click', abrirDrawerComanda);
  document.getElementById('btnIrParaComandaTopo').addEventListener('click', abrirDrawerComanda);
  document.getElementById('btnBannerAbrirComanda').addEventListener('click', abrirDrawerComanda);
  document.getElementById('btnFecharComanda').addEventListener('click', fecharDrawerComanda);
  document.getElementById('drawerComandaBackdrop').addEventListener('click', fecharDrawerComanda);

  const irParaCatalogoFechandoDrawer = () => {
    fecharDrawerComanda();
    document.getElementById('catalogo').scrollIntoView({ behavior: 'smooth' });
  };
  document.getElementById('btnVoltarCatalogoDrawer').addEventListener('click', irParaCatalogoFechandoDrawer);
  document.getElementById('btnExplorarVazio').addEventListener('click', irParaCatalogoFechandoDrawer);
  document.getElementById('btnContinuarEscolhendo').addEventListener('click', irParaCatalogoFechandoDrawer);

  // Qualquer alteração nos campos da comanda dispara cruzamento em tempo real com a API
  const formComanda = document.getElementById('formComanda');
  formComanda.addEventListener('input', agendarCruzamentoTempoReal);
  formComanda.addEventListener('change', agendarCruzamentoTempoReal);
  formComanda.addEventListener('submit', enviarComandaOficial);

  // Fechar modais
  document.getElementById('btnFecharModalDrink').addEventListener('click', fecharModalDrink);
  document.getElementById('modalDrink').addEventListener('click', (e) => {
    if (e.target.id === 'modalDrink') fecharModalDrink();
  });

  const modalTermos = document.getElementById('modalTermos');
  document.getElementById('btnAbrirTermos').addEventListener('click', () => {
    modalTermos.hidden = false;
  });
  document.getElementById('btnFecharTermos').addEventListener('click', () => {
    modalTermos.hidden = true;
  });
  modalTermos.addEventListener('click', (e) => {
    if (e.target.id === 'modalTermos') modalTermos.hidden = true;
  });

  // Formulário de Contato
  document.getElementById('formContato').addEventListener('submit', enviarFormularioContato);
});
