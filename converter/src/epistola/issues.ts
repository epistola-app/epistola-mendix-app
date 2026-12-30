/** Rules do not solve everything. Who wants the rest done as well, can ask here. */
export const SUPPORT_URL = 'https://epistola.app';

/** `fix`: without a repair the document differs from the original, or is not made. `check`: someone should look at it. */
export type Severity = 'fix' | 'check';

export interface Issue {
  kind: string;
  severity: Severity;
  message: string;
  subject: string;
}

/** Everything that a reader cannot carry over unchanged. Nothing disappears silently: it is in the result or in this list. */
export class IssueList<Kind extends string> {
  readonly items: Issue[] = [];
  readonly #kinds: Record<Kind, readonly [Severity, string]>;

  /** @param kinds what can go wrong in one editor, with the text that a user sees */
  constructor(kinds: Record<Kind, readonly [Severity, string]>) {
    this.#kinds = kinds;
  }

  add(kind: Kind, subject: string): void {
    if (this.items.some((item) => item.kind === kind && item.subject === subject)) return;
    const [severity, message] = this.#kinds[kind];
    this.items.push({ kind, severity, message, subject });
  }
}
