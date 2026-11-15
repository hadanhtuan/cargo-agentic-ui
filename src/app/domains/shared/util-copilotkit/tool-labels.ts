import { Injectable } from '@angular/core';

export type ToolArgs = Record<string, unknown>;

export type ToolLabel = (args: ToolArgs, done: boolean) => string;

function humanize(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

@Injectable({ providedIn: 'root' })
export class ToolLabels {
  private readonly labels = new Map<string, ToolLabel>();

  register(labels: Readonly<Record<string, ToolLabel>>): void {
    for (const [name, label] of Object.entries(labels)) {
      this.labels.set(name, label);
    }
  }

  describe(name: string, args: ToolArgs, done: boolean): string {
    const label = this.labels.get(name);
    return label ? label(args, done) : humanize(name);
  }
}
