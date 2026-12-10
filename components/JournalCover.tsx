import { useState } from 'react';
import WindowPrint from './WindowPrint';

type Props = {
  recent?: { title: string; id: string };
  onResume: (id: string) => void;
  onDaily: () => Promise<void>;
};

export default function JournalCover({ recent, onResume, onDaily }: Props) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());

  async function openToday() {
    setOpening(true);
    setError('');
    try { await onDaily(); }
    catch { setError("Couldn't open today's page. Please try again."); }
    finally { setOpening(false); }
  }

  return <section className="cover-scroll" aria-labelledby="cover-title">
    <div className="cover-page">
      <div className="cover-date">{date}</div>
      <WindowPrint />
      <h1 id="cover-title">Traveler’s Log</h1>
      <p className="cover-inscription">What do you want to remember from today?</p>
      <button className="cover-write" disabled={opening} onClick={openToday}>{opening ? 'Opening…' : 'Open today’s page'} <span aria-hidden="true">↗</span></button>
      {error && <p role="alert">{error}</p>}
      {recent && <button className="cover-resume" onClick={() => onResume(recent.id)}>
        <small>Pick up where you left off</small><strong>{recent.title || 'Untitled'}</strong><span aria-hidden="true">→</span>
      </button>}
    </div>
  </section>;
}
