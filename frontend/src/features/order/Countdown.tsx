import { URGENT_COUNTDOWN_MS } from '../../constants';
import { useCountdown } from '../../hooks/useCountdown';
import { minutesSeconds } from '../../lib/format';

/** Time left to pay. Informative only: the server enforces the deadline. */
export function Countdown({ expiresAt, serverTime, onExpire }: { expiresAt: string; serverTime: string; onExpire: () => void }) {
  const left = useCountdown(expiresAt, serverTime, onExpire);
  const remaining = minutesSeconds(left);
  return (
    <p className="countdown" data-urgent={left < URGENT_COUNTDOWN_MS || undefined}>
      <span className="countdown__time" role="timer" aria-label={`${remaining} left to pay`}>
        {remaining}
      </span>
      <span>left to pay</span>
    </p>
  );
}
