const { GoogleGenerativeAI } = require('@google/generative-ai');
const { APIError, RateLimitError, AuthenticationError, TimeoutError } = require('../../utils/errors');

class GeminiProvider {
  constructor(apiKey, config = {}) {
    this.client = new GoogleGenerativeAI(apiKey);
    this.config = {
      timeout: config.timeout || 120000,
      maxTokens: config.maxTokens || 4096,
      temperature: config.temperature || 0.7
    };
  }

  /**
   * Chama a API do Gemini
   */
  async chamar(prompt, opcoes = {}) {
    const modelName = opcoes.modelo || 'gemini-2.5-pro';
    const model = this.client.getGenerativeModel({ model: modelName });

    const generationConfig = {
      maxOutputTokens: opcoes.maxTokens || this.config.maxTokens,
      temperature: opcoes.temperatura !== undefined ? opcoes.temperatura : this.config.temperature,
    };

    try {
      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig
      });

      const response = result.response;
      const text = response.text();

      // Gemini não retorna usage de forma consistente em todas as versões
      // Fazendo estimativa aproximada
      const estimatedInputTokens = Math.ceil(prompt.length / 4);
      const estimatedOutputTokens = Math.ceil(text.length / 4);

      return {
        conteudo: text,
        tokens: {
          input: estimatedInputTokens,
          output: estimatedOutputTokens
        },
        modelo: modelName,
        provider: 'google'
      };
    } catch (err) {
      this.tratarErro(err);
    }
  }

  /**
   * Trata erros da API Gemini
   */
  tratarErro(err) {
    const errorMessage = err.message || String(err);

    // Rate limit
    if (errorMessage.includes('429') || errorMessage.includes('quota')) {
      throw new RateLimitError('google', {
        originalError: errorMessage
      });
    }

    // Autenticação
    if (errorMessage.includes('401') || errorMessage.includes('403') || 
        errorMessage.includes('API key') || errorMessage.includes('authentication')) {
      throw new AuthenticationError('google', {
        originalError: errorMessage
      });
    }

    // Timeout
    if (errorMessage.includes('timeout') || errorMessage.includes('ETIMEDOUT')) {
      throw new TimeoutError('Google Gemini API', {
        originalError: errorMessage
      });
    }

    // Erro de servidor
    if (errorMessage.includes('500') || errorMessage.includes('503')) {
      throw new APIError(
        `Erro de servidor Google: ${errorMessage}`,
        'google',
        500,
        { originalError: errorMessage }
      );
    }

    // Outros erros
    throw new APIError(
      `Erro Google Gemini: ${errorMessage}`,
      'google',
      0,
      { originalError: errorMessage }
    );
  }

  /**
   * Testa conexão com a API
   */
  async testarConexao() {
    try {
      await this.chamar('Responda apenas "ok"', {
        maxTokens: 10
      });
      return { sucesso: true };
    } catch (err) {
      return {
        sucesso: false,
        erro: err.message
      };
    }
  }
}

module.exports = GeminiProvider;