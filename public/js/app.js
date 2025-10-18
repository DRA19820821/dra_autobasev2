// Estado da aplicação
const state = {
    processando: false,
    pausado: false,
    filtroAtual: 'todos',
    topicos: {},
    estatisticas: {},
    tempoInicio: null
};

// Socket.io
const socket = io();

// Elementos do DOM
const btnIniciar = document.getElementById('btnIniciar');
const btnPausar = document.getElementById('btnPausar');
const btnReset = document.getElementById('btnReset');
const btnLimparLogs = document.getElementById('btnLimparLogs');
const topicosGrid = document.getElementById('topicosGrid');
const logsConsole = document.getElementById('logsConsole');
const modal = document.getElementById('modalDetalhes');
const btnFecharModal = document.getElementById('btnFecharModal');

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
    configurarEventListeners();
    carregarStatusInicial();
});

/**
 * Configura event listeners
 */
function configurarEventListeners() {
    // Botões de controle
    btnIniciar.addEventListener('click', iniciarProcessamento);
    btnPausar.addEventListener('click', pausarProcessamento);
    btnReset.addEventListener('click', resetarState);
    btnLimparLogs.addEventListener('click', limparLogs);
    btnFecharModal.addEventListener('click', fecharModal);

    // Filtros
    document.querySelectorAll('.filtro-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.filtro-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            state.filtroAtual = e.target.dataset.filtro;
            renderizarTopicos();
        });
    });

    // Fechar modal ao clicar fora
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            fecharModal();
        }
    });

    // Socket.io event listeners
    socket.on('status-inicial', (status) => {
        atualizarEstadoCompleto(status);
    });

    socket.on('log', (logData) => {
        adicionarLog(logData);
    });

    socket.on('progress', (stats) => {
        state.estatisticas = stats;
        atualizarEstatisticas();
    });

    socket.on('topicos-update', (topicos) => {
        state.topicos = topicos;
        renderizarTopicos();
    });

    socket.on('complete', () => {
        state.processando = false;
        atualizarBotoes();
        adicionarLog({
            level: 'info',
            message: '✓ Processamento concluído!',
            timestamp: new Date().toISOString()
        });
    });

    socket.on('error', (err) => {
        alert(`Erro: ${err.message}`);
        adicionarLog({
            level: 'error',
            message: `Erro crítico: ${err.message}`,
            timestamp: new Date().toISOString()
        });
    });
}

/**
 * Carrega status inicial do servidor
 */
async function carregarStatusInicial() {
    try {
        const response = await fetch('/api/status');
        const status = await response.json();
        atualizarEstadoCompleto(status);
        
        // Carregar configuração dos LLMs
        await carregarConfigLLMs();
    } catch (err) {
        console.error('Erro ao carregar status:', err);
        adicionarLog({
            level: 'error',
            message: `Erro ao conectar com servidor: ${err.message}`,
            timestamp: new Date().toISOString()
        });
    }
}

/**
 * Carrega e exibe configuração dos LLMs
 */
async function carregarConfigLLMs() {
    try {
        const response = await fetch('/api/config');
        const config = await response.json();
        
        // Atualizar display dos LLMs
        const gerador = config.modelos?.gerador;
        const revisor = config.modelos?.revisor;
        
        if (gerador) {
            const geradorText = `${gerador.provedor} / ${gerador.modelo}`;
            document.getElementById('llmGerador').textContent = geradorText;
        }
        
        if (revisor) {
            const revisorText = `${revisor.provedor} / ${revisor.modelo}`;
            document.getElementById('llmRevisor').textContent = revisorText;
        }
    } catch (err) {
        console.error('Erro ao carregar config LLMs:', err);
        document.getElementById('llmGerador').textContent = 'Erro ao carregar';
        document.getElementById('llmRevisor').textContent = 'Erro ao carregar';
    }
}

/**
 * Atualiza estado completo da aplicação
 */
function atualizarEstadoCompleto(status) {
    state.processando = status.processando;
    state.pausado = status.pausado;
    state.topicos = status.state?.topicos || {};
    state.estatisticas = status.state?.estatisticas || {};
    
    if (status.processando && !state.tempoInicio) {
        state.tempoInicio = Date.now();
        iniciarTimerTempo();
    }

    atualizarBotoes();
    atualizarEstatisticas();
    renderizarTopicos();
}

/**
 * Inicia processamento
 */
async function iniciarProcessamento() {
    try {
        const response = await fetch('/api/iniciar', { method: 'POST' });
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.erro || 'Erro ao iniciar');
        }

        state.processando = true;
        state.tempoInicio = Date.now();
        iniciarTimerTempo();
        atualizarBotoes();
        
        adicionarLog({
            level: 'info',
            message: '▶ Processamento iniciado',
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        alert(err.message);
    }
}

/**
 * Pausa/retoma processamento
 */
