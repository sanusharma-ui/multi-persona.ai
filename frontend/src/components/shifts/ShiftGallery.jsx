import { useEffect, useRef, useState } from "react";
import { SHIFT_DETAILS, SUGGESTION_CHIPS } from "../../data/shifts";
import { ShiftAvatar } from "../common/BrandMarks";

export default function ShiftGallery({ shifts, selectedShift, avatars, onSelect, onClose, preferences, onPreferences }) {
  const [filter, setFilter] = useState(preferences.category || "All");
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState(null);
  const panel = useRef(null);
  const favorites = preferences.favorites || [];
  const categories = ["All", "Favorites", ...new Set(shifts.map((shift) => SHIFT_DETAILS[shift.key]?.category || "More"))];
  const visibleShifts = shifts.filter((shift) => {
    const details = SHIFT_DETAILS[shift.key] || {};
    return (filter === "All" || (filter === "Favorites" ? favorites.includes(shift.key) : details.category === filter))
      && `${shift.label} ${details.vibe} ${(SUGGESTION_CHIPS[shift.key] || []).join(" ")}`.toLowerCase().includes(search.trim().toLowerCase());
  });
  const toggleFavorite = (key) => onPreferences({ favorites: favorites.includes(key) ? favorites.filter((id) => id !== key) : [...favorites, key] });
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.querySelector("button")?.focus();
    const keydown = (event) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      const nodes = panel.current?.querySelectorAll("button, input, select");
      if (!nodes?.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [onClose]);

  return (
    <div className="shift-gallery-backdrop" role="presentation" onMouseDown={onClose}>
      <section ref={panel} className="shift-gallery" role="dialog" aria-modal="true" aria-labelledby="gallery-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="gallery-heading">
          <div>
            <span className="eyebrow">CHOOSE YOUR SHIFT</span>
            <h2 id="gallery-title">Meet the Shifts</h2>
            <p>Pick a specialized AI companion for wellness, learning, work, or everyday life.</p>
          </div>
          <button className="gallery-close" onClick={onClose} aria-label="Close Shift gallery">×</button>
        </div>
        <input className="gallery-search" aria-label="Search companions" placeholder="Search by name or what you need help with" value={search} onChange={(event) => setSearch(event.target.value)} />
        <label className="gallery-preference">Preferred category
          <select value={preferences.category || "All"} onChange={(event) => { onPreferences({ category: event.target.value }); setFilter(event.target.value); }}>
            {categories.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <div className="gallery-filters" aria-label="Filter Shifts">
          {categories.map((category) => (
            <button key={category} aria-pressed={filter === category} className={filter === category ? "active" : ""} onClick={() => setFilter(category)}>
              {category}
            </button>
          ))}
        </div>
        {profile && <section className="companion-profile" aria-label="Companion profile">
          <h3>{profile.label}</h3>
          <p>{SHIFT_DETAILS[profile.key]?.vibe}</p>
          <strong>Things we can work on</strong>
          <ul>{(SUGGESTION_CHIPS[profile.key] || []).map((idea) => <li key={idea}>{idea}</li>)}</ul>
          <p>Try asking: {SHIFT_DETAILS[profile.key]?.prompt}</p>
          <button onClick={() => { onSelect(profile.key); onClose(); }}>Chat with {profile.label.split(" (")[0]}</button>
          <button onClick={() => setProfile(null)}>Close profile</button>
        </section>}
        {!visibleShifts.length && <p role="status">No companions found. Try another search or category.</p>}
        <div className="shift-grid">
          {visibleShifts.map((shift) => {
            const details = SHIFT_DETAILS[shift.key] || { category: "More", vibe: "A different point of view", icon: "✦" };
            const isSelected = shift.key === selectedShift;
            return (
              <article key={shift.key} className="companion-card">
              <button
                className={`shift-card persona-${shift.key} ${isSelected ? "selected" : ""}`}
                onClick={() => { onSelect(shift.key); onClose(); }}
              >
                <span className="shift-card-icon">
                  <ShiftAvatar personaKey={shift.key} fallbackEmoji={avatars[shift.key] || details.icon} size="md" />
                </span>
                <span className="shift-card-copy">
                  <strong>{shift.label}</strong>
                  <small>{details.vibe}</small>
                </span>
                {isSelected && <span className="selected-mark">✓</span>}
              </button>
              <div className="companion-actions">
                <button aria-pressed={favorites.includes(shift.key)} aria-label={`Favorite ${shift.label}`} onClick={() => toggleFavorite(shift.key)}>{favorites.includes(shift.key) ? "Favorited" : "Favorite"}</button>
                <button onClick={() => setProfile(shift)}>View profile</button>
              </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
