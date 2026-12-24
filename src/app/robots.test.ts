import { describe, it, expect } from 'vitest';
import robots from './robots';
import { SITE_CONFIG } from '@/config/site-config';

describe('robots() route handler', () => {
  it('returns valid crawler rules and sitemap location', () => {
    const config = robots();

    expect(config.sitemap).toBe(`${SITE_CONFIG.SITE_URL}/sitemap.xml`);
    expect(config.rules).toBeDefined();

    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rules.userAgent).toBe('*');
  });

  it('allows public canonical pages while strictly disallowing query parameter search crawling and private routes', () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;

    const allowed = Array.isArray(rules.allow) ? rules.allow : [rules.allow];
    const disallowed = Array.isArray(rules.disallow) ? rules.disallow : [rules.disallow];

    expect(allowed).toContain('/');
    expect(allowed).toContain('/privacy');
    expect(allowed).toContain('/terms');
    expect(allowed).toContain('/copyright');
    expect(allowed).toContain('/genres/');
    expect(allowed).toContain('/collections/');
    expect(allowed).toContain('/authors/');
    expect(allowed).toContain('/eras/');
    expect(allowed).toContain('/popular');
    expect(allowed).toContain('/languages/');
    expect(allowed).toContain('/compendium');
    expect(allowed).toContain('/read/');
    expect(allowed).toContain('/u/');
    expect(allowed).toContain('/covers/');
    expect(allowed).toContain('/og/site.png');
    expect(allowed).not.toContain('/og/books/');
    expect(disallowed).toContain('/og/books/');

    expect(disallowed).toContain('/*?*search=*');
    expect(disallowed).toContain('/*?*topic=*');
    expect(disallowed).toContain('/*?*bookshelf=*');
    expect(disallowed).toContain('/*?*languages=*');
    expect(disallowed).toContain('/*?*sort=*');
    expect(disallowed).toContain('/*?*era=*');
    expect(disallowed).toContain('/*?*format=*');
    expect(disallowed).toContain('/*?*mime_type=*');
    expect(disallowed).toContain('/*?*page=*');
    expect(disallowed).toContain('/*?*size=*');
    expect(disallowed).toContain('/*?*view=*');
    expect(disallowed).toContain('/*?*ids=*');
    expect(disallowed).toContain('/*?*has_quotes=*');
    expect(disallowed).toContain('/*?*pool=*');
    expect(disallowed).toContain('/*?*author_year_start=*');
    expect(disallowed).toContain('/*?*author_year_end=*');
    expect(disallowed).toContain('/*?*author=*');
    expect(disallowed).toContain('/*?*tab=*');
    expect(disallowed).toContain('/*?*book=*');
    expect(disallowed).toContain('/*?*country=*');
    expect(disallowed).toContain('/*?*s=*');
    expect(disallowed).toContain('/bookshelf');
    expect(disallowed).toContain('/favorites');
    expect(disallowed).toContain('/notebook');
    expect(disallowed).toContain('/bookmarks');
    expect(disallowed).toContain('/api/*');
    expect(disallowed).toContain('/auth/*');
    expect(disallowed).toContain('/account');
  });

  it('allows social preview unfurlers on /og/books/ while disallowing bulk AI training and SEO bots', () => {
    const config = robots();
    const rulesList = Array.isArray(config.rules) ? config.rules : [config.rules];
    expect(rulesList.length).toBeGreaterThanOrEqual(3);

    const socialUnfurlRule = rulesList[1];
    const socialAgents = Array.isArray(socialUnfurlRule.userAgent)
      ? socialUnfurlRule.userAgent
      : [socialUnfurlRule.userAgent];
    expect(socialAgents).toContain('Twitterbot');
    expect(socialAgents).toContain('facebookexternalhit');
    expect(socialAgents).toContain('LinkedInBot');
    expect(socialAgents).toContain('Applebot');
    expect(socialUnfurlRule.allow).toContain('/og/books/');

    const crawlerBanRule = rulesList[2];
    const blockedAgents = Array.isArray(crawlerBanRule.userAgent)
      ? crawlerBanRule.userAgent
      : [crawlerBanRule.userAgent];

    expect(crawlerBanRule.disallow).toBe('/');
    expect(blockedAgents).toContain('GPTBot');
    expect(blockedAgents).toContain('CCBot');
    expect(blockedAgents).toContain('ClaudeBot');
    expect(blockedAgents).toContain('Bytespider');
    expect(blockedAgents).toContain('AhrefsBot');
    expect(blockedAgents).toContain('SemrushBot');
    expect(blockedAgents).toContain('Amazonbot');
    expect(blockedAgents).toContain('PetalBot');
    expect(blockedAgents).toContain('YandexBot');
    expect(blockedAgents).toContain('Baiduspider');
    expect(blockedAgents).toContain('Google-Extended');

    // Real-time AI search / user-citation bots & Search Engines remain governed by rules[0] allowlist
    expect(blockedAgents).not.toContain('OAI-SearchBot');
    expect(blockedAgents).not.toContain('ChatGPT-User');
    expect(blockedAgents).not.toContain('PerplexityBot');
    expect(blockedAgents).not.toContain('Claude-SearchBot');
    expect(blockedAgents).not.toContain('Googlebot');
    expect(blockedAgents).not.toContain('Bingbot');
  });
});

