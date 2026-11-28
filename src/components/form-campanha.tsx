"use client";

import { useState, useTransition } from "react";

type Inicial = { nome: string; inicio: string | null; fim: string | null; oferta: string; regras: string };

// Criar ou editar uma campanha pontual (Black Friday, aniversário...). Não chama o Claude.
export function FormCampanha({
  inicial,
  rotulo,
  acao,
  aoSalvar,
}: {
  inicial?: Inicial;
  rotulo: string;
  acao: (form: FormData) => Promise<void>;
  aoSalvar?: () => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [pendente, iniciar] = useTransition();
  const classe = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2";

  return (
    <form
      action={(form) =>
        iniciar(async () => {
          try {
            setErro(null);
            await acao(form);
            setSalvo(true);
            aoSalvar?.();
          } catch (e) {
            setErro(e instanceof Error ? e.message : String(e));
          }
        })
      }
      onChange={() => setSalvo(false)}
      className="max-w-2xl space-y-3 text-sm"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_150px_150px]">
        <label className="block space-y-1">
          <span className="font-medium">Nome *</span>
          <input name="nome" required defaultValue={inicial?.nome} placeholder="Ex.: Black Friday 2026" className={classe} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Início</span>
          <input name="inicio" type="date" defaultValue={inicial?.inicio ?? ""} className={classe} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Fim</span>
          <input name="fim" type="date" defaultValue={inicial?.fim ?? ""} className={classe} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="font-medium">Oferta da campanha</span>
        <textarea
          name="oferta"
          rows={4}
          defaultValue={inicial?.oferta}
          placeholder="O que muda: preço, desconto, condição, prazo, bônus. Esses fatos valem acima da base nos lotes da campanha."
          className={classe}
        />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Regras da campanha</span>
        <textarea
          name="regras"
          rows={3}
          defaultValue={inicial?.regras}
          placeholder="Mensagem central, CTA, urgência, o que não pode dizer, páginas de destino."
          className={classe}
        />
      </label>
      {erro && <p className="text-red-700">{erro}</p>}
      <div className="flex items-center gap-3">
        <button
          disabled={pendente}
          className="rounded-full bg-acao px-4 py-2 font-medium text-sobre-acao hover:brightness-110 disabled:opacity-50"
        >
          {pendente ? "Salvando..." : rotulo}
        </button>
        {salvo && !pendente && <span className="text-emerald-700">Salvo.</span>}
      </div>
    </form>
  );
}

// Cria uma campanha nova: o formulário só aparece depois do clique.
export function NovaCampanha({ acao }: { acao: (form: FormData) => Promise<void> }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="rounded-full border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-50"
      >
        Nova campanha
      </button>
    );
  }
  return (
    <div className="rounded-lg border border-zinc-200 p-3">
      <FormCampanha rotulo="Criar campanha" acao={acao} aoSalvar={() => setAberto(false)} />
    </div>
  );
}

export function BotaoExcluirCampanha({ nome, acao }: { nome: string; acao: () => Promise<void> }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={pendente}
      onClick={() => {
        if (!window.confirm(`Excluir a campanha "${nome}" e os materiais dela? Os lotes já feitos continuam.`)) return;
        iniciar(() => acao());
      }}
      className="text-sm text-zinc-600 hover:underline disabled:opacity-50"
    >
      {pendente ? "Excluindo..." : "Excluir campanha"}
    </button>
  );
}
