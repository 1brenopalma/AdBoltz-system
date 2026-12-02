// Esqueletos iniciais dos formatos de anúncio (D31, D32): as partes do vídeo depois dos 3 ganchos, por número
// do formato na lista da AdBoltz. Só semeiam o banco; depois vale o que está na tela "Formatos".
// Formatos com forma própria têm o seu esqueleto aqui. Os que são só um jeito de gravar (Falando para câmera,
// No carro, Walk & Talk...) recebem o ESQUELETO_PADRAO, que o Breno ajusta em cada um.

type Parte = { rotulo: string; instrucao: string };

const CTA: Parte = {
  rotulo: "CTA",
  instrucao:
    "Fecha no mesmo tom do resto, sem virar locutor. Usa a forma de CTA do conceito; se o conceito não trouxer, a que nasce do que acabou de ser dito. Diz o próximo passo concreto: o que a pessoa encontra depois do clique. Filtro de público e nome do botão só quando ajudam.",
};

// Para formato sem forma própria e para formato novo: desenvolvimento e CTA.
export const ESQUELETO_PADRAO: Parte[] = [
  {
    rotulo: "DESENVOLVIMENTO",
    instrucao:
      "Começa pelo concreto que o conceito pede (a situação que a persona vive, uma demonstração, um número ou a fala do público). O detalhe que dói entra quando o conceito parte de uma dor. Depois a saída, com um ou dois fatos do cliente ditos de forma direta. No máximo uma objeção, respondida em uma frase.",
  },
  CTA,
];

const DIALOGO =
  "Cada fala começa com quem fala, em maiúsculas e dois pontos (ex.: 'CLIENTE: ...'). Falas curtas, como conversa de verdade, com interrupção e reação.";

