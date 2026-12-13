import { useCallback, useEffect, useRef, useState } from "react";
import { SHIFT_DETAILS, SUGGESTION_CHIPS } from "../../data/shifts";
import { IconClose, IconSearch, IconStar, ShiftAvatar } from "../common/BrandMarks";

export default function ShiftGallery({ shifts, selectedShift, avatars, onSelect, onClose, preferences, onPreferences }) {
  const [filter, setFilter] = useState(preferences.category || "All");
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState(null);
  const [fadeState, setFadeState] = useState({ left: false, right: false });
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const filtersRef = useRef(null);

  const favorites = preferences.favorites || [];
  const categories = ["All", "Favorites", ...new Set(shifts.map((shift) => SHIFT_DETAILS[shift.key]?.category || "More"))];
  const visibleShifts = shifts.filter((shift) => {
    const details = SHIFT_DETAILS[shift.key] || {};
    const matchesCategory =
      filter === "All" || (filter === "Favorites" ? favorites.includes(shift.key) : details.category === filter);
    const query = search.trim().toLowerCase();
    if (!query) return matchesCategory;
    const haystack = `${shift.label} ${details.vibe || ""} ${(SUGGESTION_CHIPS[shift.key] || []).join(" ")}`.toLowerCase();
    return matchesCategory && haystack.includes(query);
  });

  const toggleFavorite = (key) =>
    onPreferences({ favorites: favorites.includes(key) ? favorites.filter((id) => id !== key) : [...favorites, key] });

  const updateFilterFades = useCallback(() => {
    const el = filtersRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setFadeState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // Open native modal dialog (top-layer, focus trap, Esc, inert page) + closedby fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();

    if ("closedBy" in HTMLDialogElement.prototype) return undefined;

    let pressedOutside = false;
    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    const handlePointerDown = (event) => {
      pressedOutside = isOutside(event);
    };
    const handlePointerUp = (event) => {
      if (pressedOutside && isOutside(event)) dialog.close();
    };
    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  useEffect(() => {
    const el = filtersRef.current;
    if (!el) return;
    updateFilterFades();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateFilterFades);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateFilterFades, categories.length]);

  const handleOpenProfile = (shift) => {
    setProfile(shift);
    bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectCategory = (category, event) => {
    setFilter(category);
    event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  };

  const isFavoritesEmpty = filter === "Favorites" && !visibleShifts.length && !search.trim();

  return (
    <dialog
      ref={dialogRef}
      className="shift-gallery-dialog"
      closedby="any"
      aria-labelledby="gallery-title"
      onClose={onClose}
    >
      <div className="gallery-drag-handle" aria-hidden="true" />

      <div className="gallery-sticky-top">
        <header className="gallery-heading">
          <div className="gallery-heading-copy">
            <h1 id="gallery-title">Choose a Shift</h1>
            <p className="gallery-subtitle">Pick a specialized companion for focus, calm, learning, or life.</p>
          </div>
          <button
            type="button"
            className="gallery-close"
            onClick={onClose}
            aria-label="Close Shift gallery"
          >
            <IconClose size={18} />
          </button>
        </header>

        <div className="gallery-search-wrap">
          <span className="gallery-search-icon" aria-hidden="true">
            <IconSearch size={16} />
          </span>
          <input
            className="gallery-search"
            type="text"
            aria-label="Search companions"
            placeholder="Search by name or need"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search.length > 0 && (
            <button
              type="button"
              className="gallery-search-clear"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <IconClose size={15} />
            </button>
          )}
        </div>

        <div className={`gallery-filters-wrap ${fadeState.left ? "fade-left" : ""} ${fadeState.right ? "fade-right" : ""}`}>
          <div
            ref={filtersRef}
            className="gallery-filters"
            role="group"
            aria-label="Filter Shifts"
            onScroll={updateFilterFades}
          >
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={filter === category}
                className={filter === category ? "active" : ""}
                onClick={(event) => handleSelectCategory(category, event)}
              >
                {category}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={bodyRef} className="shift-gallery-body">
        {profile && (
          <section className={`companion-profile persona-${profile.key}`} aria-label="Companion profile">
            <div className="companion-profile-head">
              <span className="shift-card-icon" aria-hidden="true">
                <ShiftAvatar
                  personaKey={profile.key}
                  fallbackEmoji={avatars[profile.key] || SHIFT_DETAILS[profile.key]?.icon}
                  size="md"
                />
              </span>
              <div className="companion-profile-title">
                <h2>{profile.label}</h2>
                <p>{SHIFT_DETAILS[profile.key]?.vibe}</p>
              </div>
            </div>
            <div className="companion-profile-section">
              <strong>Things we can work on</strong>
              <ul>
                {(SUGGESTION_CHIPS[profile.key] || []).map((idea) => (
                  <li key={idea}>{idea}</li>
                ))}
              </ul>
            </div>
            <p className="companion-profile-prompt">
              <span>Try asking:</span> {SHIFT_DETAILS[profile.key]?.prompt}
            </p>
            <div className="companion-profile-actions">
              <button
                type="button"
                className="companion-profile-primary"
                onClick={() => {
                  onSelect(profile.key);
                  onClose();
                }}
              >
                Chat with {profile.label.split(" (")[0]}
              </button>
              <button
                type="button"
                className="companion-profile-secondary"
                onClick={() => setProfile(null)}
              >
                Close profile
              </button>
            </div>
          </section>
        )}

        {!visibleShifts.length ? (
          <div className="gallery-empty-state" role="status">
            <span className="gallery-empty-icon" aria-hidden="true">
              {isFavoritesEmpty ? <IconStar size={22} /> : <IconSearch size={22} />}
            </span>
            <h2>{isFavoritesEmpty ? "No favorite Shifts yet" : "No Shifts found"}</h2>
            <p>
              {isFavoritesEmpty
                ? "Tap the star icon on any Shift to pin your favorites here."
                : "Try another name, topic, or clear your current filters."}
            </p>
            <button
              type="button"
              className="gallery-empty-action"
              onClick={() => {
                if (isFavoritesEmpty) {
                  setFilter("All");
                } else {
                  setSearch("");
                  setFilter("All");
                }
              }}
            >
              {isFavoritesEmpty ? "Browse all Shifts" : "Clear filters"}
            </button>
          </div>
        ) : (
          <div className="shift-grid">
            {visibleShifts.map((shift) => {
              const details = SHIFT_DETAILS[shift.key] || {
                category: "More",
                vibe: "A different point of view",
                icon: "✦",
              };
              const isSelected = shift.key === selectedShift;
              const isFav = favorites.includes(shift.key);

              return (
                <article
                  key={shift.key}
                  className={`companion-card persona-${shift.key} ${isSelected ? "is-selected" : ""}`}
                >
                  <div className="companion-card-main">
                    <button
                      type="button"
                      className={`shift-card persona-${shift.key} ${isSelected ? "selected" : ""}`}
                      onClick={() => {
                        onSelect(shift.key);
                        onClose();
                      }}
                    >
                      <span className="shift-card-icon" aria-hidden="true">
                        <ShiftAvatar
                          personaKey={shift.key}
                          fallbackEmoji={avatars[shift.key] || details.icon}
                          size="md"
                        />
                      </span>
                      <span className="shift-card-copy">
                        <span className="shift-card-title-row">
                          <strong>{shift.label}</strong>
                          {isSelected && (
                            <span className="selected-mark" aria-label="Active">
                              ✓
                            </span>
                          )}
                        </span>
                        <small>{details.vibe}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="companion-profile-link"
                      onClick={() => handleOpenProfile(shift)}
                    >
                      View profile
                    </button>
                  </div>

                  <button
                    type="button"
                    className={`companion-fav-btn ${isFav ? "is-favorited" : ""}`}
                    aria-pressed={isFav}
                    aria-label={`Favorite ${shift.label}`}
                    title={isFav ? "Remove from favorites" : "Add to favorites"}
                    onClick={() => toggleFavorite(shift.key)}
                  >
                    <IconStar size={19} filled={isFav} />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </dialog>
  );
}
