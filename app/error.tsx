'use client';

import { IconAlertCircle } from '@/components/Icons';

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="tl-fatal">
      <div className="tl-fatal-card">
        <div className="tl-fatal-icon" aria-hidden="true">
          <IconAlertCircle size={28} />
        </div>
        <h1>Interruption Detected</h1>
        <p>{error.message || 'An unexpected state occurred while processing this journal session.'}</p>
        <button className="btn btn-primary" onClick={reset}>
          Resume Session
        </button>
      </div>
    </main>
  );
}
