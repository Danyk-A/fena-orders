import type { OrderEvent } from '../../api/types';
import { time } from '../../lib/format';

/** The order's history, oldest first. A real sequence, so an ordered list. */
export function OrderTimeline({ events }: { events: OrderEvent[] }) {
  return (
    <section aria-labelledby="history-title">
      <h2 id="history-title">History</h2>
      <ol className="timeline">
        {events.map((e) => (
          <li key={`${e.createdAt}-${e.type}`}>
            <time dateTime={e.createdAt}>{time(e.createdAt)}</time>
            <span>{e.message}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
