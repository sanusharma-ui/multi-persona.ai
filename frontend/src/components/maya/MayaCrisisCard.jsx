import { INDIA_HELPLINES } from "../../data/mayaWellness";

export default function MayaCrisisCard({ helplines, onOpenBreathing }) {
  const list = Array.isArray(helplines) && helplines.length ? helplines : INDIA_HELPLINES;

  return (
    <aside className="maya-crisis-card" role="region" aria-label="Support and helpline resources">
      <div className="maya-crisis-head">
        <span className="maya-crisis-badge">Real Human Support · India</span>
        <h4>Aap akele nahi ho — please kisi real insaan ya professional se baat karein</h4>
        <p className="maya-crisis-note">
          Main AI hoon, licensed therapist nahi. Is waqt ek trained counselor ya trusted dost/family member se connect karna sabse zaroori hai.
        </p>
      </div>

      <div className="maya-helpline-grid">
        {list.map((item) => {
          const telTarget = String(item.number || "").replace(/[^+\d]/g, "");
          return (
            <div key={item.name} className="maya-helpline-item">
              <div className="maya-helpline-info">
                <strong>{item.name}</strong>
                <small>{item.hours}</small>
                {item.alt && <small className="maya-helpline-alt">Alt: {item.alt}</small>}
              </div>
              <a className="maya-helpline-call" href={`tel:${telTarget}`}>
                Call {item.number}
              </a>
            </div>
          );
        })}
      </div>

      {onOpenBreathing && (
        <div className="maya-crisis-footer">
          <button type="button" className="maya-soft-btn" onClick={onOpenBreathing}>
            🫁 1-Minute Box Breathing se saans normal karein
          </button>
        </div>
      )}
    </aside>
  );
}
