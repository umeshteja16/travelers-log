export default function Loading() {
  return (
    <div className="tl-app tl-loading-screen" aria-label="Loading library">
      <aside className="tl-rail tl-skeleton-rail">
        <div className="tl-rail-head">
          <div className="tl-skeleton-line" style={{ width: '60%', height: '22px' }} />
          <div className="tl-skeleton-line" style={{ width: '100%', height: '36px', borderRadius: '999px' }} />
          <div className="tl-skeleton-line" style={{ width: '100%', height: '36px', borderRadius: '999px' }} />
        </div>
        <div className="tl-list">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="tl-list-skeleton" />
          ))}
        </div>
      </aside>
      <main className="tl-main tl-skeleton-main">
        <div className="tl-topbar">
          <div className="tl-skeleton-line" style={{ width: '40%', height: '32px' }} />
          <div className="tl-skeleton-line" style={{ width: '180px', height: '32px', borderRadius: '999px' }} />
        </div>
        <div className="tl-workspace">
          <div className="tl-edit-pane" style={{ padding: '24px' }}>
            <div className="tl-skeleton-line" style={{ width: '75%', height: '28px', marginBottom: '16px' }} />
            <div className="tl-skeleton-line" style={{ width: '90%', height: '16px', marginBottom: '10px' }} />
            <div className="tl-skeleton-line" style={{ width: '85%', height: '16px', marginBottom: '10px' }} />
            <div className="tl-skeleton-line" style={{ width: '60%', height: '16px', marginBottom: '10px' }} />
          </div>
        </div>
      </main>
    </div>
  );
}
