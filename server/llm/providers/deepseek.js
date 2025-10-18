const OpenAI = require('openai');
const { APIError, RateLimitError, AuthenticationError, TimeoutError } = require('../../utils/errors');

class DeepSeekProvider {
  constructor(apiKey, config = {}) {
    // DeepSeek usa API compatível com OpenAI
    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://api.deepseek.com'
    });
    this.config = {
      timeout: config.timeout || 120000,
      maxTokens: config.maxTokens || 4096,
      temperature: config.temperature || 0.7
    };
  }

  /**
   * Chama a API do DeepSeek
   */
  async chamar(prompt, opcoes = {}) {
    const params = {
      model: opcoes.modelo || 'deepseek-chat',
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
          input: response.usage?.prompt_tokens || 0,
          output: response.usage?.completion_tokens || 0
        },
        modelo: response.model,
        provider: 'deepseek'
      };
    } catch (err) {
      this.tratarErro(err);
    }
  }

  /**
   * Trata erros da API DeepSeek
   */
  tratarErro(err) {
    // Rate limit
    if (err.status === 429) {
      throw new RateLimitError('deepseek', {
        originalError: err.message
      });
    }

    // Autenticação
    if (err.status === 401 || err.status === 403) {
      throw new AuthenticationError('deepseek', {
        originalError: err.message
      });
    }

    // Timeout
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED') {
      throw new TimeoutError('DeepSeek API', {
        originalError: err.message
      });
    }

    // Erro de servidor
    if (err.status >= 500) {
      throw new APIError(
        `Erro de servidor DeepSeek: ${err.message}`,
        'deepseek',
        err.status,
        { originalError: err.message }
      );
    }

    // Outros erros
    throw new APIError(
      `Erro DeepSeek: ${err.message}`,
      'deepseek',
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

module.exports = DeepSeekProvider;