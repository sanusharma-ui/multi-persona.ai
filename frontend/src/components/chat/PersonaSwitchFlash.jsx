import { PERSONA_BLURBS, fallbackPersonaList, personaAvatars } from "../../data/shifts";
import { ShiftAvatar } from "../common/BrandMarks";

export default function PersonaSwitchFlash({ flash, personaList }) {
  if (!flash?.key) return null;

  const key = flash.key;
  const fullLabel = personaList?.[key] || fallbackPersonaList[key] || "Shift";
  const displayName = fullLabel.split("(")[0].trim() || fullLabel;
  const avatar = personaAvatars[key] || "✦";
  const blurb = PERSONA_BLURBS[key] || "Active Shift";

  return (
    <div
      key={flash.id}
      className={`persona-switch-flash persona-${key}`}
      role="status"
      aria-live="polite"
      aria-label={`Switched to ${displayName}`}
    >
      <div className="switch-flash-orb" aria-hidden="true">
        <ShiftAvatar personaKey={key} fallbackEmoji={avatar} size="md" />
      </div>
      <div className="switch-flash-copy">
        <span className="switch-flash-eyebrow">SHIFTED TO</span>
        <strong className="switch-flash-name">{displayName}</strong>
        <small className="switch-flash-blurb">{blurb}</small>
      </div>
    </div>
  );
}
