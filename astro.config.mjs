import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: process.env.SITE_URL || 'https://jptedori.com',
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    sitemap({
      // Exclude admin, 404, upload/QR utility routes, and any noindex redirect stub routes (use Worker 301 for old paths)
      filter: (page) =>
        !page.includes('/admin') &&
        !page.includes('/404') &&
        !page.includes('/editor') &&
        !page.includes('/m-upload') &&
        !page.includes('/q/') &&
        !page.includes('/proof'),
      serialize(item) {
        item.lastmod = new Date().toISOString();
        return item;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
