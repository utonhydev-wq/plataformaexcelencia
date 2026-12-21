export interface TriggerRectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface CustomSelectLayout {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const VIEWPORT_MARGIN = 10;
const TRIGGER_GAP = 6;
const MAX_MENU_HEIGHT = 256; // max-h-64 (16rem)
const ESTIMATED_OPTION_HEIGHT = 40;
const MENU_VERTICAL_PADDING = 14;

/**
 * Calcula a posição `fixed` do menu flutuante do CustomSelect:
 * - Abre para baixo por padrão; abre para cima automaticamente se estiver perto da base.
 * - Garante largura mínima inteligente (`minWidth`, padrão 200px) para não cortar rótulos
 *   quando o trigger for estreito, sem nunca estourar as margens da viewport.
 */
export function computeCustomSelectLayout(params: {
  triggerRect: TriggerRectLike;
  viewportWidth: number;
  viewportHeight: number;
  optionCount: number;
  measuredHeight?: number;
  minWidth?: number;
}): CustomSelectLayout {
  const {
    triggerRect,
    viewportWidth,
    viewportHeight,
    optionCount,
    measuredHeight,
    minWidth = 200,
  } = params;

  const maxAllowedWidth = Math.max(120, viewportWidth - VIEWPORT_MARGIN * 2);
  const width = Math.min(Math.max(triggerRect.width, minWidth), maxAllowedWidth);

  const estimatedHeight = Math.min(
    MAX_MENU_HEIGHT,
    Math.max(1, optionCount) * ESTIMATED_OPTION_HEIGHT + MENU_VERTICAL_PADDING
  );
  const effectiveHeight = measuredHeight
    ? Math.min(MAX_MENU_HEIGHT, measuredHeight)
    : estimatedHeight;

  const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - VIEWPORT_MARGIN - TRIGGER_GAP);
  const spaceAbove = Math.max(0, triggerRect.top - VIEWPORT_MARGIN - TRIGGER_GAP);
  const openUpward = spaceBelow < effectiveHeight && spaceAbove > spaceBelow;

  // Alinha à esquerda do trigger por padrão; se estourar a direita, alinha à direita ou encosta na margem
  let left = triggerRect.left;
  if (left + width > viewportWidth - VIEWPORT_MARGIN) {
    left = triggerRect.right - width;
  }
  left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(left, viewportWidth - width - VIEWPORT_MARGIN)
  );

  if (openUpward) {
    const maxHeight = Math.max(110, Math.min(MAX_MENU_HEIGHT, spaceAbove));
    const renderedHeight = Math.min(effectiveHeight, maxHeight);
    const top = Math.max(VIEWPORT_MARGIN, triggerRect.top - renderedHeight - TRIGGER_GAP);
    return {
      top,
      left,
      width,
      maxHeight,
      placement: 'top',
    };
  }

  const maxHeight = Math.max(110, Math.min(MAX_MENU_HEIGHT, spaceBelow));
  const top = Math.min(
    viewportHeight - VIEWPORT_MARGIN - Math.min(effectiveHeight, maxHeight),
    triggerRect.bottom + TRIGGER_GAP
  );

  return {
    top: Math.max(VIEWPORT_MARGIN, top),
    left,
    width,
    maxHeight,
    placement: 'bottom',
  };
}
