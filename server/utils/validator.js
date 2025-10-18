const fs = require('fs');
const path = require('path');
const { ValidationError } = require('./errors');

class Validator {
  /**
   * Valida todas as configurações necessárias antes de iniciar
   * @param {object} config - Configuração completa do sistema
   * @param {object} env - Variáveis de ambiente
   * @returns {object} { valido: boolean, erros: string[] }
   */
  static validarTudo(config, env) {
    const erros = [];

    // Validar API Keys
    const errosApiKeys = this.validarApiKeys(config.modelos, env);
    erros.push(...errosApiKeys);

    // Validar configuração
    const errosConfig = this.validarConfig(config);
    erros.push(...errosConfig);

    // Validar sistema de arquivos
    const errosFs = this.validarSistemaArquivos(config.projeto);
    erros.push(...errosFs);

    // Validar tópicos
    const errosTopicos = this.validarTopicos(config.topicos);
    erros.push(...errosTopicos);

    return {
      valido: erros.length === 0,
      erros
    };
  }

  /**
   * Valida se as API keys necessárias estão presentes
   */
  static validarApiKeys(modelos, env) {
    const erros = [];
    const provedoresNecessarios = new Set();

    // Identificar provedores usados
    if (modelos.gerador) provedoresNecessarios.add(modelos.gerador.provedor);
    if (modelos.revisor) provedoresNecessarios.add(modelos.revisor.provedor);

    // Mapear provedores para suas env vars
    const keyMap = {
      'anthropic': 'ANTHROPIC_API_KEY',
      'openai': 'OPENAI_API_KEY',
      'google': 'GOOGLE_API_KEY',
      'deepseek': 'DEEPSEEK_API_KEY'
    };

    // Verificar cada provedor necessário
    provedoresNecessarios.forEach(provedor => {
      const keyName = keyMap[provedor];
      if (!keyName) {
        erros.push(`Provedor desconhecido: ${provedor}`);
        return;
      }

      if (!env[keyName] || env[keyName].trim() === '') {
        erros.push(`API key não encontrada para ${provedor}: ${keyName}`);
      }
    });

    return erros;
  }

  /**
   * Valida a configuração geral
   */
  static validarConfig(config) {
    const erros = [];

    // Validar projeto
    if (!config.projeto) {
      erros.push('Seção "projeto" não encontrada na configuração');
      return erros;
    }

    if (!config.projeto.area_conhecimento || config.projeto.area_conhecimento.trim() === '') {
      erros.push('Campo "area_conhecimento" não pode estar vazio');
    }

    if (!config.projeto.radical_arquivo || config.projeto.radical_arquivo.trim() === '') {
      erros.push('Campo "radical_arquivo" não pode estar vazio');
    }

    if (!config.projeto.pasta_saida || config.projeto.pasta_saida.trim() === '') {
      erros.push('Campo "pasta_saida" não pode estar vazio');
    }

    // Validar modelos
    if (!config.modelos) {
      erros.push('Seção "modelos" não encontrada na configuração');
      return erros;
    }

    const modelosValidos = this.validarModelos(config.modelos);
    erros.push(...modelosValidos);

    // Validar prompts
    if (!config.prompts) {
      erros.push('Seção "prompts" não encontrada na configuração');
    } else {
      if (!config.prompts.gerador || config.prompts.gerador.trim() === '') {
        erros.push('Prompt do gerador não pode estar vazio');
      }
      if (!config.prompts.revisor || config.prompts.revisor.trim() === '') {
        erros.push('Prompt do revisor não pode estar vazio');
      }
    }

    return erros;
  }

