import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * PrimeNG Aura preset aligned to the approved NUST HMS light palette
 * (Header Blue #075580, Navy #142F50, Secondary Blue #1F497D, Teal Focus #079B8B).
 */
export const NustHmsPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#eaf2f8',
      100: '#d5e5f1',
      200: '#abcbe3',
      300: '#7aaed2',
      400: '#3f87b8',
      500: '#075580',
      600: '#064a70',
      700: '#053d5c',
      800: '#1f497d',
      900: '#142f50',
      950: '#0e223b',
    },
    focusRing: {
      width: '2px',
      style: 'solid',
      color: '#079b8b',
      offset: '2px',
    },
    colorScheme: {
      light: {
        primary: {
          color: '#075580',
          contrastColor: '#ffffff',
          hoverColor: '#064a70',
          activeColor: '#053d5c',
        },
        surface: {
          0: '#ffffff',
          50: '#f8fafb',
          100: '#f4f6f8',
          200: '#eef1f4',
          300: '#dde3ea',
          400: '#c4cdd6',
          500: '#98a2b3',
          600: '#667085',
          700: '#5b6675',
          800: '#344054',
          900: '#142f50',
          950: '#0e223b',
        },
      },
    },
  },
});
