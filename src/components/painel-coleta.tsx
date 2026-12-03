"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Pago, Selo } from "@/components/bloco";
import { CHAVES_WEB, GRUPOS_FONTE, type ChaveFonte, type ChavePublico, type ChaveWeb, type FontesColeta } from "@/lib/fontes-coleta";

// As fontes da pesquisa que rodam juntas (D45): o Breno marca as que quer e clica uma vez. Os endereços e termos
// de cada fonte ficam guardados no cliente (salvos ao sair do campo e ao coletar), então coletar de novo é só
// marcar. Quem preenche é o Claude, pelo botão do topo (D46); os campos ficam abertos para conferir e corrigir.
// A tela remonta este painel (pela `key`) quando o que está guardado no cliente muda. O custo máximo de cada fonte marcada e o total aparecem antes do clique; nas falas do público ele já
// inclui a extração das evidências, que começa sozinha depois da coleta.

export type LinhaFonte = {
  chave: ChaveFonte;
  titulo: string;
  apoio: string;
  // O que já foi coletado, ou que está rodando agora.
  estado: string;
  feita: boolean;
  rodando?: boolean;
  // Motivo de não poder coletar esta fonte (falta uma chave no .env.local).
  bloqueio?: string;
};

type LimitesPublico = {
  item: string;
  exemplo: string;
  dica: string;
  padrao: number;
  maximo: number;
  maxAlvos: number;
  precoPorItemUsd: number;
  precoPorAlvoUsd: number;
  caracteresPorItem: number;
};

const linhasDe = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);
const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
const CAMPO = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm";

