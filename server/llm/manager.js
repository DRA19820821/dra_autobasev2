const AnthropicProvider = require('./providers/anthropic');
const OpenAIProvider = require('./providers/openai');
const GeminiProvider = require('./providers/gemini');
const DeepSeekProvider = require('./providers/deepseek');
const { ValidationError } = require('../utils/errors');

class LLMManager {
  constructor(env, config) {
    this.env = env;
    this.config = config;
    this.providers = {};
    this.inicializarProviders();
  }

  /**
   * Inicializa os providers baseado nas API keys disponíveis
   */
  inicializarProviders() {
    const timeout = parseInt(this.env.REQUEST_TIMEOUT) || 120000;

    // Anthropic
    if (this.env.ANTHROPIC_API_KEY) {
      this.providers.anthropic = new AnthropicProvider(
        this.env.ANTHROPIC_API_KEY,
        { timeout }
      );
    }

    // OpenAI
    if (this.env.OPENAI_API_KEY) {
      this.providers.openai = new OpenAIProvider(
        this.env.OPENAI_API_KEY,
        { timeout }
      );
    }

    // Google (Gemini)
    if (this.env.GOOGLE_API_KEY) {
      this.providers.google = new GeminiProvider(
        this.env.GOOGLE_API_KEY,
        { timeout }
      );
    }

    // DeepSeek
    if (this.env.DEEPSEEK_API_KEY) {
      this.providers.deepseek = new DeepSeekProvider(
        this.env.DEEPSEEK_API_KEY,
        { timeout }
      );
    }
  }

  /**
   * Obtém provider específico
   */
  getProvider(providerName) {
    const provider = this.providers[providerName];
    if (!provider) {
      throw new ValidationError(
        `Provider não disponível: ${providerName}. Verifique se a API key está configurada.`,
        { providerName }
      );
    }
    return provider;
  }

  /**
   * Chama o LLM gerador
   */
  async chamarGerador(prompt, contexto = {}) {
    const configGerador = this.config.modelos.gerador;
    const provider = this.getProvider(configGerador.provedor);

    // Substituir placeholders no prompt
    const promptProcessado = this.processarPrompt(
      this.config.prompts.gerador,
      contexto
    );

    const opcoes = {
      modelo: configGerador.modelo,
      temperatura: configGerador.temperatura,
      maxTokens: configGerador.max_tokens
    };

    const resultado = await provider.chamar(promptProcessado, opcoes);
    
    return {
      ...resultado,
      tipo: 'geracao'
    };
  }

  /**
   * Chama o LLM revisor
   */
  async chamarRevisor(htmlGerado, contexto = {}) {
    const configRevisor = this.config.modelos.revisor;
    const provider = this.getProvider(configRevisor.provedor);

    // Preparar prompt do revisor com o HTML
    const promptRevisor = this.processarPrompt(
      this.config.prompts.revisor,
      contexto
    );

    const promptCompleto = `${promptRevisor}\n\n===== HTML A SER REVISADO =====\n\n${htmlGerado}`;

    const opcoes = {
      modelo: configRevisor.modelo,
      temperatura: configRevisor.temperatura || 0.3,
      maxTokens: configRevisor.max_tokens || 2048
    };

    const resultado = await provider.chamar(promptCompleto, opcoes);
    
    return {
      ...resultado,
      tipo: 'revisao'
    };
  }

  /**
   * Chama gerador para correção (após reprovação do revisor)
   */
  async chamarCorrecao(htmlAnterior, feedbackRevisor, contexto, tentativa) {
    const configGerador = this.config.modelos.gerador;
    const provider = this.getProvider(configGerador.provedor);

    // Construir prompt de correção
    const promptBase = this.processarPrompt(
      this.config.prompts.gerador,
      contexto
    );

    const promptCorrecao = `${promptBase}

===== CONTEXTO DE CORREÇÃO =====
Esta é uma regeração após revisão. O conteúdo anterior foi reprovado.

TENTATIVA: ${tentativa}/3

HTML ANTERIOR:
${htmlAnterior}

FEEDBACK DO REVISOR:
${JSON.stringify(feedbackRevisor, null, 2)}

INSTRUÇÕES:
- Corrija todos os problemas apontados na seção "problemas"
- Implemente as sugestões da seção "sugestoes_melhoria"
- Mantenha o que estava bom
- Seja especialmente cuidadoso com os problemas de gravidade "crítica" e "alta"

Gere o HTML completo corrigido.`;

    const opcoes = {
      modelo: configGerador.modelo,
      temperatura: configGerador.temperatura,
      maxTokens: configGerador.max_tokens
    };

    const resultado = await provider.chamar(promptCorrecao, opcoes);
    
    return {
      ...resultado,
      tipo: 'correcao',
      tentativa
    };
  }

