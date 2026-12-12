export type ProjectCategory = 'product' | 'client';

export interface PortfolioProject {
    id: string;
    index: string;
    name: string;
    tagline: string;
    category: ProjectCategory;
    categoryLabel: string;
    summary: string;
    capabilities: string[];
    imageUrl: string;
    imageAlt: string;
    url: string;
    urlLabel: string;
}

export const PORTFOLIO_PROJECTS: readonly PortfolioProject[] = [
    {
        id: 'pling',
        index: '01',
        name: 'Pling',
        tagline: 'Private peer-to-peer video rooms & 1080p local recording studio.',
        category: 'product',
        categoryLabel: 'Product',
        summary:
            'Built for effortless browser-based calls with zero sign-up, zero downloads, and zero server media storage. Audio and video flow directly between up to eight participants over WebRTC, paired with an in-browser studio for multi-layout 1080p recordings.',
        capabilities: ['WebRTC P2P', '1080p Local Studio', 'Zero Server Storage'],
        imageUrl: '/images/portfolio/pling.jpg',
        imageAlt: 'Minimal dark studio desk with a laptop displaying a clean peer-to-peer video call',
        url: 'https://pling.banegasn.dev',
        urlLabel: 'pling.banegasn.dev',
    },
    {
        id: 'tivq',
        index: '02',
        name: 'Tivq',
        tagline: 'Share what you create with AI and review it through a single link.',
        category: 'product',
        categoryLabel: 'Product',
        summary:
            'Turns AI-generated reports, interactive prototypes, and slides into clean expiring review links. Collect inline feedback from humans and hand revisions straight back to coding agents via MCP.',
        capabilities: ['AI Artifact Sharing', 'MCP Integration', 'Expiring Links'],
        imageUrl: '/images/portfolio/tivq.jpg',
        imageAlt: 'Tivq visual showcase of floating shared artifacts',
        url: 'https://tivq.link',
        urlLabel: 'tivq.link',
    },
    {
        id: 'banegas-propiedades',
        index: '03',
        name: 'Banegas Propiedades',
        tagline: 'Modern real estate experience designed for clarity and speed.',
        category: 'client',
        categoryLabel: 'Client Work',
        summary:
            'End-to-end digital storefront crafted for a family real estate business in Argentina — elevating property discovery with fast editorial browsing, mobile-first ergonomics, and strong local search visibility.',
        capabilities: ['Real Estate Platform', 'Editorial UX', 'Local Discovery'],
        imageUrl: '/images/portfolio/banegas-propiedades.webp',
        imageAlt: 'Modern bright apartment interior featured for Banegas Propiedades',
        url: 'https://banegasprop.com.ar',
        urlLabel: 'banegasprop.com.ar',
    },
    {
        id: 'trust-ride',
        index: '04',
        name: 'Trust Ride',
        tagline: 'Full web redesign, hosting migration & UK search positioning.',
        category: 'client',
        categoryLabel: 'Client Work',
        summary:
            'Complete digital revitalization for a UK executive taxi and airport transfer service — migrating to faster infrastructure, elevating brand trust through a refined redesign, and positioning for high-intent organic search.',
        capabilities: ['Brand Redesign', 'Hosting Migration', 'SEO Positioning'],
        imageUrl: '/images/portfolio/trust-ride.jpg',
        imageAlt: 'Executive black sedan outside a modern glass airport terminal at dusk',
        url: 'https://trustride.uk',
        urlLabel: 'trustride.uk',
    },
    {
        id: 'achuray',
        index: '05',
        name: 'Achuray',
        tagline: 'Direct browser-to-browser file transfers without size limits.',
        category: 'product',
        categoryLabel: 'Product',
        summary:
            'Send gigabytes privately straight from one device to another over encrypted WebRTC data channels. No cloud upload step, no account walls, and direct-to-disk streaming at full peer speed.',
        capabilities: ['WebRTC DataChannels', 'Unlimited File Size', 'Direct-to-Disk'],
        imageUrl: '/images/portfolio/achuray.jpg',
        imageAlt: 'Minimalist studio scene of a laptop and phone transferring glowing glass data blocks directly',
        url: 'https://achuray.banegasn.dev',
        urlLabel: 'achuray.banegasn.dev',
    },
];
