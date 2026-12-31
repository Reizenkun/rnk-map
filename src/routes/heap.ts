/** A list that gives the value with the smallest key first (a binary heap). */
export class MinHeap {
  readonly #keys: number[] = [];
  readonly #values: number[] = [];

  /** The smallest key, or infinity when the heap is empty. */
  get leastKey(): number {
    return this.#keys[0] ?? Infinity;
  }

  push(key: number, value: number): void {
    let place = this.#keys.length;
    // Move larger parents down until the place of the new entry is found.
    while (place > 0) {
      const parent = (place - 1) >> 1;
      if (this.#keys[parent] <= key) break;
      this.#move(parent, place);
      place = parent;
    }
    this.#keys[place] = key;
    this.#values[place] = value;
  }

  /** Takes the entry with the smallest key out and answers its value. */
  pop(): number | undefined {
    const least = this.#values[0];
    const key = this.#keys.pop();
    const value = this.#values.pop();
    if (key !== undefined && value !== undefined && this.#keys.length > 0) this.#sink(key, value);
    return least;
  }

  /** Puts an entry at the top and lets it sink to its place. */
  #sink(key: number, value: number): void {
    const count = this.#keys.length;
    let place = 0;
    for (;;) {
      let child = 2 * place + 1;
      if (child + 1 < count && this.#keys[child + 1] < this.#keys[child]) child += 1;
      if (child >= count || this.#keys[child] >= key) break;
      this.#move(child, place);
      place = child;
    }
    this.#keys[place] = key;
    this.#values[place] = value;
  }

  #move(from: number, to: number): void {
    this.#keys[to] = this.#keys[from];
    this.#values[to] = this.#values[from];
  }
}
