const removeAccents = require('remove-accents');

class NamingUtils {
  /**
   * Gera o nome do arquivo HTML baseado no radical, índice e tópico
   * @param {string} radical - Radical do arquivo (ex: "dConst")
   * @param {number} indice - Índice do tópico (0-based)
   * @param {string} topico - Nome completo do tópico
   * @param {object} config - Configurações de nomenclatura
   * @returns {string} Nome do arquivo (ex: "dConst01_DirGarFun.html")
   */
  static gerarNomeArquivo(radical, indice, topico, config = {}) {
    const defaultConfig = {
      remover_acentos: true,
      max_caracteres: 40,
      digitos_numeracao: 2
    };

    const cfg = { ...defaultConfig, ...config };

    // Gerar número com zero padding
    const numero = String(indice + 1).padStart(cfg.digitos_numeracao, '0');

    // Abreviar tópico
    const abreviacao = this.abreviarTopico(topico, cfg.max_caracteres, cfg.remover_acentos);

    return `${radical}${numero}_${abreviacao}.html`;
  }

  /**
   * Abrevia o tópico seguindo as regras:
   * - Primeiras 3 letras de cada palavra
   * - Capitaliza primeira letra de cada grupo
   * - Remove acentos (se configurado)
   * - Limita ao máximo de caracteres
   * @param {string} topico - Tópico completo
   * @param {number} maxCaracteres - Máximo de caracteres
   * @param {boolean} removerAcentos - Se deve remover acentos
   * @returns {string} Tópico abreviado
   */
  static abreviarTopico(topico, maxCaracteres = 40, removerAcentos = true) {
    // Limpar e normalizar
    let texto = topico.trim();
    
    // Remover acentos se configurado
    if (removerAcentos) {
      texto = removeAccents(texto);
    }

    // Remover caracteres especiais, exceto espaços e hífens
    texto = texto.replace(/[^\w\s-]/g, '');
    
    // Dividir em palavras
    const palavras = texto.split(/[\s-]+/).filter(p => p.length > 0);

    // Abreviar cada palavra (primeiras 3 letras, capitalizada)
    const abreviacoes = palavras.map(palavra => {
      const abrev = palavra.substring(0, 3);
      return abrev.charAt(0).toUpperCase() + abrev.slice(1).toLowerCase();
    });

    // Juntar e limitar caracteres
    let resultado = abreviacoes.join('');
    
    if (resultado.length > maxCaracteres) {
      resultado = resultado.substring(0, maxCaracteres);
    }

    return resultado;
  }

  /**
   * Valida se um nome de tópico é válido
   * @param {string} topico - Nome do tópico
   * @returns {object} { valido: boolean, erro: string }
   */
  static validarTopico(topico) {
    if (!topico || typeof topico !== 'string') {
      return { valido: false, erro: 'Tópico deve ser uma string não vazia' };
    }

    if (topico.trim().length === 0) {
      return { valido: false, erro: 'Tópico não pode ser vazio' };
    }

    if (topico.length > 200) {
      return { valido: false, erro: 'Tópico muito longo (máximo 200 caracteres)' };
    }

    return { valido: true };
  }

  /**
   * Gera um ID único para o tópico (usado como chave no state)
   * @param {string} radical - Radical do arquivo
   * @param {number} indice - Índice do tópico
   * @param {string} topico - Nome completo do tópico
   * @param {object} config - Configurações de nomenclatura
   * @returns {string} ID único (ex: "dConst01_DirGarFun")
   */
  static gerarIdTopico(radical, indice, topico, config = {}) {
    const nomeArquivo = this.gerarNomeArquivo(radical, indice, topico, config);
    return nomeArquivo.replace('.html', '');
  }
}

module.exports = NamingUtils;