const Generator = require('./generator');
const Reviewer = require('./reviewer');
const Queue = require('./queue');
const NamingUtils = require('../utils/naming');
const { shouldAbort } = require('../utils/errors');

class Orchestrator {
  constructor(llmManager, stateManager, fileStorage, logger, config) {
    this.llmManager = llmManager;
    this.stateManager = stateManager;
    this.fileStorage = fileStorage;
    this.logger = logger;
    this.config = config;

    // Criar processadores
    this.generator = new Generator(llmManager, logger, config);
    this.reviewer = new Reviewer(llmManager, logger, config);

    // Criar fila
    const maxParalelo = config.processamento?.max_paralelo || 3;
    this.queue = new Queue(maxParalelo);

    // Estado
    this.processando = false;
    this.devePausar = false;

    // Callbacks para eventos
    this.onProgress = null;
    this.onComplete = null;
    this.onError = null;
  }

  /**
   * Inicia processamento de todos os tópicos pendentes
   */
  async iniciar() {
    if (this.processando) {
      this.logger.warn('Processamento já está em andamento');
      return;
    }

    this.processando = true;
    this.devePausar = false;

    this.logger.info('===== INICIANDO PROCESSAMENTO =====');

    // Obter tópicos pendentes
    const topicosPendentes = this.stateManager.getTopicosPendentes();

    if (topicosPendentes.length === 0) {
      this.logger.info('Nenhum tópico pendente para processar');
      this.processando = false;
      if (this.onComplete) this.onComplete();
      return;
    }

    this.logger.info(`${topicosPendentes.length} tópicos pendentes`);

    // Adicionar tópicos à fila
    for (const topico of topicosPendentes) {
      this.queue.adicionar(topico.id, () => this.processarTopico(topico));
    }

    // Aguardar conclusão
    this.queue.on('fila-vazia', async () => {
      this.logger.info('===== PROCESSAMENTO CONCLUÍDO =====');
      this.processando = false;
      
      // Gerar relatório final
      await this.gerarRelatorioFinal();
      
      if (this.onComplete) this.onComplete();
    });

    // Tratar erros que devem abortar todo o processamento
    this.queue.on('tarefa-erro', (topicoId, err) => {
      if (shouldAbort(err)) {
        this.logger.error(
          `Erro crítico, abortando processamento: ${err.message}`,
          topicoId
        );
        this.pausar();
        if (this.onError) this.onError(err);
      }
    });
  }

