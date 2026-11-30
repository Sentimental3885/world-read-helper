import { deflateSync } from 'node:zlib';

function pdfFrom(pages, image) {
  const stream = (data, metadata = '') => Buffer.concat([
    Buffer.from('<< /Length ' + data.length + ' ' + metadata + ' >>\nstream\n'), data, Buffer.from('\nendstream'),
  ]);
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const imageId = 4 + pages.length * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pageIds.map((id) => id + ' 0 R').join(' ') + '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pages.flatMap((page, index) => [
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> ' +
      (image ? '/XObject << /Img ' + imageId + ' 0 R >> ' : '') + '>> /Contents ' + (pageIds[index] + 1) + ' 0 R >>',
      stream(Buffer.from(page)),
    ]),
  ];
  if (image) objects.push(stream(deflateSync(Buffer.from(image.pixels)),
    '/Type /XObject /Subtype /Image /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode' +
    ' /Width ' + image.width + ' /Height ' + image.height));
  const header = Buffer.from('%PDF-1.4\n');
  let size = header.length;
  const offsets = [];
  const chunks = objects.map((object, index) => {
    offsets.push(size);
    const chunk = Buffer.concat([Buffer.from((index + 1) + ' 0 obj\n'), Buffer.from(object), Buffer.from('\nendobj\n')]);
    size += chunk.length;
    return chunk;
  });
  const footer = ['xref', '0 ' + (objects.length + 1), '0000000000 65535 f ',
    ...offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n '),
    'trailer', '<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>',
    'startxref', String(size), '%%EOF', ''].join('\n');
  return Buffer.concat([header, ...chunks, Buffer.from(footer)]);
}

const line = (value, x, y, size = 12) => 'BT /F1 ' + size + ' Tf ' + x + ' ' + y + ' Td (' + value + ') Tj ET\n';

export function textPdf(pageCount = 2) {
  const first = line('A READING JOURNAL', 45, 765) + line('Trees in the City', 45, 665, 25) +
    line('The cities planted trees to keep their parks cool.', 45, 610) +
    line('Trees can also cut energy use on hot summer days.', 45, 595) +
    line('Residents checked where the first trees would grow.', 45, 560) +
    line('Then the council chose six public parks for the work.', 45, 545) + line('1', 510, 20);
  const second = line('A READING JOURNAL', 45, 765) +
    line('The left column starts the new chapter.', 45, 665) +
    line('Public transport makes it possible to', 45, 650) +
    line('reach every park without using a car.', 45, 635) +
    line('The right column describes the report.', 318, 665) +
    line('The report shows which areas get shade.', 318, 650) +
    line('Everyone can read the report online.', 318, 635) + line('2', 510, 20);
  return pdfFrom(Array.from({ length: pageCount }, (_, index) => index ? second : first));
}

export function scanPdf(image) {
  return pdfFrom(['q 535 0 0 178 33 589 cm /Img Do Q'], image);
}
