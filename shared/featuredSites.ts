/**
 * Suggested sites on the new-tab page (the "Suggested" section), Raycast
 * Store–style discovery for sites that work with the wallet.
 *
 * Curated by the team: add only sites that are live and verified to work with
 * BSV Browser's wallet. The section is hidden while this list is empty.
 *
 *   { title: 'Example', url: 'https://example.com', description: 'One line on what it does' }
 */
export interface FeaturedSite {
  title: string
  url: string
  description?: string
}

export const FEATURED_SITES: FeaturedSite[] = []
