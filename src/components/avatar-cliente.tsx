// Foto do cliente; sem foto, as iniciais numa cor fixa por nome.
const CORES = [
  "bg-sky-100 text-sky-800",
  "bg-emerald-100 text-emerald-800",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
  "bg-violet-100 text-violet-800",
  "bg-teal-100 text-teal-800",
];

const TAMANHOS = {
  p: "h-8 w-8 text-xs",
  m: "h-11 w-11 text-sm",
  g: "h-20 w-20 text-xl",
};

export function urlFoto(clienteId: string, foto: string | null) {
  return foto ? `/api/clientes/${clienteId}/foto?v=${encodeURIComponent(foto)}` : null;
}

export function AvatarCliente({
  nome,
  url,
  tamanho = "m",
}: {
  nome: string;
  url: string | null;
  tamanho?: keyof typeof TAMANHOS;
}) {
  const classe = `${TAMANHOS[tamanho]} shrink-0 rounded-lg border border-zinc-200`;
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- foto local servida pela própria rota, sem otimização
    return <img src={url} alt={`Foto de ${nome}`} className={`${classe} bg-white object-contain`} />;
  }
  const iniciais = nome
    .split(/\s+/)
    // Só palavras que começam com letra ou número (ignora "·", "-", "&"...).
    .filter((p) => /^[\p{L}\p{N}]/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  let soma = 0;
  for (const c of nome) soma += c.charCodeAt(0);
  return (
    <span aria-hidden className={`${classe} flex items-center justify-center font-semibold ${CORES[soma % CORES.length]}`}>
      {iniciais}
    </span>
  );
}
