export type BatchOutcome = 'success' | 'partial' | 'failed';

export interface BatchObserver {
  fileSaved(): void;
  itemFinished(outcome: BatchOutcome): void;
}

// An item can write several files, or finish without producing one.
export class BatchProgress implements BatchObserver {
  processed = 0;
  files = 0;
  failed = 0;
  partial = 0;
  stopped = false;
  interrupted = false;

  readonly total: number;

  constructor(total: number) {
    this.total = total;
  }

  fileSaved() { this.files++; }

  itemFinished(outcome: BatchOutcome) {
    this.processed++;
    if (outcome === 'failed') this.failed++;
    if (outcome === 'partial') this.partial++;
  }
}
