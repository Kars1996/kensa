import { useMemo } from 'react';

import { EXTENSION_TO_FILE_FORMAT, type SupportedLanguages } from '@pierre/diffs';
import { File } from '@pierre/diffs/react';

import { fenceLanguage } from '@/lib/fence-language';

import { useCodeTheme } from './use-code-theme';

/** The well behind the block shows through, and the text is a touch smaller than in a diff. */
const BLOCK_CSS = `
* { --diffs-font-size: 12px !important; --diffs-line-height: 20px !important; }
`;
const CLEAR_BACKGROUND = `
* { --diffs-bg: transparent !important; --diffs-bg-context: transparent !important; }
`;

/** A few lines of code, coloured with the user's diff theme. */
export function CodeBlock({ code, language }: { code: string; language: string }) {
  const { light, theme, appColours, css } = useCodeTheme();
  const file = useMemo(
    () => ({
      name: 'snippet',
      contents: code,
      lang: fenceLanguage(language, EXTENSION_TO_FILE_FORMAT) as SupportedLanguages
    }),
    [code, language]
  );
  const options = useMemo(
    () => ({
      theme,
      themeType: light ? ('light' as const) : ('dark' as const),
      disableFileHeader: true,
      disableLineNumbers: true,
      overflow: 'wrap' as const,
      preferredHighlighter: 'highlights' as const,
      unsafeCSS: css + BLOCK_CSS + (appColours ? CLEAR_BACKGROUND : '')
    }),
    [theme, light, css, appColours]
  );
  return (
    <div className='overflow-hidden rounded-lg surface-well py-1.5'>
      <File file={file} options={options} />
    </div>
  );
}
