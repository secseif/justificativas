import type { MetadataRoute } from 'next';

// O sistema não aparece no Google: quem vende é o site de apresentação (projeto separado)
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', disallow: '/' }] };
}
