import { languageTag } from '../epistola/catalog.ts';

/** Languages that write a comma between a date and a time. Browsers differ here from the locale data of Java. */
const COMMA = /^(en|de|es|it|pt_PT|pl|nb|no|ro|bg|el|ru|uk|sl|is|ms|he|hi)/;

/**
 * The short notation of a language as a pattern, such as dd-MM-yyyy. Mendix takes it from the locale data of Java. The
 * browser and Node have nearly the same data, but give no pattern, so it follows from an example. Mendix writes four
 * digits for the year.
 */
export function shortPattern(language: string, show: 'date' | 'time' | 'dateTime'): string {
  if (show === 'dateTime') return shortPattern(language, 'date') + (COMMA.test(language) ? ', ' : ' ') + shortPattern(language, 'time');
  const example = new Intl.DateTimeFormat(`${languageTag(language)}-u-ca-gregory-nu-latn`, {
    [show === 'date' ? 'dateStyle' : 'timeStyle']: 'short',
    timeZone: 'UTC',
  }).formatToParts(new Date(Date.UTC(2027, 0, 5, 9, 5)));
  const twelveHours = example.some((part) => part.type === 'dayPeriod');
  const letters: Record<string, string> = { day: 'd', month: 'M', hour: twelveHours ? 'h' : 'H', minute: 'm' };
  return example
    .map(({ type, value }) => {
      if (type === 'year') return 'yyyy';
      if (type === 'dayPeriod') return 'a';
      // In a pattern, letters that stand for themselves need quotes.
      return letters[type]?.repeat(value.length) ?? value.replaceAll(/\s/g, ' ').replaceAll(/\p{L}+/gu, "'$&'");
    })
    .join('');
}
