# Guia Automation - Sistema de Geração Automatizada de Guias HTML

Sistema automatizado para geração de guias educacionais em HTML utilizando múltiplos provedores de LLM (Anthropic, OpenAI, Google, DeepSeek), com processo de revisão e validação automática.

## 🚀 Características

- ✅ Suporte para múltiplos provedores de LLM (Anthropic, OpenAI, Google, DeepSeek)
- ✅ Processamento paralelo configurável
- ✅ Sistema de revisão automática com até 3 tentativas
- ✅ Interface web para monitoramento em tempo real
- ✅ Logs detalhados e persistentes
- ✅ Sistema de retomada após interrupção
- ✅ Nomenclatura automática de arquivos
- ✅ Estimativa de custos por provedor

## 📋 Pré-requisitos

- Node.js >= 16.x
- NPM ou Yarn
- API keys dos provedores que pretende usar

## 🔧 Instalação

1. Clone o repositório ou extraia os arquivos

2. Instale as dependências:
```bash
npm install
```

3. Configure as API keys:
```bash
cp config/.env.template config/.env
# Edite config/.env e adicione suas API keys
```

4. Configure o projeto:
```bash
cp config/config.yaml.template config/config.yaml
# Edite config/config.yaml com suas configurações
```

## ⚙️ Configuração

### API Keys (.env)

Edite o arquivo `config/.env` e adicione as API keys dos provedores:

```env
ANTHROPIC_API_KEY=sua-key-aqui
OPENAI_API_KEY=sua-key-aqui
GOOGLE_API_KEY=sua-key-aqui
DEEPSEEK_API_KEY=sua-key-aqui
```

### Configuração do Projeto (config.yaml)

Edite `config/config.yaml` para definir:
- Área de conhecimento
- Lista de tópicos
- Modelos de LLM (gerador e revisor)
- Configurações de processamento
- Prompts personalizados

Exemplo:
```yaml
projeto:
  area_conhecimento: "Direito Constitucional"
  radical_arquivo: "dConst"
  pasta_saida: "./output/guias"

topicos:
  - "Direitos e Garantias Fundamentais"
  - "Organização do Estado"
  
modelos:
  gerador:
    provedor: "anthropic"
    modelo: "claude-sonnet-4-5-20250929"
  revisor:
    provedor: "anthropic"
    modelo: "claude-opus-4-20250514"
```

## 🎯 Uso

1. Inicie o servidor:
```bash
npm start
```

2. Acesse a interface web:
```
http://localhost:3000
```

3. Clique em "Iniciar" para começar o processamento

## 📊 Monitoramento

A interface web exibe em tempo real:
- Status de cada tópico
- Estatísticas gerais (total, concluídos, em processamento)
- Logs detalhados do processo
- Estimativa de tokens e custos

## 🔄 Retomada

Se o processo for interrompido, o sistema salvará o estado atual em `state.json`. 
Na próxima execução, você pode:
- Retomar de onde parou
- Resetar e recomeçar do zero

## 📁 Estrutura de Arquivos

```
guia-automation/
├── config/              # Configurações
├── server/              # Backend Node.js
│   ├── llm/            # Adaptadores de LLM
│   ├── processor/      # Lógica de processamento
│   ├── storage/        # Gerenciamento de estado
│   └── utils/          # Utilitários
├── public/             # Interface web
├── output/guias/       # Guias HTML gerados
└── logs/               # Arquivos de log
```

## 🐛 Solução de Problemas

### Erro de API Key inválida
Verifique se as API keys estão corretas no arquivo `.env`

### Rate Limit atingido
O sistema irá abortar e registrar no log. Aguarde alguns minutos e tente novamente.

### Disco cheio
O sistema pausará e notificará. Libere espaço e retome o processamento.

### Revisor retornando JSON inválido
O sistema tentará até 3 vezes solicitar reformatação antes de marcar como erro.

## 📝 Logs

Logs são salvos em:
- Console (tempo real, colorido)
- Arquivo: `logs/log-YYYY-MM-DD.jsonl` (formato JSON Lines)

## 💰 Custos

O sistema calcula estimativas de custo baseado nas tabelas de preços dos provedores.
Os valores são aproximados e devem ser confirmados nas plataformas oficiais.

## 📄 Licença

MIT

## 🤝 Contribuindo

Contribuições são bem-vindas! Abra uma issue ou pull request.

## 📧 Suporte

Para dúvidas e suporte, abra uma issue no repositório.