export const ESQUELETOS_INICIAIS: Record<number, Parte[]> = {
  // Storytelling
  2: [
    { rotulo: "SITUAÇÃO", instrucao: "Em primeira pessoa, onde a pessoa estava e o que queria. Uma cena concreta, com lugar, hora ou detalhe que se vê. Duas ou três frases." },
    { rotulo: "CONFLITO", instrucao: "O que deu errado e o que isso custou. É a parte mais longa: mostre a tentativa que falhou e o momento em que doeu, com as palavras que o público usa." },
    { rotulo: "VIRADA", instrucao: "O que mudou. O produto entra aqui pela primeira vez, como o que resolveu, com um fato do cliente." },
    { rotulo: "DEPOIS", instrucao: "Como ficou, numa imagem concreta. Uma ou duas frases, sem moral da história." },
    CTA,
  ],
  // Papel e Caneta
  4: [
    { rotulo: "A CONTA", instrucao: "A conta escrita linha por linha, uma linha por fala, com os números das evidências. Quem assiste tem que conseguir acompanhar com o olho no papel." },
    { rotulo: "O RESULTADO", instrucao: "O número final e o que ele quer dizer para o bolso ou para a vida da pessoa. Uma ou duas frases." },
    { rotulo: "A SAÍDA", instrucao: "Como o produto muda essa conta, com um fato do cliente escrito no papel também." },
    CTA,
  ],
  // Respondendo comentários
  5: [
    { rotulo: "O COMENTÁRIO", instrucao: "O comentário que aparece na tela, escrito como o público escreve (use uma frase real das evidências quando houver). Uma dúvida ou objeção só." },
    { rotulo: "RESPOSTA", instrucao: "A resposta direta, falada para quem escreveu, começando por concordar com o que há de verdade no comentário. Depois o fato do cliente que responde." },
    { rotulo: "PROVA", instrucao: "Um detalhe concreto que sustenta a resposta: número, condição, como funciona na prática." },
    CTA,
  ],
  // Entrevista de rua
  7: [
    { rotulo: "A PERGUNTA", instrucao: "A pergunta feita na rua, curta, sobre a dor ou a dúvida. É a mesma que aparece escrita na tela." },
    { rotulo: "RESPOSTAS", instrucao: `De três a quatro respostas de pessoas diferentes, cada uma com um jeito de falar. ${DIALOGO} Use 'PESSOA 1', 'PESSOA 2'. As respostas mostram a dor ou a crença errada, com as palavras do público.` },
    { rotulo: "A RESPOSTA CERTA", instrucao: "O entrevistador conta o que quase ninguém sabe, com o fato do cliente." },
    CTA,
  ],
  // Antes ou Depois
  8: [
    { rotulo: "ANTES", instrucao: "A situação antes, numa cena concreta que se vê: o que a pessoa fazia, quanto perdia, o que sentia. Sem exagero." },
    { rotulo: "A MUDANÇA", instrucao: "O que foi feito, em uma ou duas frases, com o produto e um fato do cliente." },
    { rotulo: "DEPOIS", instrucao: "A mesma cena, agora resolvida, com o mesmo enquadramento do antes para a diferença ficar óbvia." },
    CTA,
  ],
  // Lista
  12: [
    { rotulo: "ITENS", instrucao: "Um item por fala, começando pelo número ('Um: ...'). De três a cinco itens, cada um com um detalhe concreto. O mais forte abre ou fecha." },
    { rotulo: "A LIGAÇÃO", instrucao: "Uma ou duas frases ligando a lista ao produto, com um fato do cliente." },
    CTA,
  ],
  // POV
  13: [
    { rotulo: "A CENA", instrucao: "O texto 'POV: ...' que fica na tela e a cena vivida na visão da pessoa, no presente. Um momento em que o público se reconhece, com o detalhe que dói." },
    { rotulo: "O QUE PASSA NA CABEÇA", instrucao: "Os pensamentos da pessoa naquele momento, em frases curtas, como ela pensa de verdade." },
    { rotulo: "A SAÍDA", instrucao: "A cena muda: o que acontece quando ela tem o produto, com um fato do cliente." },
    CTA,
  ],
  // Estudo de Caso
  14: [
    { rotulo: "QUEM", instrucao: "Quem é o cliente do caso e em que situação estava, com o que as evidências trazem. Sem inventar nome ou número." },
    { rotulo: "O QUE FOI FEITO", instrucao: "O que mudou, em passos concretos." },
    { rotulo: "RESULTADO", instrucao: "O resultado com número, exatamente como está nas evidências. Se não houver caso real nas evidências, diga isso nas dúvidas e não invente." },
    CTA,
  ],
  // Conversa por Chamada
  15: [
    { rotulo: "A LIGAÇÃO", instrucao: `A conversa entre as duas pessoas. ${DIALOGO} Uma traz a dúvida ou o problema do jeito que o público fala; a outra responde como amigo ou especialista, sem tom de vendedor.` },
    { rotulo: "A VIRADA", instrucao: "O momento em que a pessoa entende a saída, ainda em diálogo, com um fato do cliente dito na fala." },
    CTA,
  ],
  // Mito x Verdade
  18: [
    { rotulo: "AFIRMAÇÕES", instrucao: "De três a cinco afirmações. Cada fala traz a afirmação como o público diz, depois 'mito' ou 'verdade' e uma frase explicando. Pelo menos uma verdade, para não parecer que tudo é mentira." },
    { rotulo: "A LIGAÇÃO", instrucao: "Uma frase ligando o último ponto ao produto, com um fato do cliente." },
    CTA,
  ],
  // Tweet na Tela
  20: [
    { rotulo: "O POST", instrucao: "O texto do post que fica fixo na tela, escrito como alguém escreveria na rede (pode ser uma frase real do público). Curto." },
    { rotulo: "DESENVOLVIMENTO", instrucao: "A voz ou a legenda desenvolve o post: por que isso acontece e o que quase ninguém percebe. Três ou quatro frases, com um fato do cliente." },
    CTA,
  ],
  // Framework
  22: [
    { rotulo: "O MÉTODO", instrucao: "O nome do método e a promessa dele em uma frase." },
    { rotulo: "ETAPAS", instrucao: "Uma etapa por fala, com o nome da etapa e o que fazer nela. De três a quatro etapas." },
    { rotulo: "COMO APLICAR", instrucao: "Como o produto faz esse método acontecer, com um fato do cliente." },
    CTA,
  ],
  // Comparativo
  24: [
    { rotulo: "AS DUAS OPÇÕES", instrucao: "Quais são as duas opções comparadas, em uma frase, sem atacar marca pelo nome a não ser que as evidências permitam." },
    { rotulo: "CRITÉRIOS", instrucao: "Um critério por fala: o critério, como fica na opção A e como fica na opção B. De três a quatro critérios, com números das evidências." },
    { rotulo: "PARA QUEM É CADA UMA", instrucao: "Uma frase honesta dizendo para quem cada opção faz sentido. Isso dá credibilidade." },
    CTA,
  ],
  // Checklist
  32: [
    { rotulo: "ITENS", instrucao: "Um item por fala, escrito como pergunta ou afirmação que a pessoa confere em si mesma. De quatro a seis itens." },
    { rotulo: "O QUE FALTOU", instrucao: "O que significa ter ficado com itens sem marcar, e como o produto resolve esses, com um fato do cliente." },
    CTA,
  ],
  // Encenação
  33: [
    { rotulo: "A CENA", instrucao: `A situação do dia a dia encenada. ${DIALOGO} Diga os papéis (ex.: 'CLIENTE', 'VENDEDOR', 'AMIGA'). A cena mostra a dor ou a objeção acontecendo, de preferência com humor.` },
    { rotulo: "A VIRADA", instrucao: "A cena muda quando entra a saída, ainda encenada, com um fato do cliente dito por um personagem." },
    CTA,
  ],
  // Ranking
  34: [
    { rotulo: "POSIÇÕES", instrucao: "Uma posição por fala, da pior para a melhor, com o motivo em uma frase. De três a quatro posições." },
    { rotulo: "O PRIMEIRO LUGAR", instrucao: "A melhor opção e por quê, com um fato do cliente." },
    CTA,
  ],
  // Revelação
  37: [
    { rotulo: "O SUSPENSE", instrucao: "O que vai ser revelado e por que importa, sem entregar. Aumente a curiosidade com um detalhe." },
    { rotulo: "A REVELAÇÃO", instrucao: "O que estava escondido, mostrado de uma vez, com o número ou o fato do cliente." },
    { rotulo: "O QUE ISSO MUDA", instrucao: "Uma ou duas frases sobre o que a revelação significa para quem assiste." },
    CTA,
  ],
  // Q&A
  39: [
    { rotulo: "RESPOSTA", instrucao: "Começa já respondendo a pergunta do gancho, sem repeti-la e sem apresentar quem fala: a resposta seca primeiro (\"Não.\", \"Depende.\"), depois o porquê ou a prova, com fato do cliente quando houver. Uma pergunta só; se o conceito pedir sequência rápida, mais uma ou duas, cada uma seguida da resposta curta." },
    CTA,
  ],
  // Fofoca
  41: [
    { rotulo: "A FOFOCA", instrucao: "A história contada em tom de segredo, em primeira pessoa, como quem conta para uma amiga: 'você não sabe o que aconteceu'. Uma história só, com detalhe concreto." },
    { rotulo: "O DETALHE", instrucao: "O ponto da história em que o produto aparece, quase de passagem, com um fato do cliente." },
    CTA,
  ],
  // Estudo Fictício
  42: [
    { rotulo: "O EXEMPLO", instrucao: "Apresenta o caso deixando claro que é um exemplo inventado para fazer a conta ('imagina uma loja que...')." },
    { rotulo: "A CONTA", instrucao: "O raciocínio com números, passo a passo. Os números do produto vêm das evidências; os do exemplo são declarados como suposição." },
    { rotulo: "A CONCLUSÃO", instrucao: "O que a conta mostra, dizendo de novo que é simulação e não resultado real." },
    CTA,
  ],
  // A + B + C
  44: [
    { rotulo: "A SOMA", instrucao: "Os três elementos, um por fala, cada um com o que ele faz. Entram na tela um a um." },
    { rotulo: "O RESULTADO", instrucao: "O que a soma dá, em uma frase concreta, com um fato do cliente." },
    CTA,
  ],
  // Reunião
  49: [
    { rotulo: "A REUNIÃO", instrucao: `A equipe discutindo o problema de um cliente. ${DIALOGO} Quem assiste tem que sentir que está espiando uma conversa interna: fala franca, sem frase de propaganda.` },
    { rotulo: "A DECISÃO", instrucao: "O que a equipe decide fazer, ainda em diálogo, com um fato do cliente." },
    CTA,
  ],
  // Erro Comum
  50: [
    { rotulo: "O ERRO", instrucao: "O erro que o público comete, descrito como ele faz na prática. Um erro só." },
    { rotulo: "A CONSEQUÊNCIA", instrucao: "O que esse erro custa, com detalhe concreto (valor, tempo, situação)." },
    { rotulo: "O JEITO CERTO", instrucao: "Como fazer certo, e onde o produto entra, com um fato do cliente." },
    CTA,
  ],
  // Depoimento
  54: [
    { rotulo: "COMO ERA", instrucao: "Quem conta, em primeira pessoa, como era antes, com um detalhe concreto do dia a dia. As falas do público das evidências dão o jeito de falar e as situações; a experiência pode ser encenada. Quem conta não ganha nome, empresa, tempo de uso nem resultado que não estejam nas evidências." },
    { rotulo: "O QUE FEZ DECIDIR", instrucao: "O momento ou o motivo da decisão, na fala do cliente." },
    { rotulo: "O QUE MUDOU", instrucao: "A mudança na fala de quem conta, com o detalhe concreto. Resultado com número, prazo ou valor só se estiver nas evidências; sem eles, descreva a mudança sem número." },
    CTA,
  ],
  // Passo a passo
  55: [
    { rotulo: "PASSOS", instrucao: "Um passo por fala, numerado, dizendo o que fazer e mostrando sendo feito. De três a cinco passos." },
    { rotulo: "O RESULTADO", instrucao: "O que a pessoa tem na mão ao terminar, em uma frase, com um fato do cliente." },
    CTA,
  ],
  // Péssimo, Bom ou Excelente
  58: [
    { rotulo: "PÉSSIMO", instrucao: "Como é o nível ruim, numa cena concreta que o público reconhece." },
    { rotulo: "BOM", instrucao: "Como é o nível aceitável, e o que ainda falta nele." },
    { rotulo: "EXCELENTE", instrucao: "Como é o melhor nível e o que o separa do bom, com um fato do cliente." },
    CTA,
  ],
  // Clone
  61: [
    { rotulo: "A CONVERSA", instrucao: `A mesma pessoa nos dois papéis, conversando. ${DIALOGO} Diga os dois papéis (ex.: 'EU COM DÚVIDA', 'EU QUE JÁ SEI'). Um lado traz a dúvida ou a objeção como o público fala; o outro responde, com reação e humor.` },
    { rotulo: "A VIRADA", instrucao: "O lado da dúvida entende, ainda em diálogo, com um fato do cliente dito na fala." },
    CTA,
  ],
};
