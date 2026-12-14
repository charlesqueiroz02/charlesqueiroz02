# Melhorias sugeridas para o Organiza AI

> Feito na versão 1.5: **assistente de conversa** que consulta e altera o app (metas, lançamentos, orçamento, telas), sempre com confirmação.
>
> Feito na versão 1.4: filtro e resumo por banco/cartão com aviso de meses faltando; lembrete de backup; armazenamento persistente.
>
> Feito na versão 1.3: **Open Finance** pela Pluggy (conectar banco, sincronizar, reautorizar, desconectar).
>
> Feito na versão 1.1: app instalável (PWA) com funcionamento offline, atalhos e "Compartilhar → Organiza"; tema claro/escuro/automático; layout revisado de 320 px a 1440 px.

Ordenadas por impacto. Os itens com **(rápido)** levam menos de um dia.

## 1. Dados e importação
- **Open Finance, próximos passos**: sincronizar sozinho ao abrir o app (uma vez por dia); receber o webhook da Pluggy para avisar quando a conexão vencer; trazer saldo das contas e limite do cartão para o painel.
- **Encaminhar por e-mail ou WhatsApp**: a pessoa reencaminha a fatura que recebeu e os lançamentos entram sozinhos.
- **PDF com senha** (comum em faturas: os primeiros dígitos do CPF): pedir a senha e abrir o arquivo no aparelho antes de enviar.
- **PDFs grandes**: dividir em páginas no navegador e ler em partes, acabando com o limite de 3 MB.
- **Ligação automática entre "Pagamento de fatura" e a fatura** (rápido): achar o pagamento no extrato e conferir se ele bate com o total da fatura.

## 2. Organização e inteligência
- **Recorrências**: detectar contas fixas (aluguel, assinaturas, salário) e prever o mês seguinte, com o saldo projetado até o próximo salário.
- **Orçamento mês a mês**: hoje o app usa médias. A ideia é guardar o plano de cada mês e comparar planejado x realizado ao longo do tempo.
- **Alertas de envelope**: avisar quando uma categoria chegar a 80% do limite.
- **Simulador "e se"**: "se eu cortar R$ 200 de delivery, quando chego na viagem?".
- **Plano para sair das dívidas**: métodos bola de neve e avalanche, informando saldo e juros de cada dívida.
- **Assistente, próximos passos**: falar por voz; mandar foto do extrato direto na conversa; desfazer a última alteração confirmada.

## 3. Conta e sincronização
- **Login e nuvem opcionais** (ex.: Supabase com criptografia) para usar no celular e no computador. Hoje os dados ficam só no navegador, e o backup em JSON é manual.
- **Modo casal/família**: orçamento compartilhado, com quem pagou o quê.
- **Lembrete mensal** para importar o extrato novo (notificação do PWA).

## 4. Experiência
- **Desfazer** (rápido): ao apagar lançamentos ou recategorizar em massa.
- **Edição em massa** na aba Lançamentos: selecionar vários e trocar a categoria de uma vez.
- **Relatório mensal em PDF**, para guardar ou mostrar a um planejador financeiro.

## 5. Segurança e qualidade
- Limite de uso por usuário (hoje é por IP), se o app passar a ter login.
- Testes da tela (Playwright) para o fluxo importar → revisar → salvar.
- Testes de leitura com extratos reais dos maiores bancos (Itaú, Bradesco, Nubank, Inter, Caixa, BB), para medir a precisão da IA.