  /**
   * Solicita reformatação do revisor quando JSON está inválido
   */
  async solicitarReformatacao(respostaAnterior, tentativa) {
    const configRevisor = this.config.modelos.revisor;
    const provider = this.getProvider(configRevisor.provedor);

    const promptReformatacao = `Sua resposta anterior não estava no formato JSON solicitado.

Por favor, responda novamente seguindo EXATAMENTE este formato JSON:

{
  "aprovado": true,
  "pontuacao_geral": 8.5,
  "problemas": [
    {
      "categoria": "alucinacao",
      "gravidade": "alta",
      "descricao": "descrição clara do problema",
      "localizacao": "onde no texto"
    }
  ],
  "sugestoes_melhoria": [
    "sugestão objetiva"
  ],
  "observacoes": "comentários gerais"
}

RESPOSTA ANTERIOR (INVÁLIDA):
${respostaAnterior}

Responda APENAS com o JSON válido, sem texto adicional.`;

    const opcoes = {
      modelo: configRevisor.modelo,
      temperatura: 0.1, // Baixa para ser mais determinístico
      maxTokens: configRevisor.max_tokens || 2048
    };

    const resultado = await provider.chamar(promptReformatacao, opcoes);
    
    return {
      ...resultado,
      tipo: 'reformatacao',
      tentativa
    };
  }

  /**
   * Processa prompt substituindo placeholders
   */
  processarPrompt(template, contexto) {
    let prompt = template;
    
    // Substituir variáveis do contexto
    Object.keys(contexto).forEach(key => {
      const placeholder = `{${key.toUpperCase()}}`;
      prompt = prompt.replace(new RegExp(placeholder, 'g'), contexto[key]);
    });

    // Substituir variáveis globais da config
    prompt = prompt.replace(/{AREA_CONHECIMENTO}/g, this.config.projeto.area_conhecimento);
    
    return prompt;
  }

  /**
   * Testa conexão com os providers necessários
   */
  async testarConexoes() {
    const resultados = {};
    const provedoresNecessarios = new Set([
      this.config.modelos.gerador.provedor,
      this.config.modelos.revisor.provedor
    ]);

    for (const providerName of provedoresNecessarios) {
      const provider = this.providers[providerName];
      if (provider) {
        resultados[providerName] = await provider.testarConexao();
      } else {
        resultados[providerName] = {
          sucesso: false,
          erro: 'Provider não inicializado (API key ausente?)'
        };
      }
    }

    return resultados;
  }

  /**
   * Calcula custo estimado baseado em tokens
   */
  calcularCusto(tokens, provedor, modelo) {
    // Tabela de preços ($/1M tokens) - out/2025
    const precos = {
      anthropic: {
        'claude-opus-4': { input: 15.00, output: 75.00 },
        'claude-opus-4-20250514': { input: 15.00, output: 75.00 },
        'claude-sonnet-4-5': { input: 3.00, output: 15.00 },
        'claude-sonnet-4-5-20250929': { input: 3.00, output: 15.00 }
      },
      openai: {
        'gpt-4.1': { input: 10.00, output: 30.00 },
        'gpt-4-turbo': { input: 10.00, output: 30.00 },
        'gpt-3.5-turbo': { input: 0.50, output: 1.50 }
      },
      google: {
        'gemini-2.5-pro': { input: 1.25, output: 5.00 },
        'gemini-2.0-flash': { input: 0.10, output: 0.40 },
        'gemini-pro': { input: 0.50, output: 1.50 }
      },
      deepseek: {
        'deepseek-reasoner': { input: 0.55, output: 2.19 },
        'deepseek-chat': { input: 0.14, output: 0.28 }
      }
    };

    const modeloPrecos = precos[provedor]?.[modelo];
    if (!modeloPrecos) {
      return 0; // Preço desconhecido
    }

    const custoInput = (tokens.input / 1000000) * modeloPrecos.input;
    const custoOutput = (tokens.output / 1000000) * modeloPrecos.output;

    return custoInput + custoOutput;
  }
}

module.exports = LLMManager;