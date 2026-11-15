import { Pipe, type PipeTransform } from '@angular/core';

function toUtcNoon(isoDate: string): Date {
  return new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
}

function isIsoDate(value: string | null | undefined): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}/.test(value);
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isIsoDate(isoDate)) {
    return isoDate ?? '';
  }
  return toUtcNoon(isoDate).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDay(isoDate: string | null | undefined): string {
  if (!isIsoDate(isoDate)) {
    return isoDate ?? '';
  }
  return toUtcNoon(isoDate).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatEuro(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '';
  }
  return `€${Math.round(value).toLocaleString('en-US')}`;
}

export function formatEuroK(value: number): string {
  return `€${(value / 1000).toFixed(1)}k`;
}

export function formatClock(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

@Pipe({ name: 'shortDate' })
export class ShortDatePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return formatShortDate(value);
  }
}

@Pipe({ name: 'day' })
export class DayPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return formatDay(value);
  }
}

@Pipe({ name: 'euro' })
export class EuroPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return formatEuro(value);
  }
}
