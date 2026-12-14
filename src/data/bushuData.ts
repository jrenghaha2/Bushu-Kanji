import rawData from './bushuData.json';
import type { BushuItem, TierKey } from '../types/bushu';

export const BUSHU_ITEMS: BushuItem[] = rawData as BushuItem[];

export interface TierOption {
  key: TierKey;
  label: string;
  shortLabel: string;
}

export const TIER_OPTIONS: TierOption[] = [
  { key: 'ALL', label: 'Semua', shortLabel: 'Semua' },
  { key: 'top10', label: 'Top 10', shortLabel: 'Top 10' },
  { key: 'r11', label: '11–25', shortLabel: '11–25' },
  { key: 'r26', label: '26–50', shortLabel: '26–50' },
  { key: 'r51', label: '51–100', shortLabel: '51–100' },
  { key: 'r101', label: '101–150', shortLabel: '101–150' },
  { key: 'r151', label: '151–214', shortLabel: '151–214' },
  { key: 'lain', label: 'Bushu Lain', shortLabel: 'Lain' },
];
