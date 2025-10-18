const OpenAI = require('openai');
const { APIError, RateLimitError, AuthenticationError, TimeoutError } = require('../../utils/errors');

class OpenAIProvider {
  constructor(apiKey, config = {}) {
    this.client = new OpenAI({ apiKey });
    this.config = {
      timeout: config.timeout || 120000,
      maxTokens: config.maxTokens || 4096,
      temperature: config.temperature || 0.7
    };
  }

  /**
   * Chama a API do OpenAI
   */
  async chamar(prompt, opcoes = {}) {
    const params = {
      model: opcoes.modelo || 'gpt-4.1',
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
      const response = await this.client.chat.completions.create(params);

      return {
        conteudo: response.choices[0].message.content,
        tokens: {
          input: response.usage.prompt_tokens,
          output: response.usage.completion_tokens
        },
        modelo: response.model,
        provider: 'openai'
      };
    } catch (err) {
      this.tratarErro(err);
    }
  }

  /**
   * Trata erros da API OpenAI
   */
  tratarErro(err) {
    // Rate limit
    if (err.status === 429) {
      throw new RateLimitError('openai', {
        originalError: err.message,
        type: err.type
      });
    }

    // Autenticação
    if (err.status === 401 || err.status === 403) {
      throw new AuthenticationError('openai', {
        originalError: err.message
      });
    }

    // Timeout
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED') {
      throw new TimeoutError('OpenAI API', {
        originalError: err.message
      });
    }

    // Erro de servidor
    if (err.status >= 500) {
      throw new APIError(
        `Erro de servidor OpenAI: ${err.message}`,
        'openai',
        err.status,
        { originalError: err.message }
      );
    }

    // Outros erros
    throw new APIError(
      `Erro OpenAI: ${err.message}`,
      'openai',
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

module.exports = OpenAIProvider;