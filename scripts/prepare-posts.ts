import { renderSitemap, staticPublicRoutes } from '../server/sitemap';
import { writeFileSync } from 'node:fs';

// Posts live exclusively in SQLite (runtime SSR + dynamic /sitemap.xml).
// Only static routes are prerendered at build time.
const baseUrl = process.env['BASE_URL'] || 'https://banegasn.dev';
writeFileSync('public/sitemap.xml', renderSitemap([], baseUrl));
writeFileSync('prerender-routes.txt', staticPublicRoutes.join('\n') + '\n');
console.log(
    `Generated static prerender routes (${staticPublicRoutes.length}) and baseline sitemap.`,
);
