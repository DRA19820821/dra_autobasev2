const { isRecoverableError } = require('../utils/errors');

class Generator {
  constructor(llmManager, logger, config) {
    this.llmManager = llmManager;
    this.logger = logger;
    this.config = config;
  }

  /**
   * Gera um guia HTML para um tópico
   */
  async gerar(topico, topicoId) {
    const contexto = {
      topico: topico.nome_completo,
      area_conhecimento: this.config.projeto.area_conhecimento
    };

    this.logger.info(
      `Iniciando geração...`,
      topicoId,
      { tentativa: topico.tentativas_revisao + 1 }
    );

    try {
      const resultado = await this.tentarComRetry(
        () => this.llmManager.chamarGerador('', contexto),
        topicoId
      );

      this.logger.info(
        `HTML gerado com sucesso (${resultado.tokens.output} tokens)`,
        topicoId,
        { tokens: resultado.tokens }
      );

      return resultado;
    } catch (err) {
      this.logger.error(
        `Erro na geração: ${err.message}`,
        topicoId,
        { erro: err.message, stack: err.stack }
      );
      throw err;
    }
  }

  /**
   * Gera correção após feedback do revisor
   */
  async gerarCorrecao(topico, topicoId, htmlAnterior, feedbackRevisor) {
    const contexto = {
      topico: topico.nome_completo,
      area_conhecimento: this.config.projeto.area_conhecimento
    };

    const tentativa = topico.tentativas_revisao + 1;

    this.logger.info(
      `Gerando correção (tentativa ${tentativa}/3)...`,
      topicoId,
      { tentativa }
    );

    try {
      const resultado = await this.tentarComRetry(
        () => this.llmManager.chamarCorrecao(
          htmlAnterior,
          feedbackRevisor,
          contexto,
          tentativa
        ),
        topicoId
      );

      this.logger.info(
        `Correção gerada (${resultado.tokens.output} tokens)`,
        topicoId,
        { tokens: resultado.tokens, tentativa }
      );

      return resultado;
    } catch (err) {
      this.logger.error(
        `Erro na correção: ${err.message}`,
        topicoId,
        { erro: err.message, tentativa }
      );
      throw err;
    }
  }

  /**
   * Tenta executar operação com retry em caso de erro recuperável
   */
  async tentarComRetry(operacao, topicoId, maxTentativas = 3) {
    let ultimoErro;

    for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
      try {
        return await operacao();
      } catch (err) {
        ultimoErro = err;

        // Se não é recuperável, falha imediatamente
        if (!isRecoverableError(err)) {
          throw err;
        }

        // Se ainda há tentativas, aguarda e tenta novamente
        if (tentativa < maxTentativas) {
          const delay = this.config.processamento?.delay_retry || 5;
          this.logger.warn(
            `Erro recuperável, tentando novamente em ${delay}s (${tentativa}/${maxTentativas})`,
            topicoId,
            { erro: err.message, tentativa }
          );
          await this.sleep(delay * 1000);
        }
      }
    }

    // Se chegou aqui, esgotou as tentativas
    throw ultimoErro;
  }

  /**
   * Utilitário para delay
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = Generator;