export function PainelColeta({
  linhas,
  fontes,
  web,
  meta,
  montagem,
  youtube,
  publico,
  extracao,
  analise,
  ocupado,
  preparo,
  salvar,
  coletar,
}: {
  linhas: LinhaFonte[];
  fontes: FontesColeta;
  // As partes da coleta pela navegação (site do cliente, sites dos concorrentes, notícias, mercado): cada uma soma
  // `tetoPorParteUsd` ao teto, até `tetoUsd` no total. `partes` traz o que cada uma faz.
  web: { tetoUsd: number; tetoPorParteUsd: number; partes: Record<ChaveWeb, string> };
  // Anúncios da Meta pela fila: o cliente e os concorrentes do cadastro, pelo nome.
  meta: { anunciantes: { nome: string; pagina: string | null }[]; tetoUsd: number; tetoPorAnuncianteUsd: number; anunciosPorAnunciante: number };
  // "Montar o estudo" (D47): o Claude acabou de preparar as fontes e nada foi coletado depois. O painel abre com
  // tudo o que dá para coletar já marcado e a análise no fim; o Breno confere e confirma.
  montagem: boolean;
  youtube: { maxTermos: number; videosPorTermo: number; maxLinks: number; caracteresPorVideo: number };
  publico: Record<ChavePublico, LimitesPublico>;
  // Preços da extração das evidências: a mesma conta do servidor (custoMaximoExtracao).
  extracao: { fixoUsd: number; porCaractereUsd: number; caracteresMaximos: number };
  // Análise ao terminar: preço fixo (a saída máxima), preço por token de entrada, a entrada de hoje e a folga
  // somada por fonte marcada. É estimativa: a entrada real depende do que a coleta trouxer.
  analise: { fixoUsd: number; porTokenUsd: number; tokensAtuais: number; tokensPorFala: number; tokensWeb: number; tokensMeta: number };
  // Há uma execução rodando neste cliente: nada novo pode começar.
  ocupado: boolean;
  // Preparo das fontes pelo Claude (D46): preenche os termos e endereços a partir dos dados do cliente.
  preparo: {
    tetoUsd: number;
    rodando: boolean;
    // O último preparo concluído: quando foi e o que o Claude disse que encontrou.
    ultimo: { em: string; resumo: string } | null;
    bloqueio?: string;
    acao: () => Promise<void>;
  };
  salvar: (fontes: FontesColeta) => Promise<void>;
  coletar: (fontes: FontesColeta, marcadas: string[], analisar: boolean) => Promise<{ avisos: string[] }>;
}) {
  const [yt, setYt] = useState({ termos: (fontes.youtube?.termos ?? []).join("\n"), links: (fontes.youtube?.links ?? []).join("\n") });
  const inicialPublico = (k: ChavePublico) => ({
    doCliente: (fontes[k]?.doCliente ?? []).join("\n"),
    concorrentes: (fontes[k]?.concorrentes ?? []).join("\n"),
    quantidade: fontes[k]?.quantidade || publico[k].padrao,
  });
  const [pub, setPub] = useState({
    reclame_aqui: inicialPublico("reclame_aqui"),
    google: inicialPublico("google"),
  });
  // Na montagem, tudo começa marcado; o filtro de `prontas` tira o que não tem termo, endereço ou chave.
  const [marcadas, setMarcadas] = useState<ChaveFonte[]>(montagem ? linhas.map((l) => l.chave) : []);
  const [aberta, setAberta] = useState<ChaveFonte | null>(null);
  // Marcada por padrão (D76): o cartão "Analisar" saiu da tela, a análise roda no fim da coleta.
  const [analisar, setAnalisar] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; textos: string[] } | null>(null);
  const [pendente, iniciar] = useTransition();
  const [, guardar] = useTransition();
  const [preparando, prepararEmTransicao] = useTransition();
  const [erroPreparo, setErroPreparo] = useState<string | null>(null);
  const preparar = () =>
    prepararEmTransicao(async () => {
      try {
        setErroPreparo(null);
        await preparo.acao();
      } catch (e) {
        setErroPreparo(e instanceof Error ? e.message : String(e));
      }
    });

  const montar = (): FontesColeta => ({
    // As páginas do Facebook não são editadas aqui: voltam para o servidor como vieram.
    meta: fontes.meta,
    youtube: { termos: linhasDe(yt.termos), links: linhasDe(yt.links) },
    reclame_aqui: { doCliente: linhasDe(pub.reclame_aqui.doCliente), concorrentes: linhasDe(pub.reclame_aqui.concorrentes), quantidade: pub.reclame_aqui.quantidade },
    google: { doCliente: linhasDe(pub.google.doCliente), concorrentes: linhasDe(pub.google.concorrentes), quantidade: pub.google.quantidade },
  });
  // Ao sair de um campo, guarda os endereços no cliente. Falha aqui não atrapalha: coletar guarda de novo.
  const guardarAgora = () => guardar(() => salvar(montar()).catch(() => undefined));

  const custoExtracao = (caracteres: number) => extracao.fixoUsd + extracao.porCaractereUsd * Math.min(extracao.caracteresMaximos, caracteres);
  const alvosDe = (k: ChavePublico) => linhasDe(pub[k].doCliente).length + linhasDe(pub[k].concorrentes).length;
  const videos = Math.min(linhasDe(yt.termos).length, youtube.maxTermos) * youtube.videosPorTermo + Math.min(linhasDe(yt.links).length, youtube.maxLinks);

  // O que falta para a fonte poder ser marcada, e o custo máximo dela (mesmas contas do servidor).
  const ehWeb = (k: ChaveFonte): k is ChaveWeb => (CHAVES_WEB as readonly string[]).includes(k);
  const falta = (k: ChaveFonte): string | null =>
    ehWeb(k) ? null : k === "meta" ? (meta.anunciantes.length === 0 ? "sem anunciantes" : null) : k === "youtube" ? (videos === 0 ? "sem termos" : null) : alvosDe(k) === 0 ? "sem endereços" : null;
  const custo = (k: ChaveFonte): number => {
    if (ehWeb(k)) return web.tetoPorParteUsd;
    if (k === "meta") return Math.min(meta.tetoUsd, meta.anunciantes.length * meta.tetoPorAnuncianteUsd);
    if (k === "youtube") return custoExtracao(videos * youtube.caracteresPorVideo);
    const f = publico[k];
    const n = alvosDe(k);
    const q = pub[k].quantidade;
    return n * (f.precoPorAlvoUsd + q * f.precoPorItemUsd) * 1.1 + 0.01 + custoExtracao(n * (q * (f.caracteresPorItem + 200) + 300));
  };

  const prontas = marcadas.filter((k) => !falta(k) && !linhas.find((l) => l.chave === k)?.bloqueio);
  const custoAnalise =
    analise.fixoUsd +
    analise.porTokenUsd * (analise.tokensAtuais + prontas.reduce((s, k) => s + (ehWeb(k) ? analise.tokensWeb : k === "meta" ? analise.tokensMeta : analise.tokensPorFala), 0));
  // As partes da navegação rodam numa execução só, com teto próprio: juntas não passam de `web.tetoUsd`.
  const partesWeb = prontas.filter(ehWeb).length;
  const total =
    prontas.filter((k) => !ehWeb(k)).reduce((s, k) => s + custo(k), 0) +
    Math.min(web.tetoUsd, partesWeb * web.tetoPorParteUsd) +
    (analisar ? custoAnalise : 0);
  const marcar = (k: ChaveFonte) => setMarcadas((m) => (m.includes(k) ? m.filter((x) => x !== k) : [...m, k]));

  const rodar = () =>
    iniciar(async () => {
      try {
        setMsg(null);
        const r = await coletar(montar(), prontas, analisar);
        setMarcadas([]);
        setAnalisar(true);
        setAberta(null);
        setMsg({
          ok: r.avisos.length === 0,
          textos: r.avisos.length
            ? r.avisos
            : [`Coleta iniciada. As fontes rodam uma depois da outra${analisar ? " e a análise entra no fim" : ""}; acompanhe na faixa do topo.`],
        });
      } catch (e) {
        setMsg({ ok: false, textos: [e instanceof Error ? e.message : String(e)] });
      }
    });

  const campoPublico = (k: ChavePublico) => {
    const f = publico[k];
    const mudar = (parte: Partial<(typeof pub)[typeof k]>) => setPub((p) => ({ ...p, [k]: { ...p[k], ...parte } }));
    return (
      <>
        <p className="text-sm text-zinc-500">{f.dica}</p>
        <Rotulo texto="Endereço do próprio cliente (um por linha)">
          <textarea value={pub[k].doCliente} onChange={(e) => mudar({ doCliente: e.target.value })} onBlur={guardarAgora} rows={1} placeholder={f.exemplo} className={CAMPO} />
        </Rotulo>
        <Rotulo texto={`Endereços de concorrentes (um por linha, até ${f.maxAlvos} no total)`}>
          <textarea value={pub[k].concorrentes} onChange={(e) => mudar({ concorrentes: e.target.value })} onBlur={guardarAgora} rows={3} placeholder={f.exemplo} className={CAMPO} />
        </Rotulo>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-zinc-900">Até quantas {f.item} por endereço</span>
          <input
            type="number"
            min={5}
            max={f.maximo}
            value={pub[k].quantidade}
            onChange={(e) => mudar({ quantidade: Number(e.target.value) })}
            onBlur={guardarAgora}
            className="w-24 rounded-lg border border-zinc-300 bg-white px-2 py-1"
          />
          <span className="text-zinc-500">de 5 a {f.maximo}</span>
        </label>
        <p className="text-xs text-zinc-500">
          O custo soma a coleta (Apify) e a extração das evidências (API do Claude), que começa sozinha quando a coleta termina.
        </p>
      </>
    );
  };

  const conteudo: Record<ChaveFonte, ReactNode> = {
    site_cliente: <p className="text-sm text-zinc-500">{web.partes.site_cliente}</p>,
    concorrente: <p className="text-sm text-zinc-500">{web.partes.concorrente}</p>,
    noticia: <p className="text-sm text-zinc-500">{web.partes.noticia}</p>,
    mercado: <p className="text-sm text-zinc-500">{web.partes.mercado}</p>,
    meta: (
      <>
        <ul className="space-y-1 text-sm">
          {meta.anunciantes.map((a) => (
            <li key={a.nome} className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-zinc-900">{a.nome}</span>
              {a.pagina ? (
                <a href={a.pagina} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
                  {a.pagina.replace("https://www.", "")}
                </a>
              ) : (
                <span className="text-amber-700">sem página encontrada: busca pelo nome, que pode não achar os anúncios</span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-sm text-zinc-500">
          Os anúncios ativos do cliente e dos concorrentes do cadastro, até {meta.anunciosPorAnunciante} de cada, lidos da página do
          Facebook que o Claude encontrou. Os vídeos vêm com a fala transcrita, que é onde está o gancho. Para mudar a lista, edite os concorrentes na página do cliente, aba Dados, e busque as fontes de
          novo. Para escolher anunciantes pelo ranking do nicho, use a descoberta, mais abaixo.
        </p>
      </>
    ),
    youtube: (
      <>
        <Rotulo texto={`Termos de busca (um por linha, até ${youtube.maxTermos})`}>
          <textarea
            value={yt.termos}
            onChange={(e) => setYt((y) => ({ ...y, termos: e.target.value }))}
            onBlur={guardarAgora}
            rows={3}
            placeholder={"Ex.: como escolher [o tipo de produto]\n[o problema que o público tem]\n[nome do concorrente] vale a pena"}
            className={CAMPO}
          />
        </Rotulo>
        <p className="text-xs text-zinc-500">
          Escreva como o público pesquisa: a dúvida, o problema, a comparação. De cada termo entram os {youtube.videosPorTermo} vídeos mais
          comentados entre os mais relevantes no Brasil.
        </p>
        <Rotulo texto="Links de vídeos (opcional, um por linha)">
          <textarea
            value={yt.links}
            onChange={(e) => setYt((y) => ({ ...y, links: e.target.value }))}
            onBlur={guardarAgora}
            rows={2}
            placeholder="Vídeos do cliente ou de concorrentes cujos comentários você quer ler"
            className={CAMPO}
          />
        </Rotulo>
        <p className="text-xs text-zinc-500">
          A coleta é grátis (API oficial do YouTube). O custo é o da extração das evidências (API do Claude), que começa sozinha em seguida; o
          máximo considera o texto e a resposta mais longos possíveis, o normal é bem menos.
        </p>
      </>
    ),
    reclame_aqui: campoPublico("reclame_aqui"),
    google: campoPublico("google"),
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={preparando || ocupado || Boolean(preparo.bloqueio)}
            onClick={preparar}
            className={`rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50 ${
              preparo.ultimo ? "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100" : "bg-acao text-sobre-acao hover:brightness-110"
            }`}
          >
            {preparo.rodando ? "O Claude está buscando as fontes..." : preparando ? "Iniciando..." : preparo.ultimo ? "Buscar as fontes de novo" : "Montar o estudo"}
          </button>
          <Pago rotulo={`até ${usd(preparo.tetoUsd)}`} />
          <span className="min-w-0 flex-1 basis-72 text-sm text-zinc-500">
            {preparo.ultimo
              ? "O Claude busca de novo, a partir dos dados do cliente, os termos do YouTube, as páginas do Reclame Aqui e do Facebook e os links do Google."
              : "O Claude lê os dados do cliente e busca onde coletar. Depois mostra aqui o que vai coletar e quanto custa, para você conferir e confirmar. Aí coleta tudo e analisa."}
          </span>
        </div>
        {preparo.bloqueio && <p className="text-sm text-amber-700">{preparo.bloqueio}</p>}
        {erroPreparo && <p className="text-sm text-red-700">{erroPreparo}</p>}
        {montagem && !preparo.rodando && (
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">
            Fontes prontas. Tudo o que dá para coletar já está marcado abaixo, com a análise no fim. Abra uma fonte para conferir ou
            corrigir, desmarque o que não quiser e confirme.
          </p>
        )}
        {preparo.ultimo && !preparo.rodando && (
          <p className="text-sm text-zinc-600">
            <span className="font-medium text-zinc-900">Preenchido pelo Claude em {preparo.ultimo.em}.</span> {preparo.ultimo.resumo}
          </p>
        )}
      </div>

      {GRUPOS_FONTE.map((g) => (
        <section key={g.nome} className="space-y-2 pt-1">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{g.nome}</h3>
            <p className="text-xs text-zinc-500">{g.apoio}</p>
          </div>
          {linhas.filter((l) => (g.chaves as readonly string[]).includes(l.chave)).sort((a, b) => g.chaves.indexOf(a.chave as never) - g.chaves.indexOf(b.chave as never)).map((l) => {
        const pendencia = l.bloqueio ?? falta(l.chave);
        const marcada = marcadas.includes(l.chave) && !pendencia;
        const estaAberta = aberta === l.chave;
        return (
          <div key={l.chave} className={`rounded-2xl border bg-zinc-50 ${marcada ? "border-acao" : "border-zinc-200"}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <input
                type="checkbox"
                checked={marcada}
                disabled={Boolean(pendencia) || pendente}
                onChange={() => marcar(l.chave)}
                aria-label={`Marcar ${l.titulo} para coletar`}
                title={pendencia ?? undefined}
                className="h-4 w-4 shrink-0 accent-acao disabled:opacity-40"
              />
              <button
                type="button"
                onClick={() => setAberta(estaAberta ? null : l.chave)}
                aria-expanded={estaAberta}
                className="flex min-w-0 flex-1 basis-64 items-center gap-3 rounded-lg text-left"
              >
                <svg
                  viewBox="0 0 16 16"
                  className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform motion-reduce:transition-none ${estaAberta ? "rotate-90" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden
                >
                  <path d="m6 3.5 4.5 4.5L6 12.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-zinc-900">{l.titulo}</span>
                  <span className="block truncate text-sm text-zinc-500">{l.apoio}</span>
                </span>
              </button>
              <span className="flex flex-wrap items-center gap-2">
                {l.rodando ? (
                  <Selo tom="azul" icone="rodando">
                    {l.estado}
                  </Selo>
                ) : (
                  <Selo tom={l.feita ? "verde" : "cinza"} icone={l.feita ? "feito" : undefined}>
                    {l.estado}
                  </Selo>
                )}
                {pendencia ? <Selo tom="cinza">{l.bloqueio ? "falta uma chave" : pendencia}</Selo> : <Pago rotulo={`até ${usd(custo(l.chave))}`} />}
              </span>
            </div>
            {estaAberta && (
              <div className="border-t border-zinc-200 px-4 py-4">
                <div className="max-w-2xl space-y-3">
                  {l.bloqueio && <p className="text-sm text-amber-700">{l.bloqueio}</p>}
                  {conteudo[l.chave]}
                </div>
              </div>
            )}
          </div>
        );
      })}
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          disabled={pendente || ocupado || prontas.length === 0}
          onClick={rodar}
          className="rounded-full bg-acao px-4 py-2 text-sm font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente
            ? "Iniciando..."
            : ocupado
              ? "Aguarde a execução em andamento..."
              : prontas.length === 0
                ? "Marque as fontes para coletar"
                : montagem
                  ? "Confirmar e montar o estudo"
                  : prontas.length === 1
                    ? "Coletar a fonte marcada"
                    : `Coletar as ${prontas.length} fontes marcadas`}
        </button>
        {/* Com a análise, o total deixa de ser teto: a parte dela é estimada. */}
        {prontas.length > 0 && <Pago rotulo={`${analisar ? "cerca de" : "no máximo"} ${usd(total)}`} />}
        <label className="flex items-center gap-2 text-sm text-zinc-700">
          <input
            type="checkbox"
            checked={analisar}
            disabled={pendente}
            onChange={(e) => setAnalisar(e.target.checked)}
            className="h-4 w-4 accent-acao"
          />
          Analisar ao terminar
          {prontas.length > 0 && <span className="text-zinc-500">(mais cerca de {usd(custoAnalise)})</span>}
        </label>
      </div>
      <p className="text-xs text-zinc-500">
        As fontes rodam uma depois da outra. Você pode parar a qualquer momento; parar cancela o resto da fila.
        {analisar && " A análise roda no fim, sobre todas as evidências do cliente; o custo dela é estimado, porque depende do que a coleta trouxer."}
      </p>
      {msg && (
        <div className={`space-y-1 text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>
          {msg.textos.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      )}
    </div>
  );
}

function Rotulo({ texto, children }: { texto: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium text-zinc-900">{texto}</span>
      {children}
    </label>
  );
}