async function pausarProcessamento() {
    try {
        const endpoint = state.pausado ? '/api/retomar' : '/api/pausar';
        const response = await fetch(endpoint, { method: 'POST' });
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.erro || 'Erro ao pausar/retomar');
        }

        state.pausado = !state.pausado;
        atualizarBotoes();
        
        const msg = state.pausado ? '⏸ Processamento pausado' : '▶ Processamento retomado';
        adicionarLog({
            level: 'info',
            message: msg,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        alert(err.message);
    }
}

/**
 * Reseta state
 */
async function resetarState() {
    if (!confirm('Tem certeza que deseja resetar? Todos os tópicos voltarão para o estado inicial.')) {
        return;
    }

    try {
        const response = await fetch('/api/reset', { method: 'POST' });
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.erro || 'Erro ao resetar');
        }

        location.reload();
    } catch (err) {
        alert(err.message);
    }
}

/**
 * Atualiza estado dos botões
 */
function atualizarBotoes() {
    btnIniciar.disabled = state.processando;
    btnPausar.disabled = !state.processando;
    btnPausar.textContent = state.pausado ? '▶ Retomar' : '⏸ Pausar';
    btnReset.disabled = state.processando;
}

/**
 * Atualiza estatísticas
 */
function atualizarEstatisticas() {
    const stats = state.estatisticas;
    
    document.getElementById('statTotal').textContent = stats.total || 0;
    document.getElementById('statConcluidos').textContent = stats.concluidos || 0;
    document.getElementById('statProcessando').textContent = stats.em_processamento || 0;
    document.getElementById('statAguardando').textContent = stats.aguardando || 0;
    document.getElementById('statErros').textContent = stats.erros || 0;

    // Tokens
    const totalTokens = (stats.tokens_totais?.input || 0) + (stats.tokens_totais?.output || 0);
    document.getElementById('infoTokens').textContent = `Tokens: ${formatarNumero(totalTokens)}`;

    // Custo (estimativa simplificada - o cálculo real está no backend)
    const custoEstimado = (totalTokens / 1000000) * 10; // Estimativa grosseira
    document.getElementById('infoCusto').textContent = `Custo: $${custoEstimado.toFixed(4)}`;
}

/**
 * Renderiza grid de tópicos
 */
function renderizarTopicos() {
    topicosGrid.innerHTML = '';

    const topicosArray = Object.entries(state.topicos)
        .map(([id, topico]) => ({ id, ...topico }))
        .sort((a, b) => a.indice - b.indice);

    const topicosFiltrados = topicosArray.filter(topico => {
        if (state.filtroAtual === 'todos') return true;
        if (state.filtroAtual === 'processando') {
            return ['gerando', 'em_revisao', 'corrigindo', 'salvando'].includes(topico.status);
        }
        return topico.status === state.filtroAtual;
    });

    if (topicosFiltrados.length === 0) {
        topicosGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #64748b;">Nenhum tópico encontrado</div>';
        return;
    }

    topicosFiltrados.forEach(topico => {
        const card = criarCardTopico(topico);
        topicosGrid.appendChild(card);
    });
}

/**
 * Cria card de tópico
 */
function criarCardTopico(topico) {
    const card = document.createElement('div');
    card.className = 'topico-card';
    card.onclick = () => abrirDetalhes(topico.id);

    const statusIcon = obterStatusIcon(topico.status);
    const statusTexto = obterStatusTexto(topico.status);
    const statusClass = `status-${topico.status}`;

    let infoAdicional = '';
    if (topico.status === 'em_revisao' || topico.status === 'corrigindo') {
        infoAdicional = `<div class="topico-info">Tentativa ${topico.tentativas_revisao}/3</div>`;
    } else if (topico.status === 'concluido' && topico.nome_arquivo) {
        infoAdicional = `<div class="topico-info">📄 ${topico.nome_arquivo}</div>`;
    }

    card.innerHTML = `
        <div class="topico-header">
            <div class="topico-numero">#${String(topico.indice + 1).padStart(2, '0')}</div>
            <div class="topico-status-icon">${statusIcon}</div>
        </div>
        <div class="topico-nome">${topico.nome_completo}</div>
        <span class="topico-status ${statusClass}">${statusTexto}</span>
        ${infoAdicional}
    `;

    return card;
}

/**
 * Abre modal de detalhes
 */