  /**
   * Processa um tópico individual (geração → revisão → salvamento)
   */
  async processarTopico(topico) {
    const topicoId = topico.id;
    const timestampInicio = Date.now();

    try {
      this.logger.info(`>>> Iniciando processamento`, topicoId);

      // Atualizar state
      await this.stateManager.atualizarTopico(topicoId, {
        status: 'gerando'
      });
      this.notificarProgresso();

      // Gerar HTML
      const resultadoGeracao = await this.generator.gerar(topico, topicoId);
      let htmlAtual = resultadoGeracao.conteudo;
      let tokensUsados = {
        geracao_input: resultadoGeracao.tokens.input,
        geracao_output: resultadoGeracao.tokens.output,
        revisao_input: 0,
        revisao_output: 0
      };

      // Adicionar ao histórico
      await this.stateManager.adicionarHistorico(topicoId, {
        tentativa: topico.tentativas_revisao + 1,
        acao: 'geracao',
        tokens: resultadoGeracao.tokens
      });

      // Loop de revisão (até 3 tentativas)
      const maxTentativas = this.config.processamento?.max_tentativas_revisao || 3;
      let aprovado = false;
      let ultimoFeedback = null;

      for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
        // Atualizar state
        await this.stateManager.atualizarTopico(topicoId, {
          status: 'em_revisao',
          tentativas_revisao: tentativa
        });
        this.notificarProgresso();

        // Revisar
        const resultadoRevisao = await this.reviewer.revisar(
          htmlAtual,
          topico,
          topicoId
        );

        ultimoFeedback = resultadoRevisao.feedback;
        tokensUsados.revisao_input += resultadoRevisao.tokens.input;
        tokensUsados.revisao_output += resultadoRevisao.tokens.output;

        // Adicionar ao histórico
        await this.stateManager.adicionarHistorico(topicoId, {
          tentativa,
          acao: 'revisao',
          resultado: ultimoFeedback.aprovado ? 'aprovado' : 'reprovado',
          pontuacao: ultimoFeedback.pontuacao_geral,
          tokens: resultadoRevisao.tokens
        });

        // Se aprovado, prosseguir para salvamento
        if (ultimoFeedback.aprovado) {
          aprovado = true;
          break;
        }

        // Se reprovado e ainda há tentativas, gerar correção
        if (tentativa < maxTentativas) {
          this.logger.warn(
            `Reprovado, gerando correção (tentativa ${tentativa}/${maxTentativas})`,
            topicoId
          );

          await this.stateManager.atualizarTopico(topicoId, {
            status: 'corrigindo',
            ultimo_feedback: ultimoFeedback
          });
          this.notificarProgresso();

          const resultadoCorrecao = await this.generator.gerarCorrecao(
            topico,
            topicoId,
            htmlAtual,
            ultimoFeedback
          );

          htmlAtual = resultadoCorrecao.conteudo;
          tokensUsados.geracao_input += resultadoCorrecao.tokens.input;
          tokensUsados.geracao_output += resultadoCorrecao.tokens.output;

          await this.stateManager.adicionarHistorico(topicoId, {
            tentativa: tentativa + 1,
            acao: 'geracao',
            tokens: resultadoCorrecao.tokens
          });
        }
      }

      // Forçar salvamento após 3 tentativas (mesmo se reprovado)
      if (!aprovado) {
        this.logger.warn(
          `Máximo de tentativas atingido. Forçando salvamento.`,
          topicoId
        );
      }

      // Salvar arquivo
      await this.stateManager.atualizarTopico(topicoId, {
        status: 'salvando'
      });
      this.notificarProgresso();

      const nomeArquivo = NamingUtils.gerarNomeArquivo(
        this.config.projeto.radical_arquivo,
        topico.indice,
        topico.nome_completo,
        this.config.nomenclatura
      );

      const caminhoArquivo = await this.fileStorage.salvarGuia(
        nomeArquivo,
        htmlAtual
      );

      this.logger.info(`💾 Arquivo salvo: ${nomeArquivo}`, topicoId);

      // Calcular tempo decorrido
      const tempoDecorridoMs = Date.now() - timestampInicio;

      // Atualizar state final
      await this.stateManager.atualizarTopico(topicoId, {
        status: 'concluido',
        nome_arquivo: nomeArquivo,
        tokens_usados: tokensUsados,
        tempo_decorrido_ms: tempoDecorridoMs,
        ultimo_feedback: ultimoFeedback
      });

      this.logger.info(
        `✓ Tópico concluído (${Math.round(tempoDecorridoMs / 1000)}s)`,
        topicoId
      );

      this.notificarProgresso();

    } catch (err) {
      this.logger.error(
        `✗ Erro ao processar tópico: ${err.message}`,
        topicoId,
        { erro: err.message, stack: err.stack }
      );

      // Marcar como erro fatal
      await this.stateManager.atualizarTopico(topicoId, {
        status: 'erro_fatal',
        erro: {
          message: err.message,
          code: err.code,
          timestamp: new Date().toISOString()
        }
      });

      this.notificarProgresso();

      // Se é erro que deve abortar, propagar
      if (shouldAbort(err)) {
        throw err;
      }
    }
  }

  /**
   * Pausa processamento
   */
  pausar() {
    this.logger.info('Pausando processamento...');
    this.devePausar = true;
    this.queue.pausar();
    this.stateManager.pausar();
  }

  /**
   * Retoma processamento
   */
  retomar() {
    this.logger.info('Retomando processamento...');
    this.devePausar = false;
    this.queue.retomar();
    this.stateManager.retomar();
  }

  /**
   * Notifica progresso (para interface)
   */
  notificarProgresso() {
    if (this.onProgress) {
      const snapshot = this.stateManager.getSnapshot();
      this.onProgress(snapshot);
    }
  }

  /**
   * Gera relatório final
   */
  async gerarRelatorioFinal() {
    const state = this.stateManager.getSnapshot();
    const stats = state.estatisticas;

    this.logger.info('');
    this.logger.info('========================================');
    this.logger.info('          RELATÓRIO FINAL');
    this.logger.info('========================================');
    this.logger.info(`Total de tópicos: ${stats.total}`);
    this.logger.info(`Concluídos: ${stats.concluidos}`);
    this.logger.info(`Erros: ${stats.erros}`);
    this.logger.info(`Tokens totais: ${stats.tokens_totais.input + stats.tokens_totais.output}`);
    this.logger.info(`  - Input: ${stats.tokens_totais.input}`);
    this.logger.info(`  - Output: ${stats.tokens_totais.output}`);
    
    // Calcular custo total
    let custoTotal = 0;
    Object.values(state.topicos).forEach(topico => {
      if (topico.tokens_usados && topico.historico) {
        // Calcular custo baseado nos modelos usados em cada etapa
        topico.historico.forEach(entrada => {
          if (entrada.tokens) {
            const modelo = entrada.acao === 'revisao' 
              ? this.config.modelos.revisor 
              : this.config.modelos.gerador;
            
            const custo = this.llmManager.calcularCusto(
              entrada.tokens,
              modelo.provedor,
              modelo.modelo
            );
            custoTotal += custo;
          }
        });
      }
    });

    this.logger.info(`Custo estimado: $${custoTotal.toFixed(4)}`);
    this.logger.info(`Tempo total: ${Math.round(stats.tempo_total_ms / 1000)}s`);
    this.logger.info('========================================');
  }

  /**
   * Retorna status atual
   */
  getStatus() {
    return {
      processando: this.processando,
      pausado: this.devePausar,
      queue: this.queue.getStatus(),
      state: this.stateManager.getSnapshot()
    };
  }
}

module.exports = Orchestrator;