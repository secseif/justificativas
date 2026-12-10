'use client';

export type ImagemSel = { dados: string; nome: string };

/** Reduz a imagem no aparelho (máx. 1920 px, JPEG) para enviar rápido mesmo no 4G */
export function reduzirImagem(f: File, max = 1920): Promise<ImagemSel> {
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpe?g|webp|gif|heic|heif)$/i.test(f.type) && !/\.(png|jpe?g|webp|heic)$/i.test(f.name)) return rej(new Error('Envie apenas imagens (print ou foto).'));
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const esc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * esc);
      c.height = Math.round(img.height * esc);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.85;
      let dados = c.toDataURL('image/jpeg', q);
      while (dados.length > 2_800_000 && q > 0.4) dados = c.toDataURL('image/jpeg', (q -= 0.15));
      res({ dados, nome: (f.name || 'print').replace(/\.[^.]+$/, '') + '.jpg' });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('Não foi possível ler a imagem. Tente um print em PNG ou JPG.'));
    };
    img.src = url;
  });
}
