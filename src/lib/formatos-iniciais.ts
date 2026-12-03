// Lista inicial de formatos de anúncio da AdBoltz (planilha "Formatos de anúncio AdBoltz - Vídeo", 2026-11-27).
// Só semeia a tabela formatos_anuncio na primeira vez; depois disso vale o que está no banco (tela "Método").

export type MidiaDoFormato = "video" | "estatico" | "carrossel" | "ambos";

// O formato serve a esta mídia do conceito (vídeo, estático ou carrossel)? "ambos" serve a todas (D76: carrossel é
// mídia própria; antes contava como estático). Sem banco: vale na tela e no servidor.
export function formatoServeMidia(midiaDoFormato: string, midia: string): boolean {
  if (midiaDoFormato === "ambos") return true;
  if (midia.startsWith("video")) return midiaDoFormato === "video";
  return midiaDoFormato === (midia === "carrossel" ? "carrossel" : "estatico");
}

// Nome do formato com a mídia, quando outro formato tem o mesmo nome em outra mídia (D76: são formatos diferentes).
const NOME_DA_MIDIA: Record<string, string> = { video: "vídeo", estatico: "estático", carrossel: "carrossel", ambos: "vídeo e estático" };
export function nomeComMidia(f: { nome: string; midia: string }, todos: { nome: string; midia: string }[]): string {
  const chave = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const repetido = todos.filter((o) => chave(o.nome) === chave(f.nome)).length > 1;
  return repetido ? `${f.nome} (${NOME_DA_MIDIA[f.midia] ?? f.midia})` : f.nome;
}

// Formato de imagem (estático ou carrossel): sem esqueleto de vídeo, sem ganchos falados nem estrutura narrativa.
export const formatoDeImagem = (midia: string) => midia === "estatico" || midia === "carrossel";

