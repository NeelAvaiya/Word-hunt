// Menu card: today's practice, the streak and the last seven days.
import { DAILY_GOAL_SECONDS, lastDays, streak, type Progress } from '../progress';
import { $, el } from './dom';

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function renderToday(p: Progress, now: Date): void {
  const days = lastDays(p, now, 7);
  const today = days[6].day;
  const share = Math.min(1, today.seconds / DAILY_GOAL_SECONDS);
  const run = streak(p, now);
  const weak = Object.keys(p.weak).length;
  $('#streak-count').textContent = String(run);
  $('#streak-label').textContent = run === 1 ? 'day in a row' : 'days in a row';
  $('#goal-fill').style.width = `${share * 100}%`;
  $('#goal').setAttribute('aria-label', `${minutes(today.seconds)} of ${minutes(DAILY_GOAL_SECONDS)} practised today`);
  $('#goal-text').textContent =
    share >= 1
      ? `Done for today! ${minutes(today.seconds)} practised, ${today.words} words.`
      : `${minutes(today.seconds)} of ${minutes(DAILY_GOAL_SECONDS)} today, ${today.words} words.`;
  $('#weak-count').textContent = weak ? String(weak) : '';

  const top = Math.max(DAILY_GOAL_SECONDS, ...days.map((d) => d.day.seconds));
  $('#week').replaceChildren(
    ...days.map(({ date, day }) => {
      const name = date.toLocaleDateString('en', { weekday: 'short' });
      const bar = el('span', { className: day.seconds >= DAILY_GOAL_SECONDS ? 'bar met' : 'bar' });
      bar.style.height = `${day.seconds ? Math.max(6, (day.seconds / top) * 100) : 0}%`;
      return el('div', { className: 'week-day', attrs: { title: `${name}: ${minutes(day.seconds)}, ${day.words} words` } }, [
        el('div', { className: 'track' }, [bar]),
        el('small', { text: name.slice(0, 2) }),
      ]);
    }),
  );
}
