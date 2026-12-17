import { PDFDocument } from 'pdf-lib';

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error();
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    self.postMessage(pdf.getPageCount());
  } catch {
    self.postMessage(0);
  }
};
