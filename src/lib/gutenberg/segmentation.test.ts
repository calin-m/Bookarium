// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  parseGutenbergChapters,
  stripDuplicateLeadingChapterHeading,
  formatReaderDisplayContent,
} from './segmentation';

describe('segmentation subsystem', () => {
  it('returns empty array on null or undefined input', () => {
    expect(parseGutenbergChapters(null)).toEqual([]);
    expect(parseGutenbergChapters(undefined)).toEqual([]);
    expect(parseGutenbergChapters('')).toEqual([]);
  });

  it('falls back cleanly to Complete Volume for unformatted single-block text', () => {
    const unformatted = 'Short standalone essay with no chapters.';
    const chapters = parseGutenbergChapters(unformatted);
    expect(chapters.length).toBe(1);
    expect(chapters[0].title).toBe('Complete Volume');
    expect(chapters[0].content).toBe(unformatted);
  });

  it('prepends verbatim 1.E.1 preamble to Complete Volume (index 0) and appends verbatim Colophon & License at index 1 on single-section books without shifting Complete Volume index', () => {
    const singleSectionWithLicense = `The Project Gutenberg eBook of Short Treatise
This eBook is for the use of anyone anywhere in the United States and most other parts of the world at no cost -- see _license_ terms.

*** START OF THE PROJECT GUTENBERG EBOOK SHORT TREATISE ***

Short standalone treatise -- with _emphatic_ prose and no chapter markers.

*** END OF THE PROJECT GUTENBERG EBOOK SHORT TREATISE ***

Full Project Gutenberg License terms -- keep _verbatim_ legal text.
`;
    const chapters = parseGutenbergChapters(singleSectionWithLicense);
    expect(chapters.length).toBe(2);
    expect(chapters[0].title).toBe('Complete Volume');
    expect(chapters[0].content).toContain('This eBook is for the use of anyone anywhere');
    expect(chapters[0].content).toContain('-- see _license_ terms.');
    expect(chapters[0].content).toContain('Short standalone treatise — with emphatic prose and no chapter markers.');
    expect(chapters[0].content.indexOf('This eBook is for the use')).toBeLessThan(
      chapters[0].content.indexOf('Short standalone treatise')
    );
    expect(chapters[1].displayTitle).toBe('Colophon & License');
    expect(chapters[1].content).toContain('Full Project Gutenberg License terms -- keep _verbatim_ legal text.');
    expect(chapters[1].content).not.toContain('—');
  });

  it('parses structured Project Gutenberg eBook into preamble, chapters, and license colophon', () => {
    const sampleBook = `
*** START OF THE PROJECT GUTENBERG EBOOK PRIDE AND PREJUDICE ***

PRIDE AND PREJUDICE
By Jane Austen

CHAPTER 1

It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.

CHAPTER 2

Mr. Bennet was among the earliest of those who waited on Mr. Bingley.

*** END OF THE PROJECT GUTENBERG EBOOK PRIDE AND PREJUDICE ***

End of Gutenberg License terms.
`;

    const chapters = parseGutenbergChapters(sampleBook);
    expect(chapters.length).toBeGreaterThanOrEqual(3);

    expect(chapters[0].title).toBe('Title & Preamble');
    expect(chapters[0].content).toContain('PRIDE AND PREJUDICE');

    const ch1 = chapters.find((c) => c.title.includes('CHAPTER 1'));
    expect(ch1).toBeDefined();
    expect(ch1?.content).toContain('It is a truth universally acknowledged');

    const ch2 = chapters.find((c) => c.title.includes('CHAPTER 2'));
    expect(ch2).toBeDefined();
    expect(ch2?.content).toContain('Mr. Bennet was among the earliest');

    const colophon = chapters[chapters.length - 1];
    expect(colophon.title).toContain('Colophon');
    expect(colophon.content).toContain('End of Gutenberg License');
  });

  it('suppresses front-matter Table of Contents cluster lines from becoming empty duplicate chapters', () => {
    const textWithToc = `
*** START OF THIS PROJECT GUTENBERG EBOOK MOBY DICK ***

MOBY DICK; OR, THE WHALE
By Herman Melville

TABLE OF CONTENTS

CHAPTER 1 Loomings
CHAPTER 2 The Carpet-Bag
CHAPTER 3 The Spouter-Inn

CHAPTER 1 Loomings
Call me Ishmael. Some years ago... ${'content '.repeat(100)}

CHAPTER 2 The Carpet-Bag
I stuffed a shirt or two into my old bag... ${'content '.repeat(100)}

*** END OF THIS PROJECT GUTENBERG EBOOK MOBY DICK ***
`;

    const chapters = parseGutenbergChapters(textWithToc);
    const ch1Instances = chapters.filter((c) => c.title.includes('CHAPTER 1'));
    // The TOC item is suppressed; only the actual full chapter is retained
    expect(ch1Instances.length).toBe(1);
    expect(ch1Instances[0].content).toContain('Call me Ishmael');
  });

  it('parses short story anthologies with front-matter CONTENTS lists into individual story sections', () => {
    const anthologyText = `
*** START OF THE PROJECT GUTENBERG EBOOK GHOST STORIES ***

Twenty-Five Ghost Stories

CONTENTS.

                                                                    PAGE
Preface                                                                5
The Black Cat                                                          7
The Flayed Hand                                                       28
The Vengeance of a Tree                                               37

PREFACE

This collection of ghost stories owes its publication to an interest...

THE BLACK CAT.
BY EDGAR ALLAN POE.

For the most wild, yet most homely narrative which I am about to pen...

THE FLAYED HAND.
BY GUY DE MAUPASSANT.

One evening about eight months ago I met with some college comrades...

THE VENGEANCE OF A TREE.
BY ELEANOR F. LEWIS.

All draped with blue denim was the room...

*** END OF THE PROJECT GUTENBERG EBOOK GHOST STORIES ***
`;

    const sections = parseGutenbergChapters(anthologyText);
    expect(sections.length).toBeGreaterThanOrEqual(4);

    const blackCat = sections.find((s) => s.title.includes('The Black Cat'));
    expect(blackCat).toBeDefined();
    expect(blackCat?.content).toContain('For the most wild, yet most homely narrative');

    const flayedHand = sections.find((s) => s.title.includes('The Flayed Hand'));
    expect(flayedHand).toBeDefined();
    expect(flayedHand?.content).toContain('One evening about eight months ago');

    const tree = sections.find((s) => s.title.includes('The Vengeance of a Tree'));
    expect(tree).toBeDefined();
    expect(tree?.content).toContain('All draped with blue denim');
  });

  it('parses books formatted with standalone Roman numerals (such as The Great Gatsby)', () => {
    const romanNumeralBook = `
*** START OF THE PROJECT GUTENBERG EBOOK THE GREAT GATSBY ***

Table of Contents
I
II
III

I

In my younger and more vulnerable years my father gave me some advice that I have been turning over in my mind ever since.

II

About half way between West Egg and New York the motorroad hastily joins the railroad.

III

There was music from my neighbor's house through the summer nights.

*** END OF THE PROJECT GUTENBERG EBOOK THE GREAT GATSBY ***
`;
    const chapters = parseGutenbergChapters(romanNumeralBook);
    expect(chapters.length).toBeGreaterThanOrEqual(4); // Preamble + I, II, III

    const ch1 = chapters.find((c) => c.displayTitle === 'Chapter I' || c.title === 'I');
    expect(ch1).toBeDefined();
    expect(ch1?.displayTitle).toBe('Chapter I');
    expect(ch1?.content).toContain('In my younger and more vulnerable years');

    const ch2 = chapters.find((c) => c.displayTitle === 'Chapter II' || c.title === 'II');
    expect(ch2).toBeDefined();
    expect(ch2?.displayTitle).toBe('Chapter II');
    expect(ch2?.content).toContain('West Egg');
  });

  it('parses multi-work anthologies with standalone titles and footnote brackets (e.g. Book 831 Four Arthurian Romances)', () => {
    const anthologyText = `
*** START OF THE PROJECT GUTENBERG EBOOK FOUR ARTHURIAN ROMANCES ***

FOUR ARTHURIAN ROMANCES:
"EREC ET ENIDE", "CLIGÉS", "YVAIN", AND "LANCELOT"

by Chrétien de Troyes

SELECTED BIBLIOGRAPHY:
ORIGINAL TEXT--
Carroll, Carleton W. (Ed.): "Chrétien DeTroyes"

INTRODUCTION

Chrétien de Troyes has had the peculiar fortune of remaining practically unknown to any one else.

${'A'.repeat(1200)}

EREC ET ENIDE [11]

The rustic's proverb says that many a thing is despised that is worth much more than is supposed.

${'B'.repeat(1200)}

CLIGÉS [21]

He who wrote of Erec and Enide, and translated into French the commands of Ovid.

${'C'.repeat(1200)}

YVAIN

Arthur, the good King of Britain, whose prowess teaches us to be hardy and courteous.

${'D'.repeat(1200)}

LANCELOT

Since my lady of Champagne wishes me to undertake the writing of a romance.

${'E'.repeat(1200)}

*** END OF THE PROJECT GUTENBERG EBOOK FOUR ARTHURIAN ROMANCES ***
`;

    const chapters = parseGutenbergChapters(anthologyText);
    expect(chapters.length).toBeGreaterThanOrEqual(5);

    const intro = chapters.find((c) => c.displayTitle.includes('Introduction'));
    expect(intro).toBeDefined();

    const erec = chapters.find((c) => c.displayTitle.includes('Erec et Enide'));
    expect(erec).toBeDefined();
    expect(erec?.title).toBe('EREC ET ENIDE');
    expect(erec?.displayTitle).toBe('Erec et Enide');
    expect(erec?.content).toContain("The rustic's proverb");

    const cliges = chapters.find((c) => c.displayTitle.includes('Cligés'));
    expect(cliges).toBeDefined();

    const yvain = chapters.find((c) => c.displayTitle.includes('Yvain'));
    expect(yvain).toBeDefined();

    const lancelot = chapters.find((c) => c.displayTitle.includes('Lancelot'));
    expect(lancelot).toBeDefined();
  });

  it('parses complex TOC without catastrophic backtracking or thread lock', () => {
    const complexText = `
TABLE OF CONTENTS
Chapter I. The Beginning ................. 1
Chapter II. The Middle ................... 25
Chapter III. The Resolution .............. 50

${'A'.repeat(50000)}
`;
    const start = Date.now();
    const chapters = parseGutenbergChapters(complexText);
    const elapsed = Date.now() - start;

    expect(chapters).toBeDefined();
    expect(elapsed).toBeLessThan(100); // Must parse in < 100ms
  });

  it('parses books formatted with dotted Roman numerals and subtitle lines (such as The Time Machine)', () => {
    const timeMachineText = `
*** START OF THE PROJECT GUTENBERG EBOOK THE TIME MACHINE ***

THE TIME MACHINE
By H. G. Wells

 I.
 Introduction

The Time Traveller (for so it will be convenient to speak of him) was expounding a recondite matter to us.

 II.
 The Machine

It is simply this. That Space, as our mathematicians have it, is spoken of as having three dimensions.

 III.
 The Time Traveller Returns

I think that at that time none of us quite believed in the Time Machine.

*** END OF THE PROJECT GUTENBERG EBOOK THE TIME MACHINE ***
`;
    const chapters = parseGutenbergChapters(timeMachineText);
    expect(chapters.length).toBeGreaterThanOrEqual(4); // Preamble + 3 Chapters + Colophon

    const ch1 = chapters.find((c) => c.displayTitle.includes('Chapter I: Introduction'));
    expect(ch1).toBeDefined();
    expect(ch1?.content).toContain('The Time Traveller');

    const ch2 = chapters.find((c) => c.displayTitle.includes('Chapter II: The Machine'));
    expect(ch2).toBeDefined();
    expect(ch2?.content).toContain('our mathematicians have it');

    const ch3 = chapters.find((c) => c.displayTitle.includes('Chapter III: The Time Traveller Returns'));
    expect(ch3).toBeDefined();
    expect(ch3?.content).toContain('none of us quite believed');
  });

  it('suppresses single-digit front-matter TOC items with subtitles and enriches body chapter titles (such as Jules Verne)', () => {
    const verneStyleText = `
*** START OF THE PROJECT GUTENBERG EBOOK A JOURNEY TO THE CENTRE OF THE EARTH ***

A JOURNEY TO THE CENTRE OF THE EARTH
By Jules Verne

TABLE OF CONTENTS

CHAPTER 1 MY UNCLE MAKES A GREAT DISCOVERY
CHAPTER 2 THE MYSTERIOUS PARCHMENT
CHAPTER 10 THE SPECULATION

CHAPTER 1

Looking back to all that has occurred to me since that eventful day... ${'content '.repeat(100)}

CHAPTER 2

This momentous book was in my hands... ${'content '.repeat(100)}

CHAPTER 10

It ought, one would have thought, to have been night... ${'content '.repeat(100)}

*** END OF THE PROJECT GUTENBERG EBOOK A JOURNEY TO THE CENTRE OF THE EARTH ***
`;

    const chapters = parseGutenbergChapters(verneStyleText);

    // Should only have Title & Preamble + 3 authentic Chapters + Colophon = 5 sections (ZERO ghost TOC chapters)
    expect(chapters.length).toBe(5);

    const ch1 = chapters.find((c) => c.title === 'CHAPTER 1');
    expect(ch1).toBeDefined();
    expect(ch1?.content).toContain('Looking back to all that has occurred');
    // Subtitle harvested from TOC line should be transferred and formatted
    expect(ch1?.displayTitle).toBe('Chapter 1: My Uncle Makes a Great Discovery');

    const ch2 = chapters.find((c) => c.title === 'CHAPTER 2');
    expect(ch2).toBeDefined();
    expect(ch2?.displayTitle).toBe('Chapter 2: The Mysterious Parchment');

    const ch10 = chapters.find((c) => c.title === 'CHAPTER 10');
    expect(ch10).toBeDefined();
    expect(ch10?.displayTitle).toBe('Chapter 10: The Speculation');
  });

  it('preserves repeated chapter numbers across multi-part books', () => {
    const multiPartBook = `
*** START OF THE PROJECT GUTENBERG EBOOK WAR AND PEACE ***

PART 1

CHAPTER 1

First part, first chapter content... ${'content '.repeat(100)}

CHAPTER 2

First part, second chapter content... ${'content '.repeat(100)}

PART 2

CHAPTER 1

Second part, first chapter content... ${'content '.repeat(100)}

*** END OF THE PROJECT GUTENBERG EBOOK WAR AND PEACE ***
`;

    const chapters = parseGutenbergChapters(multiPartBook);
    const ch1List = chapters.filter((c) => c.title === 'CHAPTER 1');
    expect(ch1List.length).toBe(2);
    expect(ch1List[0].content).toContain('First part, first chapter');
    expect(ch1List[1].content).toContain('Second part, first chapter');
  });

  it('harvests subtitles from Roman and Arabic numeral front-matter TOC lists and attaches them to chapters', () => {
    const text = `
*** START OF THE PROJECT GUTENBERG EBOOK CYNTHIA ***

CONTENTS

CHAPTER                                          PAGE

   I. THE HIRED CAR                                1
  II. THE FIRST DAY'S RUN                         23
 III. SOME EMOTIONS--WITHOUT A MORAL              47

CHAPTER I

THE HIRED CAR

Derby Day fell that year on the first Wednesday in June... ${'content '.repeat(100)}

CHAPTER II

THE FIRST DAY'S RUN

Next morning the sun shone bright... ${'content '.repeat(100)}

CHAPTER III

SOME EMOTIONS--WITHOUT A MORAL

It was a strange feeling... ${'content '.repeat(100)}

*** END OF THE PROJECT GUTENBERG EBOOK CYNTHIA ***
`;

    const chapters = parseGutenbergChapters(text);
    const ch1 = chapters.find((c) => c.title === 'CHAPTER I');
    expect(ch1).toBeDefined();
    expect(ch1?.displayTitle).toBe('Chapter I: The Hired Car');

    const ch2 = chapters.find((c) => c.title === 'CHAPTER II');
    expect(ch2).toBeDefined();
    expect(ch2?.displayTitle).toBe("Chapter II: The First Day's Run");

    const ch3 = chapters.find((c) => c.title === 'CHAPTER III');
    expect(ch3).toBeDefined();
    expect(ch3?.displayTitle).toBe('Chapter III: Some Emotions--without a Moral');
  });

  it('harvests body subtitles when chapter headings have standalone subtitle lines without a TOC', () => {
    const textWithoutToc = `
*** START OF THE PROJECT GUTENBERG EBOOK NOVEL ***

CHAPTER 1

A Sudden Discovery

The morning opened with mist and rain... ${'content '.repeat(100)}

CHAPTER 2

Across the Wilderness

Two weeks had elapsed since our departure... ${'content '.repeat(100)}

*** END OF THE PROJECT GUTENBERG EBOOK NOVEL ***
`;

    const chapters = parseGutenbergChapters(textWithoutToc);
    const ch1 = chapters.find((c) => c.title === 'CHAPTER 1');
    expect(ch1).toBeDefined();
    expect(ch1?.displayTitle).toBe('Chapter 1: A Sudden Discovery');

    const ch2 = chapters.find((c) => c.title === 'CHAPTER 2');
    expect(ch2).toBeDefined();
    expect(ch2?.displayTitle).toBe('Chapter 2: Across the Wilderness');
  });

  it('deduplicates analytical/descriptive front-matter TOC entries with multi-line synopses', () => {
    const analyticalTocText = `
*** START OF THE PROJECT GUTENBERG EBOOK BIDWELL'S TRAVELS ***

BIDWELL'S TRAVELS, FROM WALL STREET TO LONDON PRISON
By Austin Bidwell

CONTENTS.

CHAPTER I.
Early Life--I Arrive in London--West End Financiers--A Strange Character--I
Depart for South America--A Fortune Made--An Innocent Leaves Home. 19

CHAPTER II.
My Early Adventures--Meeting with Friends--Crossing the Atlantic Ocean--A
Remarkable Journey Across Continents. 42

CHAPTER I.

HAD THERE BEEN WISDOM THERE?

It was in the early spring of eighteen hundred and seventy-two that I first
set foot in the great metropolis of London... ${'narrative prose '.repeat(200)}

CHAPTER II.

THE VOYAGE CONTINUES

The morning after our departure from Liverpool broke bright and fair over the
rolling swells of the North Atlantic... ${'voyage prose '.repeat(200)}

*** END OF THE PROJECT GUTENBERG EBOOK BIDWELL'S TRAVELS ***
`;

    const chapters = parseGutenbergChapters(analyticalTocText);
    const ch1Instances = chapters.filter((c) => /\bCHAPTER I\b/i.test(c.title));
    expect(ch1Instances.length).toBe(1);
    expect(ch1Instances[0].content).toContain('HAD THERE BEEN WISDOM THERE?');

    const ch2Instances = chapters.filter((c) => /\bCHAPTER II\b/i.test(c.title));
    expect(ch2Instances.length).toBe(1);
    expect(ch2Instances[0].content).toContain('THE VOYAGE CONTINUES');
  });

  it('protects real chapters from suppression when referenced elsewhere in body narrative or footnotes', () => {
    const narrativeWithCrossReference = `
*** START OF THE PROJECT GUTENBERG EBOOK THE HISTORY ***

A HISTORICAL COMPENDIUM

CHAPTER 1. THE FOUNDING ERA

The earliest settlers arrived on the coast in the autumn of sixteen hundred and twenty.
${'They built sturdy dwellings and established lasting institutions. '.repeat(150)}

CHAPTER 2. THE EXPANSION

As we observed earlier in Chapter 1, the settlers faced insurmountable odds during
their initial winter season. Yet they persevered.
${'New settlements flourished across the inland valleys. '.repeat(150)}

*** END OF THE PROJECT GUTENBERG EBOOK THE HISTORY ***
`;

    const chapters = parseGutenbergChapters(narrativeWithCrossReference);
    const ch1 = chapters.find((c) => c.title.includes('CHAPTER 1'));
    const ch2 = chapters.find((c) => c.title.includes('CHAPTER 2'));

    expect(ch1).toBeDefined();
    expect(ch2).toBeDefined();
    expect(ch1?.content).toContain('The earliest settlers arrived');
    expect(ch2?.content).toContain('As we observed earlier in Chapter 1');
  });

  it('segments books with spelled-out chapter numbers or Stave/Letter divisions via Strategy 1B while ignoring isolated mid-book letters', () => {
    const christmasCarol = `
*** START OF THE PROJECT GUTENBERG EBOOK A CHRISTMAS CAROL ***

A CHRISTMAS CAROL
By Charles Dickens

STAVE I
MARLEY'S GHOST

Marley was dead: to begin with. There is no doubt whatever about that. ${'Narrative prose. '.repeat(25)}

STAVE II
THE FIRST OF THE THREE SPIRITS

When Scrooge awoke, it was so dark, that looking out of bed, he could scarcely distinguish the transparent window. ${'Spirit prose. '.repeat(25)}

STAVE III
THE SECOND OF THE THREE SPIRITS

Awaking in the middle of a prodigiously tough snore, Scrooge sat up in bed. ${'Second spirit prose. '.repeat(25)}

*** END OF THE PROJECT GUTENBERG EBOOK A CHRISTMAS CAROL ***
`;
    const carolChapters = parseGutenbergChapters(christmasCarol);
    const stave1 = carolChapters.find((c) => c.title === 'STAVE I');
    const stave2 = carolChapters.find((c) => c.title === 'STAVE II');
    expect(stave1).toBeDefined();
    expect(stave1?.displayTitle).toBe("Stave I: Marley's Ghost");
    expect(stave2?.displayTitle).toBe('Stave II: The First of the Three Spirits');

    const spelledOutBook = `
*** START OF THE PROJECT GUTENBERG EBOOK SPELLED ***

CHAPTER ONE
The Opening Morning

The sun rose over the quiet harbor as the ship prepared to sail. ${'Harbor prose. '.repeat(25)}

CHAPTER TWO
Into the Storm

Clouds gathered along the western horizon before noon. ${'Storm prose. '.repeat(25)}
`;
    const spelledChapters = parseGutenbergChapters(spelledOutBook);
    expect(spelledChapters.some((c) => c.displayTitle === 'Chapter One: The Opening Morning')).toBe(
      true
    );
    expect(spelledChapters.some((c) => c.displayTitle === 'Chapter Two: Into the Storm')).toBe(
      true
    );

    // Mid-book embedded two letters inside an unsegmented novella must not hijack segmentation
    const novellaWithTwoLetters = `
${'Long continuous novella narrative without chapter divisions. '.repeat(60)}

LETTER I

My dear friend, I write this short note from the inn. ${'Short letter text. '.repeat(12)}

LETTER II

Thank you for your brief reply. ${'Short reply text. '.repeat(12)}

${'The novella continues for many pages after the two short letters. '.repeat(60)}
`;
    const novellaChapters = parseGutenbergChapters(novellaWithTwoLetters);
    expect(novellaChapters).toHaveLength(1);
    expect(novellaChapters[0].title).toBe('Complete Volume');
  });

  it('strips duplicate leading chapter headings and absorbed subtitles for display while preserving non-duplicate opening lines', () => {
    expect(
      stripDuplicateLeadingChapterHeading(
        'CHAPTER I\n\nTHE HIRED CAR\n\nDerby Day fell that year on the first Wednesday in June.',
        { title: 'CHAPTER I', displayTitle: 'Chapter I: The Hired Car' }
      )
    ).toBe('Derby Day fell that year on the first Wednesday in June.');

    // Preserves unabsorbed opening lines such as epigraphs or questions
    expect(
      stripDuplicateLeadingChapterHeading(
        'CHAPTER I.\n\nHAD THERE BEEN WISDOM THERE?\n\nIt was in the early spring.',
        { title: 'CHAPTER I.', displayTitle: 'CHAPTER I.' }
      )
    ).toBe('HAD THERE BEEN WISDOM THERE?\n\nIt was in the early spring.');

    // Never strips synthetic Preamble, Complete Volume, or Colophon sections
    expect(
      stripDuplicateLeadingChapterHeading('Complete Volume\n\nBody text.', {
        title: 'Complete Volume',
        displayTitle: 'Complete Volume',
      })
    ).toBe('Complete Volume\n\nBody text.');
  });

  it('strips underscore italic markers by default while preserving them when preserveItalicMarkers is enabled', () => {
    const sample = [
      'CHAPTER I.',
      '',
      'This is an _italicized_ phrase for reader and export parity. '.repeat(12),
    ].join('\n');

    const defaultChapters = parseGutenbergChapters(sample);
    const preservedChapters = parseGutenbergChapters(sample, { preserveItalicMarkers: true });

    expect(defaultChapters[0].content).toContain('italicized');
    expect(defaultChapters[0].content).not.toContain('_italicized_');
    expect(preservedChapters[0].content).toContain('_italicized_');
  });

  it('completes segmentation in linear time on adversarial blank-line sequences (ReDoS guard)', () => {
    const adversarial = `${'\n \t \n'.repeat(3000)}CHAPTER I\n\nSafe body text for linear time verification.\n`;
    const startedAt = Date.now();
    const chapters = parseGutenbergChapters(adversarial);
    const elapsedMs = Date.now() - startedAt;
    expect(chapters.length).toBeGreaterThanOrEqual(1);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('formats display slices by stripping leading chapter headings only when a banner is active', () => {
    const ch1 = { title: 'CHAPTER I', displayTitle: 'Chapter I: Loomings' };

    // Section 0 with frontispiece banner preserves raw body text untouched
    expect(
      formatReaderDisplayContent('CHAPTER I\n\nOpening line.', ch1, 0, 1, 'paginated', true)
    ).toBe('CHAPTER I\n\nOpening line.');

    // Section > 0 page 1 strips duplicate chapter heading when banner renders
    expect(
      formatReaderDisplayContent('CHAPTER I\n\nOpening line.', ch1, 1, 1, 'paginated', true)
    ).toBe('Opening line.');

    // Paginated page >= 2 keeps text verbatim, while scroll mode strips heading when banner renders
    expect(
      formatReaderDisplayContent('CHAPTER I\n\nSecond slice.', ch1, 1, 2, 'paginated', true)
    ).toBe('CHAPTER I\n\nSecond slice.');
    expect(
      formatReaderDisplayContent('CHAPTER I\n\nScroll body.', ch1, 1, 2, 'scroll', false)
    ).toBe('Scroll body.');
  });

  it('prunes front-matter TOC entries matching multiple later body headings linearly without losing body sections', () => {
    const repeatingSubHeadingVolume = [
      '*** START OF THE PROJECT GUTENBERG EBOOK REPEATING CHAPTERS ***',
      '',
      'CONTENTS',
      '',
      'CHAPTER 1. The Departure',
      'CHAPTER 2. The Return',
      '',
      'PART 1',
      '',
      'CHAPTER 1',
      '',
      `${'Paragraph opening for chapter one across the first volume. '.repeat(25)}`,
      '',
      'CHAPTER 2',
      '',
      `${'Paragraph opening for chapter two in part one of the volume. '.repeat(25)}`,
      '',
      'PART 2',
      '',
      'CHAPTER 1',
      '',
      `${'Revisited parallel opening chapter in the second book section. '.repeat(25)}`,
      '',
      'CHAPTER 2',
      '',
      `${'Concluding return chapter prose in the second book section. '.repeat(25)}`,
      '',
      '*** END OF THE PROJECT GUTENBERG EBOOK REPEATING CHAPTERS ***',
    ].join('\n');

    const chapters = parseGutenbergChapters(repeatingSubHeadingVolume);
    const ch1List = chapters.filter((c) => /CHAPTER 1\b/i.test(c.title));
    const ch2List = chapters.filter((c) => /CHAPTER 2\b/i.test(c.title));
    expect(ch1List).toHaveLength(2);
    expect(ch2List).toHaveLength(2);
    expect(ch1List[0].content).toContain('first volume');
    expect(ch1List[1].content).toContain('second book section');
  });

  it('completes adversarial 25,000-char blank/newline payloads in linear time without backtracking', () => {
    const padding = `${' \t\n'.repeat(8000)}`;
    const startedAt = performance.now();
    const chapters = parseGutenbergChapters(`${padding}\n\nCHAPTER I\n\nBody sentence.`);
    const elapsedMs = performance.now() - startedAt;
    expect(chapters.length).toBeGreaterThanOrEqual(1);
    expect(elapsedMs).toBeLessThan(200);
  });
});



