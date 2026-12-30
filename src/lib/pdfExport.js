/**
 * Generate a single-page A4 landscape PDF embedding the given canvas as a high-res JPEG.
 * Zero external dependencies — outputs a valid PDF 1.4 Blob.
 * A4 landscape dimensions in PDF points (1/72 inch): 841.89 x 595.28 pt (297mm x 210mm).
 *
 * @param {HTMLCanvasElement} canvas
 * @returns {Blob}
 */
export function canvasToA4LandscapePdfBlob(canvas) {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = dataUrl.split(',')[1];
  const binaryStr = atob(base64);
  const jpegBytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    jpegBytes[i] = binaryStr.charCodeAt(i);
  }

  const encoder = new TextEncoder();
  const pageWidthPt = 841.89;
  const pageHeightPt = 595.28;
  const imgW = canvas.width;
  const imgH = canvas.height;

  const chunks = [];
  let offset = 0;
  const xrefOffsets = [0]; // object 0 is always free

  function pushText(str) {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    offset += bytes.length;
  }

  function pushBytes(bytes) {
    chunks.push(bytes);
    offset += bytes.length;
  }

  function startObj(num) {
    xrefOffsets[num] = offset;
    pushText(`${num} 0 obj\n`);
  }

  // Header (with binary comment bytes)
  pushText('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // 1: Catalog
  startObj(1);
  pushText('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  startObj(2);
  pushText('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  startObj(3);
  pushText(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt.toFixed(2)} ${pageHeightPt.toFixed(2)}] ` +
      `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (DCTDecode = raw JPEG stream)
  startObj(4);
  pushText(
    `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushText('\nendstream\nendobj\n');

  // 5: Content stream drawing image full-bleed on A4 landscape
  const contentStream = `q\n${pageWidthPt.toFixed(2)} 0 0 ${pageHeightPt.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encoder.encode(contentStream);
  startObj(5);
  pushText(`<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushText('endstream\nendobj\n');

  // Cross-reference table
  const xrefStart = offset;
  pushText(`xref\n0 ${xrefOffsets.length}\n`);
  pushText('0000000000 65535 f \n');
  for (let i = 1; i < xrefOffsets.length; i++) {
    pushText(`${String(xrefOffsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushText(
    `trailer\n<< /Size ${xrefOffsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  return new Blob(chunks, { type: 'application/pdf' });
}
