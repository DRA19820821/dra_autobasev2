require('dotenv').config({ path: './config/.env' });
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const fs = require('fs');
const yaml = require('js-yaml');
const path = require('path');

// Importar módulos
const Logger = require('./utils/logger');
const Validator = require('./utils/validator');
const StateManager = require('./storage/state');
const FileStorage = require('./storage/files');
const LLMManager = require('./llm/manager');
const Orchestrator = require('./processor/orchestrator');

// Configurações
const PORT = process.env.PORT || 3000;
const CONFIG_PATH = './config/config.yaml';
const STATE_PATH = './state.json';

// Variáveis globais
let logger;
let config;
let stateManager;
let fileStorage;
let llmManager;
let orchestrator;
let io;

// Criar app Express
const app = express();
const server = http.createServer(app);

// Middleware
app.use(express.json());
app.use(express.static('public'));

/**
 * Inicializa o sistema
 */
async function inicializar() {
  try {
    console.log('🚀 Iniciando Guia Automation...\n');

    // Carregar configuração
    console.log('📄 Carregando configuração...');
    config = yaml.load(fs.readFileSync(CONFIG_PATH, 'utf8'));
    console.log('✓ Configuração carregada\n');

    // Inicializar logger
    logger = new Logger(config.logging || {});
    logger.info('Sistema inicializado');

    // Validar configurações
    logger.info('Validando configurações...');
    const validacao = Validator.validarTudo(config, process.env);
    
    if (!validacao.valido) {
      logger.error('Erros de validação encontrados:');
      validacao.erros.forEach(erro => logger.error(`  - ${erro}`));
      process.exit(1);
    }
    logger.info('✓ Validações concluídas com sucesso');

    // Inicializar componentes
    logger.info('Inicializando componentes...');
    
    stateManager = new StateManager(STATE_PATH);
    fileStorage = new FileStorage(config);
    llmManager = new LLMManager(process.env, config);
    
    // Testar conexões com LLMs
    logger.info('Testando conexões com LLMs...');
    const conexoes = await llmManager.testarConexoes();
    for (const [provider, resultado] of Object.entries(conexoes)) {
      if (resultado.sucesso) {
        logger.info(`  ✓ ${provider}: conectado`);
      } else {
        logger.warn(`  ✗ ${provider}: ${resultado.erro}`);
      }
    }

    // Inicializar ou carregar state
    logger.info('Carregando estado...');
    const validacaoState = Validator.validarState(STATE_PATH);
    if (validacaoState.valido && validacaoState.state) {
      await stateManager.inicializar(config, false);
      logger.info('✓ Estado existente carregado');
    } else {
      await stateManager.inicializar(config, true);
      logger.info('✓ Novo estado criado');
    }

    // Criar orchestrator
    orchestrator = new Orchestrator(
      llmManager,
      stateManager,
      fileStorage,
      logger,
      config
    );

    // Configurar callbacks do orchestrator
    orchestrator.onProgress = (snapshot) => {
      // Broadcast para clientes conectados
      if (io) {
        io.emit('progress', snapshot.estatisticas);
        io.emit('topicos-update', snapshot.topicos);
      }
    };

    orchestrator.onComplete = () => {
      if (io) {
        io.emit('complete');
      }
    };

    orchestrator.onError = (err) => {
      if (io) {
        io.emit('error', { message: err.message, code: err.code });
      }
    };

    // Conectar logger ao socket.io para broadcast de logs
    logger.addListener((logData) => {
      if (io) {
        io.emit('log', logData);
      }
    });

    logger.info('✓ Sistema pronto!\n');
    
    return true;
  } catch (err) {
    console.error('❌ Erro ao inicializar:', err);
    process.exit(1);
  }
}

/**
 * Configurar rotas da API
 */
function configurarRotas() {
  // GET /api/status - Status do sistema
  app.get('/api/status', (req, res) => {
    try {
      const status = orchestrator.getStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // POST /api/iniciar - Iniciar processamento
  app.post('/api/iniciar', async (req, res) => {
    try {
      if (orchestrator.processando) {
        return res.status(400).json({ erro: 'Processamento já está em andamento' });
      }

      // Iniciar em background
      orchestrator.iniciar().catch(err => {
        logger.error(`Erro no processamento: ${err.message}`);
      });

      res.json({ mensagem: 'Processamento iniciado' });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // POST /api/pausar - Pausar processamento
  app.post('/api/pausar', (req, res) => {
    try {
      orchestrator.pausar();
      res.json({ mensagem: 'Processamento pausado' });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // POST /api/retomar - Retomar processamento
  app.post('/api/retomar', (req, res) => {
    try {
      orchestrator.retomar();
      res.json({ mensagem: 'Processamento retomado' });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // POST /api/reset - Resetar state
  app.post('/api/reset', async (req, res) => {
    try {
      if (orchestrator.processando) {
        return res.status(400).json({ erro: 'Não é possível resetar durante processamento' });
      }

      await stateManager.reset(config);
      res.json({ mensagem: 'State resetado com sucesso' });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // GET /api/topicos - Lista todos os tópicos
  app.get('/api/topicos', (req, res) => {
    try {
      const topicos = stateManager.getTodosTopicos();
      res.json(topicos);
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // GET /api/topicos/:id - Detalhes de um tópico
  app.get('/api/topicos/:id', (req, res) => {
    try {
      const state = stateManager.getSnapshot();
      const topico = state.topicos[req.params.id];
      
      if (!topico) {
        return res.status(404).json({ erro: 'Tópico não encontrado' });
      }

      res.json(topico);
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // GET /api/config - Retorna configuração (sem API keys)
  app.get('/api/config', (req, res) => {
    try {
      const configSegura = {
        projeto: config.projeto,
        modelos: {
          gerador: {
            provedor: config.modelos.gerador.provedor,
            modelo: config.modelos.gerador.modelo
          },
          revisor: {
            provedor: config.modelos.revisor.provedor,
            modelo: config.modelos.revisor.modelo
          }
        },
        processamento: config.processamento,
        nomenclatura: config.nomenclatura
      };
      res.json(configSegura);
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });
}

/**
 * Configurar WebSocket
 */
function configurarWebSocket() {
  io = socketIo(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  io.on('connection', (socket) => {
    logger.info('Cliente conectado à interface web');

    // Enviar estado inicial
    const status = orchestrator.getStatus();
    socket.emit('status-inicial', status);

    socket.on('disconnect', () => {
      logger.info('Cliente desconectado');
    });
  });
}

/**
 * Iniciar servidor
 */
async function iniciarServidor() {
  await inicializar();
  configurarRotas();
  configurarWebSocket();

  server.listen(PORT, () => {
    logger.info(`🌐 Servidor rodando em http://localhost:${PORT}`);
    logger.info('Acesse a interface web no navegador');
    logger.info('Pressione Ctrl+C para encerrar');
  });
}

// Tratamento de erros não capturados
process.on('uncaughtException', (err) => {
  console.error('Erro não capturado:', err);
  if (logger) logger.error(`Erro não capturado: ${err.message}`);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Promise rejection não tratada:', reason);
  if (logger) logger.error(`Promise rejection: ${reason}`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\n🛑 Encerrando servidor...');
  
  if (orchestrator && orchestrator.processando) {
    logger.info('Pausando processamento...');
    orchestrator.pausar();
    await orchestrator.queue.aguardarTodas();
  }

  logger.info('Servidor encerrado');
  process.exit(0);
});

// Iniciar
iniciarServidor().catch(err => {
  console.error('Erro fatal:', err);
  process.exit(1);
});