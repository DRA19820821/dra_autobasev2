const fs = require('fs');
const path = require('path');

class StateManager {
  constructor(statePath = './state.json') {
    this.statePath = statePath;
    this.state = null;
  }

  /**
   * Inicializa ou carrega o state
   */
  async inicializar(config, forcarNovo = false) {
    if (forcarNovo || !fs.existsSync(this.statePath)) {
      this.state = this.criarStateNovo(config);
      await this.salvar();
    } else {
      this.state = this.carregar();
    }
    return this.state;
  }

  /**
   * Cria um state novo do zero
   */
  criarStateNovo(config) {
    const topicos = {};
    
    config.topicos.forEach((topicoNome, index) => {
      const NamingUtils = require('../utils/naming');
      const id = NamingUtils.gerarIdTopico(
        config.projeto.radical_arquivo,
        index,
        topicoNome,
        config.nomenclatura
      );

      topicos[id] = {
        indice: index,
        status: 'aguardando',
        nome_completo: topicoNome,
        tentativas_revisao: 0
      };
    });

    return {
      versao: '1.0',
      projeto: {
        area: config.projeto.area_conhecimento,
        radical: config.projeto.radical_arquivo,
        iniciado_em: new Date().toISOString(),
        ultima_atualizacao: new Date().toISOString(),
        pausado: false
      },
      topicos,
      estatisticas: {
        total: config.topicos.length,
        concluidos: 0,
        em_processamento: 0,
        aguardando: config.topicos.length,
        erros: 0,
        tokens_totais: {
          input: 0,
          output: 0
        },
        tempo_total_ms: 0
      }
    };
  }

  /**
   * Carrega state do arquivo
   */
  carregar() {
    try {
      const content = fs.readFileSync(this.statePath, 'utf8');
      return JSON.parse(content);
    } catch (err) {
      throw new Error(`Erro ao carregar state: ${err.message}`);
    }
  }

  /**
   * Salva state no arquivo
   */
  async salvar() {
    try {
      this.state.projeto.ultima_atualizacao = new Date().toISOString();
      const content = JSON.stringify(this.state, null, 2);
      fs.writeFileSync(this.statePath, content, 'utf8');
    } catch (err) {
      throw new Error(`Erro ao salvar state: ${err.message}`);
    }
  }

  /**
   * Atualiza status de um tópico
   */
  async atualizarTopico(topicoId, updates) {
    if (!this.state.topicos[topicoId]) {
      throw new Error(`Tópico não encontrado: ${topicoId}`);
    }

    // Atualizar status anterior para contagem
    const statusAnterior = this.state.topicos[topicoId].status;
    const novoStatus = updates.status || statusAnterior;

    // Atualizar tópico
    this.state.topicos[topicoId] = {
      ...this.state.topicos[topicoId],
      ...updates
    };

    // Adicionar timestamp automático se mudou de status
    if (novoStatus !== statusAnterior) {
      const timestampKey = this.getTimestampKey(novoStatus);
      if (timestampKey) {
        this.state.topicos[topicoId][timestampKey] = new Date().toISOString();
      }
    }

    // Atualizar estatísticas
    this.recalcularEstatisticas();
    
    await this.salvar();
    return this.state.topicos[topicoId];
  }

  /**
   * Adiciona entrada no histórico do tópico
   */
  async adicionarHistorico(topicoId, entrada) {
    if (!this.state.topicos[topicoId]) {
      throw new Error(`Tópico não encontrado: ${topicoId}`);
    }

    if (!this.state.topicos[topicoId].historico) {
      this.state.topicos[topicoId].historico = [];
    }

    this.state.topicos[topicoId].historico.push({
      timestamp: new Date().toISOString(),
      ...entrada
    });

    await this.salvar();
  }

  /**
   * Retorna chave de timestamp baseada no status
   */
  getTimestampKey(status) {
    const map = {
      'gerando': 'timestamp_inicio',
      'concluido': 'timestamp_conclusao',
      'erro_fatal': 'timestamp_erro'
    };
    return map[status] || null;
  }

  /**
   * Recalcula estatísticas baseado nos tópicos
   */
  recalcularEstatisticas() {
    const stats = {
      total: 0,
      concluidos: 0,
      em_processamento: 0,
      aguardando: 0,
      erros: 0,
      tokens_totais: { input: 0, output: 0 },
      tempo_total_ms: 0
    };

    Object.values(this.state.topicos).forEach(topico => {
      stats.total++;

      switch (topico.status) {
        case 'concluido':
          stats.concluidos++;
          break;
        case 'aguardando':
          stats.aguardando++;
          break;
        case 'erro_fatal':
          stats.erros++;
          break;
        case 'gerando':
        case 'em_revisao':
        case 'corrigindo':
        case 'salvando':
          stats.em_processamento++;
          break;
      }

      // Somar tokens
      if (topico.tokens_usados) {
        stats.tokens_totais.input += topico.tokens_usados.geracao_input || 0;
        stats.tokens_totais.input += topico.tokens_usados.revisao_input || 0;
        stats.tokens_totais.output += topico.tokens_usados.geracao_output || 0;
        stats.tokens_totais.output += topico.tokens_usados.revisao_output || 0;
      }

      // Somar tempo
      if (topico.tempo_decorrido_ms) {
        stats.tempo_total_ms += topico.tempo_decorrido_ms;
      }
    });

    this.state.estatisticas = stats;
  }

  /**
   * Retorna tópicos pendentes (não concluídos)
   */
  getTopicosPendentes() {
    return Object.entries(this.state.topicos)
      .filter(([_, topico]) => {
        return topico.status !== 'concluido' && topico.status !== 'erro_fatal';
      })
      .map(([id, topico]) => ({ id, ...topico }));
  }

  /**
   * Retorna todos os tópicos com seus IDs
   */
  getTodosTopicos() {
    return Object.entries(this.state.topicos)
      .map(([id, topico]) => ({ id, ...topico }))
      .sort((a, b) => a.indice - b.indice);
  }

  /**
   * Marca projeto como pausado
   */
  async pausar() {
    this.state.projeto.pausado = true;
    await this.salvar();
  }

  /**
   * Retoma projeto pausado
   */
  async retomar() {
    this.state.projeto.pausado = false;
    await this.salvar();
  }

  /**
   * Reseta o state (delete e recria)
   */
  async reset(config) {
    if (fs.existsSync(this.statePath)) {
      // Criar backup antes de deletar
      const backupPath = this.statePath + '.backup';
      fs.copyFileSync(this.statePath, backupPath);
    }

    await this.inicializar(config, true);
  }

  /**
   * Retorna snapshot do state atual
   */
  getSnapshot() {
    return JSON.parse(JSON.stringify(this.state));
  }
}

module.exports = StateManager;