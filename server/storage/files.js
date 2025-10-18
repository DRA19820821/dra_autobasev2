const fs = require('fs');
const path = require('path');
const { FileSystemError } = require('../utils/errors');

class FileStorage {
  constructor(config) {
    this.pastaSaida = config.projeto.pasta_saida;
    this.encoding = config.avancado?.encoding || 'utf-8';
    this.minificar = config.avancado?.minificar_html || false;
  }

  /**
   * Salva um guia HTML
   * @param {string} nomeArquivo - Nome do arquivo (ex: "dConst01_DirGarFun.html")
   * @param {string} conteudoHtml - Conteúdo HTML completo
   * @returns {string} Caminho completo do arquivo salvo
   */
  async salvarGuia(nomeArquivo, conteudoHtml) {
    try {
      // Garantir que pasta de saída existe
      if (!fs.existsSync(this.pastaSaida)) {
        fs.mkdirSync(this.pastaSaida, { recursive: true });
      }

      // Processar conteúdo se necessário
      let conteudoFinal = conteudoHtml;
      if (this.minificar) {
        conteudoFinal = this.minificarHtml(conteudoHtml);
      }

      // Caminho completo
      const caminhoCompleto = path.join(this.pastaSaida, nomeArquivo);

      // Verificar espaço em disco (básico)
      await this.verificarEspacoDisco();

      // Salvar arquivo
      fs.writeFileSync(caminhoCompleto, conteudoFinal, this.encoding);

      return caminhoCompleto;
    } catch (err) {
      if (err.code === 'ENOSPC') {
        throw new FileSystemError(
          'Disco cheio. Não há espaço suficiente para salvar o arquivo.',
          'salvar',
          { nomeArquivo }
        );
      }

      if (err.code === 'EACCES' || err.code === 'EPERM') {
        throw new FileSystemError(
          'Sem permissão para escrever arquivo.',
          'salvar',
          { nomeArquivo }
        );
      }

      throw new FileSystemError(
        `Erro ao salvar arquivo: ${err.message}`,
        'salvar',
        { nomeArquivo, originalError: err.message }
      );
    }
  }

  /**
   * Verifica se há espaço em disco suficiente
   * Esta é uma verificação simplificada
   */
  async verificarEspacoDisco() {
    try {
      // Tentar escrever arquivo de teste
      const testFile = path.join(this.pastaSaida, '.disk-test');
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);
    } catch (err) {
      if (err.code === 'ENOSPC') {
        throw new FileSystemError(
          'Disco cheio',
          'verificar_espaco'
        );
      }
    }
  }

  /**
   * Minifica HTML (remove espaços e quebras desnecessárias)
   */
  minificarHtml(html) {
    return html
      .replace(/\s+/g, ' ') // Múltiplos espaços -> um espaço
      .replace(/>\s+</g, '><') // Espaços entre tags
      .trim();
  }

  /**
   * Verifica se um arquivo existe
   */
  arquivoExiste(nomeArquivo) {
    const caminhoCompleto = path.join(this.pastaSaida, nomeArquivo);
    return fs.existsSync(caminhoCompleto);
  }

  /**
   * Lista todos os guias HTML na pasta de saída
   */
  listarGuias() {
    try {
      if (!fs.existsSync(this.pastaSaida)) {
        return [];
      }

      const arquivos = fs.readdirSync(this.pastaSaida);
      return arquivos
        .filter(arquivo => arquivo.endsWith('.html'))
        .map(arquivo => ({
          nome: arquivo,
          caminho: path.join(this.pastaSaida, arquivo),
          tamanho: fs.statSync(path.join(this.pastaSaida, arquivo)).size,
          modificado: fs.statSync(path.join(this.pastaSaida, arquivo)).mtime
        }));
    } catch (err) {
      throw new FileSystemError(
        `Erro ao listar guias: ${err.message}`,
        'listar'
      );
    }
  }

  /**
   * Lê o conteúdo de um guia HTML
   */
  lerGuia(nomeArquivo) {
    try {
      const caminhoCompleto = path.join(this.pastaSaida, nomeArquivo);
      return fs.readFileSync(caminhoCompleto, this.encoding);
    } catch (err) {
      throw new FileSystemError(
        `Erro ao ler guia: ${err.message}`,
        'ler',
        { nomeArquivo }
      );
    }
  }

  /**
   * Deleta um guia HTML
   */
  deletarGuia(nomeArquivo) {
    try {
      const caminhoCompleto = path.join(this.pastaSaida, nomeArquivo);
      if (fs.existsSync(caminhoCompleto)) {
        fs.unlinkSync(caminhoCompleto);
        return true;
      }
      return false;
    } catch (err) {
      throw new FileSystemError(
        `Erro ao deletar guia: ${err.message}`,
        'deletar',
        { nomeArquivo }
      );
    }
  }

  /**
   * Cria backup da pasta de saída
   */
  async criarBackup() {
    try {
      const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
      const pastaBackup = `${this.pastaSaida}_backup_${timestamp}`;

      if (!fs.existsSync(this.pastaSaida)) {
        return null;
      }

      // Copiar pasta recursivamente
      this.copiarPastaRecursivo(this.pastaSaida, pastaBackup);

      return pastaBackup;
    } catch (err) {
      throw new FileSystemError(
        `Erro ao criar backup: ${err.message}`,
        'backup'
      );
    }
  }

  /**
   * Copia pasta recursivamente
   */
  copiarPastaRecursivo(origem, destino) {
    if (!fs.existsSync(destino)) {
      fs.mkdirSync(destino, { recursive: true });
    }

    const arquivos = fs.readdirSync(origem);

    arquivos.forEach(arquivo => {
      const origemPath = path.join(origem, arquivo);
      const destinoPath = path.join(destino, arquivo);

      if (fs.statSync(origemPath).isDirectory()) {
        this.copiarPastaRecursivo(origemPath, destinoPath);
      } else {
        fs.copyFileSync(origemPath, destinoPath);
      }
    });
  }
}

module.exports = FileStorage;