const Anthropic = require('@anthropic-ai/sdk');
const { APIError, RateLimitError, AuthenticationError, TimeoutError } = require('../../utils/errors');

class AnthropicProvider {
  constructor(apiKey, config = {}) {
    this.client = new Anthropic({ apiKey });
    this.config = {
      timeout: config.timeout || 120000,
      maxTokens: config.maxTokens || 4096,
      temperature: config.temperature || 0.7
    };
  }

  /**
   * Chama a API do Claude
   */
  async chamar(prompt, opcoes = {}) {
    const params = {
      model: opcoes.modelo || 'claude-sonnet-4-5-20250929',
      max_tokens: opcoes.maxTokens || this.config.maxTokens,
      temperature: opcoes.temperatura !== undefined ? opcoes.temperatura : this.config.temperature,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    };

    try {
      const response = await this.client.messages.create(params);

      return {
        conteudo: response.content[0].text,
        tokens: {
          input: response.usage.input_tokens,
          output: response.usage.output_tokens
        },
        modelo: response.model,
        provider: 'anthropic'
      };
    } catch (err) {
      this.tratarErro(err);
    }
  }

  /**
   * Trata erros da API Anthropic
   */
  tratarErro(err) {
    // Rate limit
    if (err.status === 429) {
      throw new RateLimitError('anthropic', {
        originalError: err.message,
        retryAfter: err.headers?.['retry-after']
      });
    }

    // Autenticação
    if (err.status === 401 || err.status === 403) {
      throw new AuthenticationError('anthropic', {
        originalError: err.message
      });
    }

    // Timeout
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED') {
      throw new TimeoutError('Anthropic API', {
        originalError: err.message
      });
    }

    // Erro de servidor
    if (err.status >= 500) {
      throw new APIError(
        `Erro de servidor Anthropic: ${err.message}`,
        'anthropic',
        err.status,
        { originalError: err.message }
      );
    }

    // Outros erros
    throw new APIError(
      `Erro Anthropic: ${err.message}`,
      'anthropic',
      err.status || 0,
      { originalError: err.message }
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

module.exports = AnthropicProvider;