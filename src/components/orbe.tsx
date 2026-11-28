"use client";

import { useEffect, useRef } from "react";

// A esfera do chat (D54): o próprio vídeo de referência que o Breno mandou (bolha de vidro com plasma dentro),
// recortado em círculo e tocando em laço. Foi o único jeito de ficar igual: as tentativas de desenhar a esfera
// por código (CSS e canvas) ficaram parecidas, nunca iguais.
// Arquivos em public/: orbe.mp4 (laço de 17 s, com o fim emendado no começo) e orbe.jpg (quadro parado).
// ATENÇÃO: o vídeo é de terceiros, tirado de um pin do Pinterest, sem licença conferida. Serve para o uso local
// do Breno; antes de publicar o sistema para a equipe ou para cliente, trocar por um vídeo licenciado ou próprio.
//
// `sempre`: toca o tempo todo (a esfera grande da conversa vazia). Sem isso, a esfera fica no quadro parado e só
// toca enquanto `ativo` (a pequena ao lado de cada resposta: várias tocando juntas pesariam à toa).
// `ativo`: o Claude está respondendo; o vídeo acelera (de 0,75 para 1,45 vez) e a esfera clareia.
// `pulso`: qualquer número que muda quando há "fala" (texto chegando ou sendo digitado); cada mudança dá um
// pequeno salto de tamanho.

export function Orbe({
  className = "",
  ativo = false,
  pulso = 0,
  sempre = false,
}: {
  className?: string;
  ativo?: boolean;
  pulso?: number;
  sempre?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const ultimo = useRef(0);
  const tocar = sempre || ativo;

  // Toca só quando deve e quando está na tela.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let naTela = true;
    const aplicar = () => {
      if (tocar && naTela) void el.play().catch(() => {});
      else el.pause();
    };
    const olho = new IntersectionObserver(([entrada]) => {
      naTela = entrada.isIntersecting;
      aplicar();
    });
    olho.observe(el);
    aplicar();
    return () => {
      olho.disconnect();
      el.pause();
    };
  }, [tocar]);

  // Respondendo: a velocidade sobe aos poucos, e volta aos poucos.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const alvo = ativo ? 1.45 : 0.75;
    let pedido = 0;
    const passo = () => {
      const falta = alvo - el.playbackRate;
      if (Math.abs(falta) < 0.03) {
        el.playbackRate = alvo;
        return;
      }
      el.playbackRate += falta * 0.08;
      pedido = requestAnimationFrame(passo);
    };
    pedido = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(pedido);
  }, [ativo]);

  useEffect(() => {
    const el = video.current;
    const agora = performance.now();
    if (!pulso || !el || agora - ultimo.current < 170) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ultimo.current = agora;
    const forca = 1.05 + Math.random() * 0.07;
    el.animate([{ transform: "scale(1)" }, { transform: `scale(${forca})` }, { transform: "scale(1)" }], { duration: 360, easing: "ease-out" });
  }, [pulso]);

  return (
    <video
      ref={video}
      src="/orbe.mp4"
      poster="/orbe.jpg"
      muted
      loop
      playsInline
      preload={sempre ? "auto" : "metadata"}
      aria-hidden
      tabIndex={-1}
      disablePictureInPicture
      className={`orbe pointer-events-none block shrink-0 object-cover ${ativo ? "orbe-ativa" : ""} ${className}`}
    />
  );
}
