// Validação de anexos pelo conteúdo (assinatura do arquivo), não pela extensão informada.
export const TIPOS: Record<string, { mime: string; ext: string[] }> = {
  pdf: { mime: 'application/pdf', ext: ['pdf'] },
  png: { mime: 'image/png', ext: ['png'] },
  jpg: { mime: 'image/jpeg', ext: ['jpg', 'jpeg'] },
  webp: { mime: 'image/webp', ext: ['webp'] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: ['docx'] }
};

export function detectarTipo(bytes: Uint8Array, nome: string): keyof typeof TIPOS | null {
  const b = (i: number) => bytes[i];
  const ext = (nome.split('.').pop() || '').toLowerCase();
  let tipo: keyof typeof TIPOS | null = null;
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) tipo = 'pdf';
  else if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) tipo = 'png';
  else if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) tipo = 'jpg';
  else if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) tipo = 'webp';
  else if (b(0) === 0x50 && b(1) === 0x4b && b(2) === 0x03 && b(3) === 0x04 && ext === 'docx') tipo = 'docx';
  if (!tipo || !TIPOS[tipo].ext.includes(ext)) return null;
  return tipo;
}

export function nomeSeguro(nome: string): string {
  const limpo = nome.normalize('NFKC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  return (limpo || 'arquivo').slice(-120);
}
