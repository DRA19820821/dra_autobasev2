const EventEmitter = require('events');

class Queue extends EventEmitter {
  constructor(maxParalelo = 3) {
    super();
    this.maxParalelo = maxParalelo;
    this.emProcessamento = new Map(); // topicoId -> Promise
    this.fila = []; // Array de tarefas aguardando
    this.pausado = false;
  }

  /**
   * Adiciona tarefa à fila
   */
  adicionar(topicoId, tarefa) {
    this.fila.push({ topicoId, tarefa });
    this.processar();
  }

  /**
   * Processa fila respeitando limite de paralelismo
   */
  async processar() {
    // Se pausado ou já está no limite, não processa
    if (this.pausado || this.emProcessamento.size >= this.maxParalelo) {
      return;
    }

    // Se não há tarefas, não processa
    if (this.fila.length === 0) {
      // Se também não há nada em processamento, fila está vazia
      if (this.emProcessamento.size === 0) {
        this.emit('fila-vazia');
      }
      return;
    }

    // Pegar próxima tarefa
    const item = this.fila.shift();
    const { topicoId, tarefa } = item;

    // Criar promise de processamento
    const promise = this.executarTarefa(topicoId, tarefa);
    this.emProcessamento.set(topicoId, promise);

    // Emitir evento
    this.emit('tarefa-iniciada', topicoId);

    // Quando terminar, remover do processamento e tentar processar próxima
    promise
      .then(() => {
        this.emProcessamento.delete(topicoId);
        this.emit('tarefa-concluida', topicoId);
        this.processar(); // Tentar processar próxima
      })
      .catch((err) => {
        this.emProcessamento.delete(topicoId);
        this.emit('tarefa-erro', topicoId, err);
        this.processar(); // Tentar processar próxima mesmo com erro
      });

    // Tentar processar mais tarefas se ainda há espaço
    if (this.emProcessamento.size < this.maxParalelo) {
      this.processar();
    }
  }

  /**
   * Executa uma tarefa
   */
  async executarTarefa(topicoId, tarefa) {
    try {
      return await tarefa();
    } catch (err) {
      throw err;
    }
  }

  /**
   * Pausa processamento da fila
   */
  pausar() {
    this.pausado = true;
    this.emit('pausado');
  }

  /**
   * Retoma processamento da fila
   */
  retomar() {
    this.pausado = false;
    this.emit('retomado');
    this.processar();
  }

  /**
   * Limpa fila de tarefas aguardando
   */
  limpar() {
    this.fila = [];
    this.emit('fila-limpa');
  }

  /**
   * Aguarda todas as tarefas em processamento terminarem
   */
  async aguardarTodas() {
    const promises = Array.from(this.emProcessamento.values());
    await Promise.allSettled(promises);
  }

  /**
   * Retorna status atual da fila
   */
  getStatus() {
    return {
      emProcessamento: this.emProcessamento.size,
      aguardando: this.fila.length,
      pausado: this.pausado,
      maxParalelo: this.maxParalelo
    };
  }

  /**
   * Retorna IDs dos tópicos em processamento
   */
  getEmProcessamento() {
    return Array.from(this.emProcessamento.keys());
  }

  /**
   * Retorna IDs dos tópicos aguardando
   */
  getAguardando() {
    return this.fila.map(item => item.topicoId);
  }

  /**
   * Verifica se tópico específico está em processamento
   */
  estaProcessando(topicoId) {
    return this.emProcessamento.has(topicoId);
  }

  /**
   * Verifica se tópico está aguardando na fila
   */
  estaAguardando(topicoId) {
    return this.fila.some(item => item.topicoId === topicoId);
  }
}

module.exports = Queue;