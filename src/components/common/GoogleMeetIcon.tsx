import React from 'react';

/**
 * Ícone vetorial oficial do Google Meet (SVG inline 4 cores: verde, azul, amarelo e vermelho).
 * Renderização nítida sem depender de URLs externas.
 */
export function GoogleMeetIcon({
  className = 'w-[18px] h-[18px] shrink-0',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Corpo verde principal */}
      <path
        d="M27.5 14H15.5V34H27.5C29.433 34 31 32.433 31 30.5V17.5C31 15.567 29.433 14 27.5 14Z"
        fill="#00AC47"
      />
      {/* Canto inferior esquerdo azul */}
      <path
        d="M5 24V34.5C5 36.433 6.567 38 8.5 38H16V29H12V24H5Z"
        fill="#0066DA"
      />
      {/* Faixa inferior verde */}
      <path d="M16 29V38H27.5C29.433 38 31 36.433 31 34.5V29H16Z" fill="#00AC47" />
      {/* Canto superior esquerdo vermelho dobrado */}
      <path
        d="M16 10L5 21H12.5C14.433 21 16 19.433 16 17.5V10Z"
        fill="#EA4335"
      />
      {/* Lateral esquerda azul */}
      <path d="M5 21V29H12V21H5Z" fill="#2684FC" />
      {/* Faixa superior amarela */}
      <path
        d="M16 10V19H31V13.5C31 11.567 29.433 10 27.5 10H16Z"
        fill="#FFBA00"
      />
      {/* Bico/câmera direita verde */}
      <path
        d="M31 18.6L39.8 11.4C41.1 10.35 43 11.27 43 12.95V35.05C43 36.73 41.1 37.65 39.8 36.6L31 29.4V18.6Z"
        fill="#00AC47"
      />
      {/* Dobra verde escura na interseção da câmera */}
      <path d="M31 29.4L36.8 34.15V29H31V29.4Z" fill="#00832D" />
      <path d="M31 18.6V29.4L36.8 24V13.85L31 18.6Z" fill="#00832D" />
      {/* Lente direita sobreposta */}
      <path
        d="M36.8 13.85L39.8 11.4C41.1 10.35 43 11.27 43 12.95V35.05C43 36.73 41.1 37.65 39.8 36.6L36.8 34.15V13.85Z"
        fill="#00AC47"
      />
      {/* Área interna central branca da câmera */}
      <rect x="12" y="19" width="14" height="10" rx="1.5" fill="#FFFFFF" />
    </svg>
  );
}
