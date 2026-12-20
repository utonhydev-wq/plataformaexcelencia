/**
 * Compressor inteligente de imagens de redação no navegador (Canvas HTML5).
 *
 * Regras de engenharia:
 * - Redimensiona mantendo proporção original (maior lado máximo de 1400px).
 * - Converte para WebP (ou JPEG como fallback automático em navegadores/Safari antigos).
 * - Ajusta qualidade progressivamente (iniciando em 0.78) mirando 180 KB – 280 KB
 *   para manter a letra manuscrita nítida e legível.
 * - Garante teto rígido de 400 KB em Base64 por foto (nunca ultrapassa o limite
 *   de 1 MB por documento no Cloud Firestore).
 * - Trata orientação EXIF de câmeras Android/iPhone sem distorcer nem girar errado.
 */

export const MAX_IMAGE_DIMENSION = 1400;
export const TARGET_MIN_BYTES = 180 * 1024; // 180 KB
export const TARGET_MAX_BYTES = 280 * 1024; // 280 KB
export const HARD_MAX_BASE64_BYTES = 400 * 1024; // 400 KB (teto rígido em Base64)
export const INITIAL_QUALITY = 0.78;
export const MAX_INLINE_ESSAY_IMAGES = 2;
export const SAFE_INLINE_DOCUMENT_IMAGE_BYTES = 820 * 1024; // Folga segura abaixo de 1 MB no Firestore

const QUALITY_LADDER = [0.78, 0.72, 0.66, 0.6, 0.54, 0.48, 0.42, 0.36] as const;
const FALLBACK_DIMENSION_LADDER = [1200, 1050, 920, 800, 680] as const;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const UNSUPPORTED_HEIC_MIME_TYPES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface FileLike {
  name: string;
  type: string;
  size: number;
}

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
}

export interface CompressedEssayImage {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  qualityUsed: number;
}

/**
 * Calcula novas dimensões mantendo a proporção original, limitando o maior lado
 * a `maxDimension` pixels sem nunca ampliar imagens que já sejam menores.
 */
export function calculateResizedDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_IMAGE_DIMENSION
): ImageDimensions {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longestSide = Math.max(width, height);
  if (longestSide <= maxDimension) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }
  const scale = maxDimension / longestSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Retorna o tamanho exato em bytes UTF-8 da string Base64 (Data URL) que será
 * gravada no documento do Cloud Firestore.
 */
export function estimateBase64ByteSize(dataUrl: string): number {
  if (!dataUrl) return 0;
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(dataUrl).byteLength;
  }
  return dataUrl.length;
}

/**
 * Formata bytes para exibição discreta em KB/MB (ex.: "218 KB").
 */
export function formatFileSizeKb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Valida se o arquivo é uma foto suportada (JPG, PNG ou WebP), rejeitando com
 * mensagem clara formatos como HEIC/HEIF antigos ou arquivos inválidos.
 */
export function validateEssayImageFile(file: FileLike): ImageValidationResult {
  const mime = (file.type || '').trim().toLowerCase();
  const extMatch = (file.name || '').trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (
    UNSUPPORTED_HEIC_MIME_TYPES.has(mime) ||
    ext === 'heic' ||
    ext === 'heif'
  ) {
    return {
      valid: false,
      error: 'Formato HEIC/HEIF não suportado. Envie a foto em JPG, PNG ou WebP.',
    };
  }

  const hasValidMime = mime.length > 0 && ALLOWED_IMAGE_MIME_TYPES.has(mime);
  const hasValidExt = ext.length > 0 && ALLOWED_IMAGE_EXTENSIONS.has(ext);

  if (!hasValidMime && !(mime === '' && hasValidExt)) {
    return {
      valid: false,
      error: 'Formato de imagem não suportado. Envie uma foto em JPG, PNG ou WebP.',
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'O arquivo selecionado está vazio. Envie uma foto válida em JPG, PNG ou WebP.',
    };
  }

  if (file.size > 35 * 1024 * 1024) {
    return {
      valid: false,
      error: 'Imagem muito grande (acima de 35 MB). Envie uma foto em JPG, PNG ou WebP.',
    };
  }

  return { valid: true };
}

