import { describe, it, expect } from 'vitest';
import { ACCOLADES_CATALOG } from '@/config/accolades-config';
import { ACCOLADE_ICON_MAP } from './accolade-icons';

describe('accolade-icons', () => {
  it('maps every icon referenced in ACCOLADES_CATALOG to a valid icon component', () => {
    expect(Object.keys(ACCOLADE_ICON_MAP)).toHaveLength(12);
    for (const accolade of ACCOLADES_CATALOG) {
      expect(ACCOLADE_ICON_MAP[accolade.iconName]).toBeDefined();
    }
  });
});
