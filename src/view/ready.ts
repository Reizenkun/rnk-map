/** The promise `ready` of a map, and the function that settles it. */
export class Ready {
  readonly promise: Promise<void>;
  settle: (error: Error | null) => void = () => undefined;

  constructor() {
    this.promise = new Promise((resolve, reject) => {
      this.settle = (error) => (error === null ? resolve() : reject(error));
    });
    // The error is on the map and in the console already. A page that does not wait for `ready` needs no second message.
    this.promise.catch(() => undefined);
  }
}