/**
 * Lê a tag EXIF Orientation (1 a 8) de um buffer JPEG.
 * Retorna 1 (normal) quando o arquivo não é JPEG ou não possui metadado EXIF.
 */
export function parseExifOrientation(buffer: ArrayBuffer): number {
  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
    return 1;
  }

  let offset = 2;
  const length = view.byteLength;

  while (offset + 4 <= length) {
    const marker = view.getUint16(offset, false);
    offset += 2;

    if (marker === 0xffe1) {
      // APP1 segment (EXIF)
      if (offset + 8 > length) return 1;
      const segmentLength = view.getUint16(offset, false);
      const exifStart = offset + 2;
      if (exifStart + 6 > length || view.getUint32(exifStart, false) !== 0x45786966) {
        offset += segmentLength;
        continue;
      }

      const tiffOffset = exifStart + 6;
      if (tiffOffset + 8 > length) return 1;
      const littleEndian = view.getUint16(tiffOffset, false) === 0x4949;
      const firstIfdOffset = view.getUint32(tiffOffset + 4, littleEndian);
      const dirStart = tiffOffset + firstIfdOffset;

      if (dirStart + 2 > length) return 1;
      const entries = view.getUint16(dirStart, littleEndian);

      for (let i = 0; i < entries; i++) {
        const entryOffset = dirStart + 2 + i * 12;
        if (entryOffset + 12 > length) break;
        if (view.getUint16(entryOffset, littleEndian) === 0x0112) {
          const val = view.getUint16(entryOffset + 8, littleEndian);
          return val >= 1 && val <= 8 ? val : 1;
        }
      }
      return 1;
    }

    if ((marker & 0xff00) !== 0xff00) break;
    if (offset + 2 > length) break;
    const size = view.getUint16(offset, false);
    if (size < 2) break;
    offset += size;
  }

  return 1;
}

/**
 * Decide se as imagens da redação devem ser salvas na subcoleção
 * `essays/{essayId}/images/{imageId}` no Cloud Firestore.
 *
 * Usa subcoleção automaticamente quando:
 * - Há mais de 2 fotos na redação (`images.length > 2`), OU
 * - O volume combinado de Base64 (fotos + eventual correção em imagem) supera
 *   a margem segura de 820 KB do documento principal.
 */
export function shouldUseSubcollectionForEssayImages(
  images: ReadonlyArray<{ dataUrl?: string }>,
  correctionFileUrl?: string
): boolean {
  if (images.length > MAX_INLINE_ESSAY_IMAGES) return true;

  let totalBytes = 0;
  for (const img of images) {
    if (img.dataUrl && img.dataUrl.startsWith('data:')) {
      totalBytes += estimateBase64ByteSize(img.dataUrl);
    }
  }
  if (correctionFileUrl && correctionFileUrl.startsWith('data:')) {
    totalBytes += estimateBase64ByteSize(correctionFileUrl);
  }

  return totalBytes > SAFE_INLINE_DOCUMENT_IMAGE_BYTES;
}

let cachedOutputMime: 'image/webp' | 'image/jpeg' | null = null;

function detectBestOutputMimeType(): 'image/webp' | 'image/jpeg' {
  if (cachedOutputMime) return cachedOutputMime;
  if (typeof document === 'undefined') return 'image/jpeg';

  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 2;
    testCanvas.height = 2;
    const encoded = testCanvas.toDataURL('image/webp', INITIAL_QUALITY);
    cachedOutputMime = encoded.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedOutputMime = 'image/jpeg';
  }
  return cachedOutputMime;
}

function browserAutoOrientsImages(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  return CSS.supports('image-orientation', 'from-image');
}

