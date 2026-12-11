import type { AccentColor } from '../types/study';

export const ACCENT_KEYS: AccentColor[] = [
  'cobalt',
  'coral',
  'pink',
  'violet',
  'lime',
  'navy',
];

export const ACCENT_THEMES: Record<
  AccentColor,
  {
    label: string;
    hex: string;
    bgSolid: string;
    bgSoft: string;
    textAccent: string;
    borderSubtle: string;
    ringFocus: string;
    barColor: string;
  }
> = {
  navy: {
    label: 'Beringela',
    hex: '#1B1136',
    bgSolid: 'bg-[#1B1136] text-[#F5F4EC] hover:bg-[#2C1C56] dark:bg-[#00D4AA] dark:text-[#08261F] dark:hover:bg-[#2EE8C2]',
    bgSoft: 'bg-[#ECE9F7] dark:bg-[#271E47]',
    textAccent: 'text-[#1B1136] dark:text-[#2EE8C2]',
    borderSubtle: 'border-[#1B1136]/15 dark:border-[#2EE8C2]/25',
    ringFocus: 'focus-visible:ring-[#1B1136] dark:focus-visible:ring-[#2EE8C2]',
    barColor: 'bg-[#1B1136] dark:bg-[#2EE8C2]',
  },
  cobalt: {
    label: 'Menta Elétrica',
    hex: '#00B894',
    bgSolid: 'bg-[#00B894] text-[#06241D] hover:bg-[#00A383]',
    bgSoft: 'bg-[#E2FBF4] dark:bg-[#0D382E]',
    textAccent: 'text-[#047857] dark:text-[#2EE8C2]',
    borderSubtle: 'border-[#00B894]/25',
    ringFocus: 'focus-visible:ring-[#00B894]',
    barColor: 'bg-[#00D4AA]',
  },
  coral: {
    label: 'Tangerina',
    hex: '#FF5C35',
    bgSolid: 'bg-[#FF5C35] text-white hover:bg-[#E64924]',
    bgSoft: 'bg-[#FFF0EB] dark:bg-[#3A1914]',
    textAccent: 'text-[#C23013] dark:text-[#FF8566]',
    borderSubtle: 'border-[#FF5C35]/25',
    ringFocus: 'focus-visible:ring-[#FF5C35]',
    barColor: 'bg-[#FF5C35]',
  },
  pink: {
    label: 'Chiclete Pop',
    hex: '#EC2B7E',
    bgSolid: 'bg-[#EC2B7E] text-white hover:bg-[#C91D67]',
    bgSoft: 'bg-[#FDEBF3] dark:bg-[#3D142B]',
    textAccent: 'text-[#BE185D] dark:text-[#FF69AA]',
    borderSubtle: 'border-[#EC2B7E]/25',
    ringFocus: 'focus-visible:ring-[#EC2B7E]',
    barColor: 'bg-[#EC2B7E]',
  },
  violet: {
    label: 'Uva Pop',
    hex: '#7C3AED',
    bgSolid: 'bg-[#7C3AED] text-white hover:bg-[#6D28D9]',
    bgSoft: 'bg-[#F1EBFF] dark:bg-[#2A1B4E]',
    textAccent: 'text-[#6D28D9] dark:text-[#B794F4]',
    borderSubtle: 'border-[#7C3AED]/25',
    ringFocus: 'focus-visible:ring-[#7C3AED]',
    barColor: 'bg-[#7C3AED]',
  },
  lime: {
    label: 'Lima Ácida',
    hex: '#D4F842',
    bgSolid: 'bg-[#D4F842] text-[#182400] hover:bg-[#C3EB2B]',
    bgSoft: 'bg-[#F4FCE0] dark:bg-[#232D0D]',
    textAccent: 'text-[#3F6212] dark:text-[#D4F842]',
    borderSubtle: 'border-[#65A30D]/25 dark:border-[#D4F842]/30',
    ringFocus: 'focus-visible:ring-[#65A30D]',
    barColor: 'bg-[#A3E635]',
  },
};

export function normalizeAccent(value: unknown): AccentColor {
  if (
    value === 'pink' ||
    value === 'cobalt' ||
    value === 'coral' ||
    value === 'violet' ||
    value === 'lime'
  ) {
    return value;
  }
  return 'navy';
}
