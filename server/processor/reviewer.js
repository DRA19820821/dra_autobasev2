const { InvalidJSONError, MaxRetriesExceededError, isRecoverableError } = require('../utils/errors');

class Reviewer {
  constructor(llmManager, logger, config) {
    this.llmManager = llmManager;
    this.logger = logger;
    this.config = config;
  }

  /**
   * Revisa um guia HTML gerado
   */
  async revisar(htmlGerado, topico, topicoId) {
    const contexto = {
      topico: topico.nome_completo,
      area_conhecimento: this.config.projeto.area_conhecimento
    };

    this.logger.info(
      `Enviando para revisão...`,
      topicoId
    );

    try {
      // Chamar LLM revisor
      const resultado = await this.tentarComRetry(
        () => this.llmManager.chamarRevisor(htmlGerado, contexto),
        topicoId
      );

      // Tentar parsear JSON da resposta
      const feedback = await this.extrairFeedback(
        resultado.conteudo,
        topicoId
      );

      this.logger.info(
        `Revisão concluída: ${feedback.aprovado ? 'APROVADO' : 'REPROVADO'} (pontuação: ${feedback.pontuacao_geral})`,
        topicoId,
        { 
          aprovado: feedback.aprovado,
          pontuacao: feedback.pontuacao_geral,
          tokens: resultado.tokens
        }
      );

      return {
        feedback,
        tokens: resultado.tokens
      };
    } catch (err) {
      this.logger.error(
        `Erro na revisão: ${err.message}`,
        topicoId,
        { erro: err.message }
      );
      throw err;
    }
  }

  /**
   * Extrai e valida JSON do feedback do revisor
   * Tenta reformatar se JSON inválido (até 3 vezes)
   */
  async extrairFeedback(conteudo, topicoId, tentativa = 1) {
    const maxTentativas = this.config.processamento?.max_tentativas_reformatacao || 3;

    try {
      // Tentar extrair JSON da resposta
      const jsonMatch = conteudo.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new InvalidJSONError(
          'Nenhum JSON encontrado na resposta',
          conteudo
        );
      }

      const feedback = JSON.parse(jsonMatch[0]);

      // Validar estrutura do feedback
      this.validarFeedback(feedback);

      return feedback;
    } catch (err) {
      // Se é erro de JSON e ainda há tentativas, solicitar reformatação
      if ((err instanceof SyntaxError || err instanceof InvalidJSONError) && 
          tentativa < maxTentativas) {
        
        this.logger.warn(
          `JSON inválido, solicitando reformatação (${tentativa}/${maxTentativas})`,
          topicoId,
          { tentativa }
        );

        // Solicitar reformatação
        const resultadoReformatacao = await this.llmManager.solicitarReformatacao(
          conteudo,
          tentativa
        );

        // Tentar novamente com a resposta reformatada
        return this.extrairFeedback(
          resultadoReformatacao.conteudo,
          topicoId,
          tentativa + 1
        );
      }

      // Se esgotou tentativas ou é outro tipo de erro
      if (tentativa >= maxTentativas) {
        throw new MaxRetriesExceededError(
          'reformatação de JSON do revisor',
          maxTentativas,
          { ultimaResposta: conteudo }
        );
      }

      throw err;
    }
  }

  /**
   * Valida estrutura do feedback
   */
  validarFeedback(feedback) {
    const camposObrigatorios = [
      'aprovado',
      'pontuacao_geral',
      'problemas',
      'sugestoes_melhoria'
    ];

    for (const campo of camposObrigatorios) {
      if (!(campo in feedback)) {
        throw new InvalidJSONError(
          `Campo obrigatório ausente: ${campo}`,
          JSON.stringify(feedback)
        );
      }
    }

    // Validar tipos
    if (typeof feedback.aprovado !== 'boolean') {
      throw new InvalidJSONError(
        'Campo "aprovado" deve ser boolean',
        JSON.stringify(feedback)
      );
    }

    if (typeof feedback.pontuacao_geral !== 'number') {
      throw new InvalidJSONError(
        'Campo "pontuacao_geral" deve ser number',
        JSON.stringify(feedback)
      );
    }

    if (!Array.isArray(feedback.problemas)) {
      throw new InvalidJSONError(
        'Campo "problemas" deve ser array',
        JSON.stringify(feedback)
      );
    }

    if (!Array.isArray(feedback.sugestoes_melhoria)) {
      throw new InvalidJSONError(
        'Campo "sugestoes_melhoria" deve ser array',
        JSON.stringify(feedback)
      );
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

    throw ultimoErro;
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = Reviewer;