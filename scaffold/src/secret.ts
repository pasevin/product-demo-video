import { inspect } from 'node:util';

export const MASK = '••••';

/** A credential held in memory only. Every string form of it is the mask. */
export class Secret {
  readonly #value: string;

  constructor(value: string, what: string) {
    if (value.trim().length === 0) throw new Error(`the ${what} is empty`);
    this.#value = value.trim();
  }

  /** The value, for a request header and nothing else. */
  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return MASK;
  }

  toJSON(): string {
    return MASK;
  }

  [inspect.custom](): string {
    return MASK;
  }
}

/**
 * The last check before text leaves the process (a page, a file, a log).
 * A held credential in it is a defect, so `clean` throws instead of masking.
 */
export class SecretGuard {
  readonly #secrets: Secret[] = [];

  hold(secret: Secret): void {
    if (!this.#secrets.includes(secret)) this.#secrets.push(secret);
  }

  clean(text: string, where: string): string {
    for (const secret of this.#secrets) {
      if (text.includes(secret.reveal())) throw new Error(`refusing to write a credential to ${where}`);
    }
    return text;
  }

  /** For text the script did not write itself, such as an error body: masks instead of throwing. */
  mask(text: string): string {
    let masked = text;
    for (const secret of this.#secrets) masked = masked.split(secret.reveal()).join(MASK);
    return masked;
  }
}