export const FORMATOS_INICIAIS: { numero: number; nome: string; midia: MidiaDoFormato; comoExecutar: string }[] = [
  { numero: 1, nome: "Falando para câmera", midia: "video", comoExecutar: "Uma pessoa fala direto para a lente, em plano fechado, como se conversasse com um amigo. Gancho na primeira frase, cortes secos para tirar as pausas e legenda na tela." },
  { numero: 2, nome: "Storytelling", midia: "video", comoExecutar: "Conta uma história em primeira pessoa, com começo, problema e virada. O produto só entra depois do conflito, como o que mudou a situação. Quem conta pode ter nome, empresa e tempo de uso; resultado prometido só dos fatos do produto." },
  { numero: 3, nome: "Tela Verde", midia: "video", comoExecutar: "A pessoa aparece recortada na frente de uma imagem ou vídeo (notícia, print, site, anúncio) e comenta o que está atrás, apontando para a tela." },
  { numero: 4, nome: "Papel e Caneta", midia: "video", comoExecutar: "Câmera de cima filmando a mão que escreve ou desenha no papel enquanto a voz explica. Serve para contas, passo a passo e esquemas simples." },
  { numero: 5, nome: "Respondendo comentários", midia: "video", comoExecutar: "O adesivo com um comentário real do público (dúvida ou objeção) fica na tela e a pessoa responde direto. Uma objeção por vídeo." },
  { numero: 6, nome: "Bastidores", midia: "video", comoExecutar: "Mostra como o produto é feito ou como o serviço acontece por dentro: produção, embalagem, equipe, atendimento. Imagem crua, com narração por cima." },
  { numero: 7, nome: "Entrevista de rua", midia: "video", comoExecutar: "Alguém com microfone aborda pessoas na rua com uma pergunta sobre a dor ou o produto. Entram só as melhores respostas, com a pergunta escrita na tela." },
  { numero: 8, nome: "Antes ou Depois", midia: "ambos", comoExecutar: "Mostra a situação antes e depois o resultado, com um corte ou transição entre os dois. Mesmo ângulo e mesma luz nas duas cenas, para a diferença ficar óbvia." },
  { numero: 9, nome: "Compartilhando tela", midia: "video", comoExecutar: "Gravação da tela do computador ou do celular mostrando o produto, uma ferramenta ou um resultado, com narração e, se quiser, o rosto num canto." },
  { numero: 10, nome: "React", midia: "video", comoExecutar: "A pessoa assiste a um vídeo, anúncio ou depoimento e reage em tempo real, com o conteúdo original em cima ou ao lado. Pausa para comentar os pontos importantes." },
  { numero: 11, nome: "Quadro Branco", midia: "video", comoExecutar: "A pessoa explica um conceito escrevendo ou desenhando num quadro, como numa aula rápida. Um conceito por vídeo, com o desenho sendo construído aos poucos." },
  { numero: 12, nome: "Lista", midia: "video", comoExecutar: "Enumera itens (\"3 erros\", \"5 sinais\") com o número aparecendo na tela a cada item. Um corte por item, e o item mais forte abre ou fecha a lista." },
  { numero: 13, nome: "POV", midia: "video", comoExecutar: "Câmera na visão de quem vive a situação, com o texto \"POV: ...\" na tela descrevendo a cena. Encena um momento em que o público se reconhece." },
  { numero: 14, nome: "Estudo de Caso", midia: "video", comoExecutar: "Apresenta um cliente real: situação inicial, o que foi feito e o resultado com número. Prints, fotos ou a fala do próprio cliente entram como prova." },
  { numero: 15, nome: "Conversa por Chamada", midia: "video", comoExecutar: "Simula ou grava uma ligação ou chamada de vídeo entre duas pessoas (cliente e especialista, dois amigos), com a tela da chamada aparecendo." },
  { numero: 16, nome: "App de Notas", midia: "video", comoExecutar: "Texto no app de notas do celular, gravado da tela enquanto é digitado ou rolado, com voz ou música. Parece anotação pessoal, não anúncio." },
  { numero: 17, nome: "Podcast", midia: "video", comoExecutar: "Trecho de uma conversa em estúdio, com microfone aparente e um ou dois convidados. Corta o momento da fala mais forte e coloca legenda grande." },
  { numero: 18, nome: "Mito x Verdade", midia: "video", comoExecutar: "Uma afirmação comum aparece na tela e a pessoa diz se é mito ou verdade, explicando em uma frase. De 3 a 5 afirmações por vídeo." },
  { numero: 19, nome: "Vlog", midia: "video", comoExecutar: "Acompanha um dia ou uma tarefa em cenas curtas, narradas em primeira pessoa. O produto aparece dentro da rotina, sem parar para vender." },
  { numero: 20, nome: "Tweet na Tela", midia: "video", comoExecutar: "Um post em formato de tweet fica fixo na tela, sobre um vídeo de fundo ou uma cor lisa. O texto do tweet é o gancho, e a voz ou a legenda desenvolve." },
  { numero: 21, nome: "Walk & Talk", midia: "video", comoExecutar: "A pessoa fala para a câmera enquanto caminha, na rua ou num ambiente, segurando o celular ou sendo filmada. Passa naturalidade e movimento." },
  { numero: 22, nome: "Framework", midia: "video", comoExecutar: "Apresenta um método com nome e etapas (por exemplo, 3 passos), mostrando cada etapa na tela enquanto explica. O produto é a forma de aplicar o método." },
  { numero: 24, nome: "Comparativo", midia: "video", comoExecutar: "Coloca duas opções lado a lado (produto e alternativa, jeito antigo e jeito novo) e compara critério por critério, mostrando as duas na tela." },
  { numero: 25, nome: "Rotina", midia: "video", comoExecutar: "Mostra a sequência de uma rotina (manhã, treino, trabalho, cuidados com a pele) em cenas curtas, com o produto como um dos passos." },
  { numero: 26, nome: "Tela dividida", midia: "video", comoExecutar: "Tela dividida em duas partes: em uma a pessoa fala, na outra roda uma imagem de apoio (demonstração, resultado ou um vídeo que prende o olho)." },
  { numero: 28, nome: "Análise de Perfil", midia: "video", comoExecutar: "O especialista abre na tela o perfil, o site ou o anúncio de alguém e analisa ao vivo o que está certo e o que está errado, já dando a correção." },
  { numero: 29, nome: "Trend Adpt.", midia: "video", comoExecutar: "Pega um áudio, meme ou formato que está em alta e adapta para a dor ou o produto. Precisa sair rápido, enquanto a trend ainda está rodando." },
  { numero: 31, nome: "B-Roll", midia: "video", comoExecutar: "Sequência de imagens de apoio (produto, ambiente, uso), sem ninguém falando para a câmera, com texto na tela ou narração por cima." },
  { numero: 32, nome: "Checklist", midia: "video", comoExecutar: "Itens que vão sendo marcados na tela, um a um, para quem assiste se conferir. O produto resolve os itens que ficaram sem marcar." },
  { numero: 33, nome: "Encenação", midia: "video", comoExecutar: "Cena atuada, com um ou mais personagens, que representa uma situação do dia a dia do público (a dor, a objeção, a conversa com o vendedor). Costuma usar humor." },
  { numero: 34, nome: "Ranking", midia: "video", comoExecutar: "Classifica opções da pior para a melhor (ou por notas), justificando cada posição em uma frase. A solução entra bem colocada, com o motivo." },
  { numero: 35, nome: "Desafio", midia: "video", comoExecutar: "A pessoa se propõe um desafio com regra e prazo (por exemplo, usar por 7 dias) e mostra o processo e o resultado. Pode ser um vídeo só ou uma série." },
  { numero: 36, nome: "Collab", midia: "video", comoExecutar: "Vídeo gravado com outro criador, especialista ou cliente e publicado em conjunto. Os dois aparecem e dividem a fala, somando as audiências." },
  { numero: 37, nome: "Revelação", midia: "video", comoExecutar: "Cria suspense sobre um resultado, produto ou novidade e só mostra no final (unboxing, número escondido). O gancho promete a revelação." },
  { numero: 38, nome: "No carro", midia: "video", comoExecutar: "A pessoa fala para o celular apoiado no painel, sentada no carro parado. Tom de desabafo ou dica rápida, sem produção." },
  { numero: 39, nome: "Caixinha de perguntas (Q&A)", midia: "video", comoExecutar: "A pergunta do público abre o vídeo: lida em voz alta por quem responde ou mostrada na tela (caixinha de perguntas), na voz de quem perguntou. A resposta vem logo em seguida, curta e direta, com fato do cliente quando houver. Uma pergunta por vídeo; sequência rápida de perguntas só quando o conceito pedir." },
  { numero: 41, nome: "Fofoca", midia: "video", comoExecutar: "A pessoa conta a história em tom de fofoca, falando baixo e perto da câmera, como quem passa um segredo. O produto aparece no meio da história." },
  { numero: 42, nome: "Estudo Fictício", midia: "video", comoExecutar: "Monta um caso inventado, e declarado como exemplo, para mostrar o raciocínio com números. Deixar claro que é simulação, não resultado real." },
  { numero: 43, nome: "Use Isso para Isso", midia: "video", comoExecutar: "Liga uma ferramenta ou recurso a um uso específico, mostrando os dois na tela. Pode ser um par só ou uma sequência rápida de pares." },
  { numero: 44, nome: "A + B + C", midia: "video", comoExecutar: "Mostra o resultado como a soma de três elementos, que entram na tela um a um até fechar a conta. O produto é um dos elementos ou o resultado da soma." },
  { numero: 45, nome: "Mind Map", midia: "video", comoExecutar: "Um mapa mental vai sendo desenhado na tela, da ideia central para os ramos, enquanto a voz explica cada ligação." },
  { numero: 46, nome: "Tela na Tela", midia: "video", comoExecutar: "A câmera filma outra tela (notebook, TV, celular) onde passa o conteúdo, e a pessoa comenta de fora, apontando. A tela aparece dentro da cena, diferente da gravação de tela." },
  { numero: 47, nome: "Musical", midia: "video", comoExecutar: "A mensagem é cantada ou encaixada no ritmo de uma música, com a letra na tela. Pode ser paródia, jingle ou cortes sincronizados com a batida." },
  { numero: 48, nome: "Explicando para Crianças", midia: "video", comoExecutar: "Explica o produto ou o conceito como se fosse para uma criança, com comparação simples e objetos do dia a dia. Pode ter uma criança de verdade ouvindo ou perguntando." },
  { numero: 49, nome: "Reunião", midia: "video", comoExecutar: "Encena ou grava uma reunião, presencial ou por chamada, em que a equipe discute o problema do cliente. Quem assiste se sente espiando uma conversa interna." },
  { numero: 50, nome: "Erro Comum", midia: "video", comoExecutar: "Abre apontando um erro que o público comete, mostra a consequência e depois o jeito certo. Um erro por vídeo." },
  { numero: 51, nome: "Cinemático", midia: "video", comoExecutar: "Imagens bem produzidas, com luz, enquadramento, câmera lenta e trilha, quase sem fala. Vende pelo visual e pela sensação, com pouco texto na tela." },
  { numero: 52, nome: "Selfie no Espelho", midia: "video", comoExecutar: "A pessoa se grava pelo espelho, com o celular aparecendo, falando ou mostrando o resultado (roupa, corpo, cabelo). Tom casual, de registro pessoal." },
  { numero: 53, nome: "Stories Nativo", midia: "video", comoExecutar: "Gravado e montado com os recursos do próprio Stories: texto nativo, figurinhas, enquete, telas curtas em sequência. Tem que parecer story de pessoa, não peça de agência." },
  { numero: 54, nome: "Depoimento", midia: "ambos", comoExecutar: "Uma pessoa conta, em primeira pessoa e com as próprias palavras, como era antes, o que a fez decidir e o que mudou. Pode ser um cliente real ou encenado. Tom de vídeo gravado pela própria pessoa, sem texto decorado. Quem conta pode ter nome, empresa e tempo de uso; resultado prometido só dos fatos do produto." },
  { numero: 55, nome: "Passo a passo", midia: "ambos", comoExecutar: "Ensina a fazer algo em etapas numeradas, mostrando cada uma sendo executada. O gancho promete o resultado final." },
  { numero: 56, nome: "Exercícios", midia: "video", comoExecutar: "Propõe um exercício para quem assiste fazer na hora (uma conta, um teste, um movimento, uma pergunta). A pessoa participa e chega sozinha à conclusão." },
  { numero: 57, nome: "Giro de Notícia", midia: "video", comoExecutar: "Formato de telejornal rápido: a pessoa apresenta uma ou mais notícias do nicho, com a manchete na tela, e liga o assunto ao produto." },
  { numero: 58, nome: "Péssimo, Bom ou Excelente", midia: "video", comoExecutar: "Mostra três níveis da mesma coisa, um de cada vez, explicando o que separa um do outro. O excelente é o que o produto entrega." },
  { numero: 59, nome: "Tablet na Mão", midia: "video", comoExecutar: "A pessoa segura um tablet virado para a câmera, com um gráfico, print ou página, e explica apontando para ele." },
  { numero: 60, nome: "UGC", midia: "video", comoExecutar: "Vídeo feito por um cliente ou criador, com o celular na mão, em casa, mostrando o produto em uso e dando a opinião. Sem cara de estúdio." },
  { numero: 61, nome: "Clone", midia: "video", comoExecutar: "A mesma pessoa aparece duas vezes na cena, em dois papéis (cliente e vendedor, dúvida e resposta), conversando entre si." },
  { numero: 62, nome: "Vídeo Escrito", midia: "video", comoExecutar: "Só texto na tela, aparecendo frase por frase sobre um fundo simples ou em movimento, com música. Ninguém fala, e o texto entra no ritmo dos cortes." },
  { numero: 63, nome: "Narrado", midia: "video", comoExecutar: "Imagens do produto ou do dia a dia com uma voz por cima contando tudo, sem ninguém falando para a câmera." },
  { numero: 64, nome: "Build in Public", midia: "video", comoExecutar: "Mostra a construção do negócio ou do produto em tempo real, com números, erros e decisões abertos. Funciona em série, com atualizações." },
  { numero: 65, nome: "Cronômetro", midia: "video", comoExecutar: "Um cronômetro na tela conta o tempo enquanto a pessoa entrega o conteúdo prometido naquele prazo (\"tudo sobre X em 60 segundos\")." },
];
