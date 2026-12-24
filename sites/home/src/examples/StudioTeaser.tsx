import { useEffect, useState } from "react";

/* Studio teaser (Figma 1425:38896) — the paywall of every detail playground
   panel, in two parts. StudioPitch heads the panel, above the controls: the
   offer and a Get access pill wearing the Tune-in-Studio rim wash.
   StudioTeaser foots it: a locked replica of the library's real Studio
   controls at 20% opacity, fading into the panel surface. The replica is
   presentation only: static markup, aria-hidden, pointer-events off. */

/* Someone who already pays does not need selling to: for them the pill
   opens the Studio instead. pro-client.js resolves /me after the page has
   mounted and fires "pro:me" on every change, so the button reads the
   state at mount and again whenever it moves. */
export function useEntitled() {
  const [entitled, setEntitled] = useState(false);
  useEffect(() => {
    const read = () => {
      const s = window.LibrariesPro?.state;
      setEntitled(!!(s && s.authenticated && s.pro));
    };
    read();
    document.addEventListener("pro:me", read);
    return () => document.removeEventListener("pro:me", read);
  }, []);
  return entitled;
}

export type TeaserRow =
  | { kind: "tabs"; label: string; options: string[] }
  | { kind: "slider"; label: string; value: string; fill: number }
  /** The Studio's colour picker row: a run of swatches, the first selected. */
  | { kind: "swatches"; label: string; colors: string[] };

/** The offer, first in the options panel. */
export function StudioPitch() {
  const entitled = useEntitled();
  return (
    <div className="pg-teaser-cta">
      <div className="pg-teaser-copy">
        <p className="pg-teaser-title">Tune In Studio</p>
        <p className="pg-teaser-sub">
          Customize it to perfection in Studio with 20+ customization
          options and AI agent assistance.
        </p>
      </div>
      <a className="t-pro-btn detail-studio pg-teaser-btn" href={entitled ? "/studio/app.html" : "/pro.html"}>
        <span className="t-pro-btn-label">{entitled ? "Open Studio" : "Get access"}</span>
      </a>
    </div>
  );
}

/** The locked rows, last in the options panel. */
export function StudioTeaser({ rows }: { rows: TeaserRow[] }) {
  return (
    <div className="pg-teaser" aria-hidden="true">
      <div className="pg-teaser-locked">
        {rows.map((row) => (
          <div className="pg-teaser-group" key={row.label}>
            <div className="pg-field">
              <span className="pg-label">{row.label}</span>
              {row.kind === "tabs" ? (
                <div className="pg-tabs">
                  {row.options.map((o, i) => (
                    <div className="pg-tab" data-active={i === 0 ? "true" : "false"} key={o}>
                      {o}
                    </div>
                  ))}
                </div>
              ) : row.kind === "swatches" ? (
                <div className="pg-swatches">
                  {row.colors.map((c, i) => (
                    <div className="pg-swatch" data-active={i === 0 ? "true" : "false"} style={{ background: c }} key={c} />
                  ))}
                </div>
              ) : (
                <div className="pg-vslider">
                  <div className="pg-vslider-fill" style={{ width: `${row.fill}%` }} />
                  <span className="pg-vslider-label">{row.label}</span>
                  <span className="pg-vslider-value">{row.value}</span>
                </div>
              )}
            </div>
            <div className="pg-teaser-sep" />
          </div>
        ))}
      </div>

      <div className="pg-teaser-scrim" />
    </div>
  );
}
