import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateResizedDimensions,
  estimateBase64ByteSize,
  formatFileSizeKb,
  HARD_MAX_BASE64_BYTES,
  MAX_IMAGE_DIMENSION,
  MAX_INLINE_ESSAY_IMAGES,
  parseExifOrientation,
  shouldUseSubcollectionForEssayImages,
  validateEssayImageFile,
} from './imageCompressor.ts';

function buildMinimalJpegWithExifOrientation(orientation: number, littleEndian = true): ArrayBuffer {
  // SOI (2) + APP1 marker (2) + length (2) + "Exif\0\0" (6) + TIFF header (8) + IFD count (2) + 1 entry (12)
  const buf = new ArrayBuffer(36);
  const view = new DataView(buf);
  view.setUint16(0, 0xffd8, false); // SOI
  view.setUint16(2, 0xffe1, false); // APP1
  view.setUint16(4, 30, false); // segment length
  view.setUint32(6, 0x45786966, false); // "Exif"
  view.setUint16(10, 0x0000, false); // \0\0

  const tiff = 12;
  view.setUint16(tiff, littleEndian ? 0x4949 : 0x4d4d, false);
  view.setUint16(tiff + 2, 0x002a, littleEndian);
  view.setUint32(tiff + 4, 8, littleEndian); // first IFD offset
  view.setUint16(tiff + 8, 1, littleEndian); // 1 entry
  view.setUint16(tiff + 10, 0x0112, littleEndian); // Orientation tag
  view.setUint16(tiff + 12, 3, littleEndian); // SHORT
  view.setUint32(tiff + 14, 1, littleEndian); // count = 1
  view.setUint16(tiff + 18, orientation, littleEndian);
  return buf;
}

describe('imageCompressor pure utilities', () => {
  it('resizes portrait mobile photos preserving aspect ratio up to 1400px', () => {
    const res = calculateResizedDimensions(3024, 4032, MAX_IMAGE_DIMENSION);
    assert.equal(res.height, 1400);
    assert.equal(res.width, 1050);
  });

  it('resizes landscape photos preserving aspect ratio up to 1400px', () => {
    const res = calculateResizedDimensions(4000, 2000, MAX_IMAGE_DIMENSION);
    assert.equal(res.width, 1400);
    assert.equal(res.height, 700);
  });

  it('does not upscale images already within 1400px', () => {
    const res = calculateResizedDimensions(960, 1280, MAX_IMAGE_DIMENSION);
    assert.equal(res.width, 960);
    assert.equal(res.height, 1280);
  });

  it('rejects HEIC/HEIF and non-image formats with clear Portuguese guidance', () => {
    const heic = validateEssayImageFile({ name: 'IMG_2027.HEIC', type: 'image/heic', size: 120000 });
    assert.equal(heic.valid, false);
    assert.match(heic.error ?? '', /JPG, PNG ou WebP/);

    const heicByExt = validateEssayImageFile({ name: 'foto_iphone.heif', type: '', size: 80000 });
    assert.equal(heicByExt.valid, false);
    assert.match(heicByExt.error ?? '', /HEIC\/HEIF/);

    const pdf = validateEssayImageFile({ name: 'redacao.pdf', type: 'application/pdf', size: 50000 });
    assert.equal(pdf.valid, false);
    assert.match(pdf.error ?? '', /JPG, PNG ou WebP/);

    const empty = validateEssayImageFile({ name: 'vazio.jpg', type: 'image/jpeg', size: 0 });
    assert.equal(empty.valid, false);
  });

  it('accepts valid JPG, PNG and WebP files (including empty MIME fallback by extension)', () => {
    assert.equal(validateEssayImageFile({ name: 'folha1.jpg', type: 'image/jpeg', size: 250000 }).valid, true);
    assert.equal(validateEssayImageFile({ name: 'folha1.png', type: 'image/png', size: 500000 }).valid, true);
    assert.equal(validateEssayImageFile({ name: 'folha1.webp', type: 'image/webp', size: 190000 }).valid, true);
    assert.equal(validateEssayImageFile({ name: 'camera_android.jpeg', type: '', size: 320000 }).valid, true);
  });

  it('parses EXIF orientation tags for both little-endian and big-endian JPEGs', () => {
    assert.equal(parseExifOrientation(buildMinimalJpegWithExifOrientation(6, true)), 6);
    assert.equal(parseExifOrientation(buildMinimalJpegWithExifOrientation(8, false)), 8);
    assert.equal(parseExifOrientation(buildMinimalJpegWithExifOrientation(3, true)), 3);
    assert.equal(parseExifOrientation(new ArrayBuffer(16)), 1);
  });

  it('calculates exact Base64 byte size and formats KB labels cleanly', () => {
    const sample = 'data:image/webp;base64,' + 'A'.repeat(200 * 1024);
    assert.equal(estimateBase64ByteSize(sample), 23 + 200 * 1024);
    assert.equal(formatFileSizeKb(215 * 1024), '215 KB');
    assert.equal(formatFileSizeKb(1.5 * 1024 * 1024), '1,50 MB');
  });

  it('uses Firestore subcollection automatically when > 2 images or when inline payload exceeds safe threshold', () => {
    const smallImg = 'data:image/webp;base64,' + 'A'.repeat(220 * 1024);
    assert.equal(MAX_INLINE_ESSAY_IMAGES, 2);
    assert.equal(shouldUseSubcollectionForEssayImages([
      { dataUrl: smallImg },
      { dataUrl: smallImg },
    ]), false);

    // 3 photos -> MUST move to subcollection essays/{essayId}/images/{imageId}
    assert.equal(shouldUseSubcollectionForEssayImages([
      { dataUrl: smallImg },
      { dataUrl: smallImg },
      { dataUrl: smallImg },
    ]), true);

    // 2 photos + 1 dense corrected photo pushing past 820 KB safe limit -> moves to subcollection
    const nearCapImg = 'data:image/webp;base64,' + 'A'.repeat(380 * 1024);
    assert.equal(
      shouldUseSubcollectionForEssayImages(
        [{ dataUrl: nearCapImg }, { dataUrl: nearCapImg }],
        'data:image/webp;base64,' + 'A'.repeat(200 * 1024)
      ),
      true
    );

    assert.equal(HARD_MAX_BASE64_BYTES, 400 * 1024);
  });
});
