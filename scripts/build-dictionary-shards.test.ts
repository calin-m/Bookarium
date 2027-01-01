// @vitest-environment node
import zlib from 'zlib';
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const builder = require('./build-dictionary-shards.js');

describe('scripts/build-dictionary-shards', () => {
  it('parses Webster 1913 text extracts and truncates defs cleanly to 3 entries and 240 chars', () => {
    const longDef = 'A'.repeat(300);
    const sample = [
      'ALACK',
      'interj. Defn: An exclamation of sorrow.',
      'Defn: Alas.',
      `Defn: ${longDef}`,
      'Defn: Ignored fourth definition.',
      '',
      'BLITHE',
      'adj. Defn: Joyous and glad.',
    ].join('\n');

    const parsed = builder.parseWebsters1913Text(sample);
    expect(parsed.alack.pos).toBe('interj.');
    expect(parsed.alack.defs).toHaveLength(3);
    expect(parsed.alack.defs[2].length).toBe(builder.MAX_DEF_LENGTH);
    expect(parsed.blithe).toEqual({
      pos: 'adj.',
      defs: ['Joyous and glad.'],
    });
  });

  it('buckets headwords into 2-letter gzipped shards and enforces the 512 KiB uncompressed ceiling', () => {
    const shards = builder.buildDictionaryShardsMap({
      alack: { pos: 'interj.', defs: ['Alas.'] },
      anon: { pos: 'adv.', defs: ['Soon.'] },
      blithe: { pos: 'adj.', defs: ['Joyous.'] },
    });
    const artifacts = builder.serializeDictionaryShards(shards);

    expect(artifacts.map((a: { prefix: string }) => a.prefix)).toEqual(['al', 'an', 'bl']);
    const al = artifacts[0];
    expect(al.key).toBe('dict/en/al.json.gz');
    const decoded = JSON.parse(zlib.gunzipSync(al.gzipped).toString('utf-8'));
    expect(decoded.alack).toEqual({ pos: 'interj.', defs: ['Alas.'] });

    const oversized = new Map([
      ['aa', { giant: { defs: ['X'.repeat(builder.MAX_SHARD_UNCOMPRESSED_BYTES + 10)] } }],
    ]);
    expect(() => builder.serializeDictionaryShards(oversized)).toThrow(/exceeds/);
  });
});
