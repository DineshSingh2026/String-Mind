const TRANSITIONS = {
  created: { pay: 'paid', cancel: 'cancelled' },
  paid: { ship: 'shipped', refund: 'refunded' },
  shipped: { deliver: 'delivered', return: 'returned' },
  delivered: { return: 'returned' },
  returned: { refund: 'refunded' },
  cancelled: {},
  refunded: {},
};

export class Order {
  constructor(id) {
    if (!id) throw new Error('order id required');
    this.id = id;
    this.state = 'created';
    this.history = [];
  }

  can(event) {
    return Object.hasOwn(TRANSITIONS[this.state], event);
  }

  apply(event) {
    if (!this.can(event)) throw new Error(`cannot ${event} when ${this.state}`);
    const from = this.state;
    this.state = TRANSITIONS[from][event];
    this.history.push({ from, event, to: this.state });
    return this;
  }

  isFinal() {
    return Object.keys(TRANSITIONS[this.state]).length === 0;
  }
}

export function replay(id, events) {
  return events.reduce((order, e) => order.apply(e), new Order(id));
}