  /**
   * Valida configuração dos modelos
   */
  static validarModelos(modelos) {
    const erros = [];
    const provedoresValidos = ['anthropic', 'openai', 'google', 'deepseek'];

    // Modelos válidos por provedor (outubro 2025)
    const modelosValidos = {
      'anthropic': [
        'claude-opus-4-20250514',
        'claude-sonnet-4-5-20250929',
        'claude-opus-4',
        'claude-sonnet-4-5'
      ],
      'openai': [
        'gpt-4.1',
        'gpt-4-turbo',
        'gpt-3.5-turbo'
      ],
      'google': [
        'gemini-2.5-pro',
        'gemini-2.0-flash',
        'gemini-pro'
      ],
      'deepseek': [
        'deepseek-reasoner',
        'deepseek-chat'
      ]
    };

    // Validar gerador
    if (!modelos.gerador) {
      erros.push('Configuração do gerador não encontrada');
    } else {
      if (!provedoresValidos.includes(modelos.gerador.provedor)) {
        erros.push(`Provedor inválido para gerador: ${modelos.gerador.provedor}`);
      }
      if (!modelos.gerador.modelo) {
        erros.push('Modelo do gerador não especificado');
      }
    }

    // Validar revisor
    if (!modelos.revisor) {
      erros.push('Configuração do revisor não encontrada');
    } else {
      if (!provedoresValidos.includes(modelos.revisor.provedor)) {
        erros.push(`Provedor inválido para revisor: ${modelos.revisor.provedor}`);
      }
      if (!modelos.revisor.modelo) {
        erros.push('Modelo do revisor não especificado');
      }
    }

    return erros;
  }

  /**
   * Valida sistema de arquivos
   */
  static validarSistemaArquivos(projeto) {
    const erros = [];
    const pastaSaida = projeto.pasta_saida;

    try {
      // Verificar se pasta existe ou pode ser criada
      if (!fs.existsSync(pastaSaida)) {
        try {
          fs.mkdirSync(pastaSaida, { recursive: true });
        } catch (err) {
          erros.push(`Não foi possível criar pasta de saída: ${err.message}`);
          return erros;
        }
      }

      // Verificar permissão de escrita
      const testFile = path.join(pastaSaida, '.write-test');
      try {
        fs.writeFileSync(testFile, 'test');
        fs.unlinkSync(testFile);
      } catch (err) {
        erros.push(`Sem permissão de escrita na pasta de saída: ${err.message}`);
      }

      // Verificar espaço em disco (básico)
      // Nota: fs.statfs não está disponível em todas as plataformas
      // Este é um check simplificado

    } catch (err) {
      erros.push(`Erro ao validar sistema de arquivos: ${err.message}`);
    }

    return erros;
  }

  /**
   * Valida lista de tópicos
   */
  static validarTopicos(topicos) {
    const erros = [];

    if (!Array.isArray(topicos)) {
      erros.push('Tópicos devem ser um array');
      return erros;
    }

    if (topicos.length === 0) {
      erros.push('Lista de tópicos está vazia');
      return erros;
    }

    // Verificar duplicatas
    const topicosSet = new Set();
    const duplicatas = [];

    topicos.forEach((topico, index) => {
      if (typeof topico !== 'string' || topico.trim() === '') {
        erros.push(`Tópico ${index + 1} é inválido (deve ser string não vazia)`);
      }

      if (topicosSet.has(topico.trim())) {
        duplicatas.push(topico);
      }
      topicosSet.add(topico.trim());
    });

    if (duplicatas.length > 0) {
      erros.push(`Tópicos duplicados encontrados: ${duplicatas.join(', ')}`);
    }

    return erros;
  }

  /**
   * Valida state.json se existir
   */
  static validarState(statePath) {
    if (!fs.existsSync(statePath)) {
      return { valido: true, state: null };
    }

    try {
      const stateContent = fs.readFileSync(statePath, 'utf8');
      const state = JSON.parse(stateContent);
      
      // Validação básica da estrutura
      if (!state.versao || !state.topicos) {
        return {
          valido: false,
          erro: 'state.json tem estrutura inválida',
          state: null
        };
      }

      return { valido: true, state };
    } catch (err) {
      return {
        valido: false,
        erro: `Erro ao ler state.json: ${err.message}`,
        state: null
      };
    }
  }
}

module.exports = Validator;