interface DecodedSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  /** Orientação EXIF a aplicar manualmente (1 = nenhuma transformação extra) */
  manualExifOrientation: number;
  cleanup: () => void;
}

async function decodeImageSafely(file: File): Promise<DecodedSource> {
  // Caminho 1 (Preferencial): createImageBitmap com imageOrientation: 'from-image'.
  // Aplica nativamente a rotação EXIF de câmeras Android e iPhone sem distorção.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          manualExifOrientation: 1,
          cleanup: () => {
            try {
              bitmap.close();
            } catch {
              // ignore
            }
          },
        };
      }
      bitmap.close();
    } catch {
      // Fallback para HTMLImageElement abaixo
    }
  }

  // Caminho 2 (Fallback Safari antigo / navegadores sem opções de createImageBitmap)
  let exifOrientation = 1;
  if (!browserAutoOrientsImages()) {
    try {
      const headSlice = await file.slice(0, 128 * 1024).arrayBuffer();
      exifOrientation = parseExifOrientation(headSlice);
    } catch {
      exifOrientation = 1;
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('Não foi possível ler a imagem. Envie o arquivo em JPG, PNG ou WebP.'));
      el.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (naturalWidth <= 0 || naturalHeight <= 0) {
      URL.revokeObjectURL(objectUrl);
      throw new Error('Dimensões inválidas na imagem selecionada. Envie JPG, PNG ou WebP.');
    }

    return {
      source: img,
      width: naturalWidth,
      height: naturalHeight,
      manualExifOrientation: exifOrientation,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function drawOrientedToCanvas(
  decoded: DecodedSource,
  maxDimension: number
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const orientation = decoded.manualExifOrientation;
  const swapAxes = orientation >= 5 && orientation <= 8;
  const effectiveSrcWidth = swapAxes ? decoded.height : decoded.width;
  const effectiveSrcHeight = swapAxes ? decoded.width : decoded.height;

  const { width, height } = calculateResizedDimensions(
    effectiveSrcWidth,
    effectiveSrcHeight,
    maxDimension
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível inicializar o compressor de imagem no navegador.');
  }

  // Fundo branco evita artefatos escuros em PNGs transparentes ao converter para JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  switch (orientation) {
    case 2:
      ctx.transform(-1, 0, 0, 1, width, 0);
      break;
    case 3:
      ctx.transform(-1, 0, 0, -1, width, height);
      break;
    case 4:
      ctx.transform(1, 0, 0, -1, 0, height);
      break;
    case 5:
      ctx.transform(0, 1, 1, 0, 0, 0);
      break;
    case 6:
      ctx.transform(0, 1, -1, 0, width, 0);
      break;
    case 7:
      ctx.transform(0, -1, -1, 0, width, height);
      break;
    case 8:
      ctx.transform(0, -1, 1, 0, 0, height);
      break;
    default:
      break;
  }

  const drawW = swapAxes ? height : width;
  const drawH = swapAxes ? width : height;
  ctx.drawImage(decoded.source, 0, 0, drawW, drawH);
  ctx.restore();

  return { canvas, width, height };
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): { dataUrl: string; bytes: number; actualMime: 'image/webp' | 'image/jpeg' } {
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const actualMime: 'image/webp' | 'image/jpeg' = dataUrl.startsWith('data:image/webp')
    ? 'image/webp'
    : 'image/jpeg';
  return {
    dataUrl,
    bytes: estimateBase64ByteSize(dataUrl),
    actualMime,
  };
}

/**
 * Comprime uma foto de redação no navegador preservando nitidez da letra manuscrita:
 * - Maior lado <= 1400px (mantendo proporção e orientação correta).
 * - WebP (ou JPEG como fallback em Safari antigo).
 * - Qualidade progressiva iniciando em 0.78 mirando 180 KB – 280 KB.
 * - Garantia estrita: tamanho final em Base64 <= 400 KB.
 */
export async function compressEssayImage(file: File): Promise<CompressedEssayImage> {
  const validation = validateEssayImageFile(file);
  if (!validation.valid) {
    throw new Error(
      validation.error || 'Formato de imagem não suportado. Envie uma foto em JPG, PNG ou WebP.'
    );
  }

  const decoded = await decodeImageSafely(file);
  const preferredMime = detectBestOutputMimeType();

  try {
    const { canvas, width, height } = drawOrientedToCanvas(decoded, MAX_IMAGE_DIMENSION);

    let bestResult = encodeCanvas(canvas, preferredMime, INITIAL_QUALITY);
    let bestQuality: number = INITIAL_QUALITY;
    let bestWidth = width;
    let bestHeight = height;

    // Se já ficou <= 280 KB na qualidade inicial 0.78, mantém nitidez máxima!
    if (bestResult.bytes <= TARGET_MAX_BYTES) {
      return {
        dataUrl: bestResult.dataUrl,
        mimeType: bestResult.actualMime,
        width: bestWidth,
        height: bestHeight,
        originalBytes: file.size,
        compressedBytes: bestResult.bytes,
        qualityUsed: bestQuality,
      };
    }

    // Ajuste progressivo de qualidade mirando a faixa 180 KB – 280 KB
    let previousQuality: number = INITIAL_QUALITY;
    let previousBytes = bestResult.bytes;

    for (let i = 1; i < QUALITY_LADDER.length; i++) {
      const q = QUALITY_LADDER[i];
      const attempt = encodeCanvas(canvas, preferredMime, q);
      bestResult = attempt;
      bestQuality = q;

      if (attempt.bytes <= TARGET_MAX_BYTES) {
        // Se caiu abaixo de 180 KB vindo de cima de 280 KB, testa ponto médio para
        // preservar o máximo de nitidez dentro da faixa 180 KB – 280 KB.
        if (attempt.bytes < TARGET_MIN_BYTES && previousBytes > TARGET_MAX_BYTES) {
          const midQ = Number(((previousQuality + q) / 2).toFixed(2));
          if (midQ !== q && midQ !== previousQuality) {
            const midAttempt = encodeCanvas(canvas, preferredMime, midQ);
            if (midAttempt.bytes <= TARGET_MAX_BYTES) {
              bestResult = midAttempt;
              bestQuality = midQ;
            }
          }
        }
        break;
      }

      previousQuality = q;
      previousBytes = attempt.bytes;
    }

    // Proteção absoluta: se uma redação extremamente detalhada ainda passou de 400 KB
    // em Base64, reduz suavemente a resolução até ficar garantidamente <= 400 KB.
    if (bestResult.bytes > HARD_MAX_BASE64_BYTES) {
      for (const fallbackDim of FALLBACK_DIMENSION_LADDER) {
        const resized = drawOrientedToCanvas(decoded, fallbackDim);
        for (const q of [0.66, 0.56, 0.46, 0.36, 0.28]) {
          const attempt = encodeCanvas(resized.canvas, preferredMime, q);
          bestResult = attempt;
          bestQuality = q;
          bestWidth = resized.width;
          bestHeight = resized.height;
          if (attempt.bytes <= TARGET_MAX_BYTES || attempt.bytes <= HARD_MAX_BASE64_BYTES) {
            break;
          }
        }
        if (bestResult.bytes <= HARD_MAX_BASE64_BYTES) {
          break;
        }
      }
    }

    if (bestResult.bytes > HARD_MAX_BASE64_BYTES) {
      throw new Error(
        'A imagem é densa demais para ser otimizada abaixo de 400 KB. Tente fotografar com menos ruído ou enviar em JPG/WebP.'
      );
    }

    return {
      dataUrl: bestResult.dataUrl,
      mimeType: bestResult.actualMime,
      width: bestWidth,
      height: bestHeight,
      originalBytes: file.size,
      compressedBytes: bestResult.bytes,
      qualityUsed: bestQuality,
    };
  } finally {
    decoded.cleanup();
  }
}