async function abrirDetalhes(topicoId) {
    try {
        const response = await fetch(`/api/topicos/${topicoId}`);
        const topico = await response.json();

        document.getElementById('modalTitulo').textContent = `#${String(topico.indice + 1).padStart(2, '0')} - ${topico.nome_completo}`;

        let html = `
            <div class="detalhe-section">
                <h4>Status</h4>
                <div class="detalhe-value">
                    ${obterStatusIcon(topico.status)} ${obterStatusTexto(topico.status)}
                </div>
            </div>

            <div class="detalhe-section">
                <h4>Tentativas de Revisão</h4>
                <div class="detalhe-value">${topico.tentativas_revisao || 0}/3</div>
            </div>
        `;

        if (topico.timestamp_inicio) {
            html += `
                <div class="detalhe-section">
                    <h4>Iniciado em</h4>
                    <div class="detalhe-value">${formatarData(topico.timestamp_inicio)}</div>
                </div>
            `;
        }

        if (topico.tempo_decorrido_ms) {
            html += `
                <div class="detalhe-section">
                    <h4>Tempo Total</h4>
                    <div class="detalhe-value">${Math.round(topico.tempo_decorrido_ms / 1000)}s</div>
                </div>
            `;
        }

        if (topico.tokens_usados) {
            const totalTokens = (topico.tokens_usados.geracao_input || 0) +
                              (topico.tokens_usados.geracao_output || 0) +
                              (topico.tokens_usados.revisao_input || 0) +
                              (topico.tokens_usados.revisao_output || 0);
            html += `
                <div class="detalhe-section">
                    <h4>Tokens Usados</h4>
                    <div class="detalhe-value">${formatarNumero(totalTokens)}</div>
                </div>
            `;
        }

        if (topico.historico && topico.historico.length > 0) {
            html += '<div class="detalhe-section"><h4>Histórico</h4>';
            topico.historico.forEach(entrada => {
                const resultado = entrada.resultado ? ` - ${entrada.resultado.toUpperCase()}` : '';
                const pontuacao = entrada.pontuacao ? ` (${entrada.pontuacao})` : '';
                html += `
                    <div class="tentativa-item">
                        <div class="tentativa-header">
                            ${entrada.acao.toUpperCase()}${resultado}${pontuacao}
                        </div>
                        <div>${formatarData(entrada.timestamp)}</div>
                        ${entrada.tokens ? `<div>Tokens: ${entrada.tokens.input} → ${entrada.tokens.output}</div>` : ''}
                    </div>
                `;
            });
            html += '</div>';
        }

        if (topico.ultimo_feedback && topico.ultimo_feedback.problemas) {
            html += '<div class="detalhe-section"><h4>Problemas Identificados</h4>';
            topico.ultimo_feedback.problemas.forEach(problema => {
                html += `
                    <div class="problema-item">
                        <div class="problema-gravidade">${problema.gravidade}</div>
                        <div>${problema.descricao}</div>
                        ${problema.localizacao ? `<div style="font-size: 0.75rem; margin-top: 0.25rem;">📍 ${problema.localizacao}</div>` : ''}
                    </div>
                `;
            });
            html += '</div>';
        }

        document.getElementById('modalBody').innerHTML = html;
        modal.classList.add('active');
    } catch (err) {
        alert('Erro ao carregar detalhes');
    }
}

/**
 * Fecha modal
 */
function fecharModal() {
    modal.classList.remove('active');
}

/**
 * Adiciona log ao console
 */
function adicionarLog(logData) {
    const entry = document.createElement('div');
    entry.className = `log-entry log-${logData.level}`;
    
    const time = new Date(logData.timestamp).toLocaleTimeString('pt-BR');
    const topico = logData.topico ? `[${logData.topico}] ` : '';
    
    entry.textContent = `[${time}] ${topico}${logData.message}`;
    
    logsConsole.appendChild(entry);
    logsConsole.scrollTop = logsConsole.scrollHeight;

    // Limitar quantidade de logs (manter últimos 500)
    while (logsConsole.children.length > 500) {
        logsConsole.removeChild(logsConsole.firstChild);
    }
}

/**
 * Limpa console de logs
 */
function limparLogs() {
    logsConsole.innerHTML = '';
}

/**
 * Inicia timer de tempo
 */
function iniciarTimerTempo() {
    setInterval(() => {
        if (!state.processando || !state.tempoInicio) return;
        
        const elapsed = Date.now() - state.tempoInicio;
        const hours = Math.floor(elapsed / 3600000);
        const minutes = Math.floor((elapsed % 3600000) / 60000);
        const seconds = Math.floor((elapsed % 60000) / 1000);
        
        document.getElementById('infoTempo').textContent = 
            `Tempo: ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }, 1000);
}

/**
 * Utilitários
 */
function obterStatusIcon(status) {
    const icons = {
        aguardando: '⏳',
        gerando: '⚡',
        em_revisao: '🔍',
        corrigindo: '🔄',
        salvando: '💾',
        concluido: '✓',
        erro_fatal: '✗'
    };
    return icons[status] || '•';
}

function obterStatusTexto(status) {
    const textos = {
        aguardando: 'Aguardando',
        gerando: 'Gerando',
        em_revisao: 'Em Revisão',
        corrigindo: 'Corrigindo',
        salvando: 'Salvando',
        concluido: 'Concluído',
        erro_fatal: 'Erro'
    };
    return textos[status] || status;
}

function formatarNumero(num) {
    return new Intl.NumberFormat('pt-BR').format(num);
}

function formatarData(isoString) {
    const date = new Date(isoString);
    return date.toLocaleString('pt-BR');
}