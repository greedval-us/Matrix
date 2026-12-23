export interface NavigationEntry {
  label: string;
  category: string;
}

// Keep the search independent of Vue and retain the display order for equal matches.
export class NavigationIndex<T extends NavigationEntry> {
  private readonly entries: { item: T; label: string; text: string }[];

  constructor(items: readonly T[]) {
    this.entries = items.map(item => {
      const label = item.label.toLowerCase();
      return { item, label, text: label + ' ' + item.category.toLowerCase() };
    });
  }

  find(query: string): T[] {
    const phrase = query.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!phrase) return this.entries.map(entry => entry.item);
    const terms = phrase.split(' ');
    const first: T[] = [];
    const rest: T[] = [];
    for (const { item, label, text } of this.entries) {
      if (!terms.every(term => text.includes(term))) continue;
      if (label.startsWith(phrase)) first.push(item);
      else rest.push(item);
    }
    return first.concat(rest);
  }
}
