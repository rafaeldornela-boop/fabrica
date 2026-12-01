# Fábrica — guia rápido da nova gestão

## Executar

```bash
npm install
npm run dev
```

## Ciclo da empresa

Ao encerrar o turno, use **Começar próximo dia** para manter a mesma empresa. Caixa, equipe, máquinas, desgaste, instalações, pesquisa, estoque, contratos e histórico continuam. **Nova empresa** reinicia tudo.

## Gestão

- **Estrutura:** amplie o terreno e construa instalações. Obras levam tempo; setores podem apresentar falhas e perder seus benefícios até serem reparados.
- **Pessoas:** contrate por turno, entreviste candidatos, monte escalas de 1 a 3 turnos, treine, promova e bonifique. A hora extra pode ser autorizada nas duas horas finais do turno e mantém a equipe por até duas horas além do horário normal. Funções administrativas exigem o departamento correspondente construído e operacional.
- **Disciplina e RH:** advertências são registradas. A justa causa só fica disponível com pelo menos três advertências nos últimos sete dias. A demissão sem justa causa cobra multa rescisória de 40% do FGTS acumulado e aviso prévio simulado.
- **Pausas:** funcionários podem sair para café, conversa ou banheiro. Clique no marcador sobre a pessoa para chamá-la de volta; supervisores atentos também podem intervir.
- **Produção:** há três produtos. Trocar a configuração da linha consome 42 minutos e R$ 260. O estoque acabado é separado por produto; a capacidade inicial é menor e aumenta com o almoxarifado.
- **Contratos e logística:** contratos de compra e venda exigem a parada correta na rota. Compras só chegam na coleta; vendas só são pagas na entrega. A previsão considera produção, troca de produto e rota configurada. É possível pedir uma extensão uma vez por contrato.
- **Manutenção:** agende reparos para a janela noturna, com equipe interna ou terceirizada. Uma escala de três turnos elimina essa janela. Para reparos prolongados, escolha parada, trabalho manual ou máquina reserva antiga.
- **Contabilidade:** o livro-caixa registra investimentos, compras, folha, FGTS, manutenção, logística, cursos, bônus, horas extras, receitas, multas e rescisões.

## Observações de projeto

O livro-caixa é uma contabilidade gerencial simplificada, não um balanço fiscal completo. Os cálculos trabalhistas são abstrações de gameplay, não um simulador jurídico ou folha real. Personagens, uniformes, prédios e ambientes são desenhados proceduralmente no Canvas, com aparência por função e sem dependências externas de imagens.
