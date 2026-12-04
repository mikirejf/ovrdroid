interface Waiter {
  at: number;
  done: PromiseWithResolvers<null>;
}

export class Milestone {
  private count = 0;
  private readonly waiting: Waiter[] = [];

  reach(): void {
    this.count += 1;
    for (const waiter of this.waiting.filter(({ at }) => at <= this.count)) {
      waiter.done.resolve(null);
    }
  }

  async until(at: number): Promise<void> {
    if (this.count >= at) {
      return;
    }
    const waiter = { at, done: Promise.withResolvers<null>() };
    this.waiting.push(waiter);
    await waiter.done.promise;
  }
}
