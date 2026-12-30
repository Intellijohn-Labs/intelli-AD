/** The partner colour theme (Deep Navy + Golden Amber) is the `agency-theme` class on <html>; see app/globals.css. */
export const AGENCY_THEME_CLASS = "agency-theme";
/** Remembers "last session was an approved partner" so the next page load paints navy from the first frame (no red flash). */
export const AGENCY_THEME_HINT = "intelliad.partner";
export const AGENCY_THEME_INIT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(AGENCY_THEME_HINT)})==="1")document.documentElement.classList.add(${JSON.stringify(AGENCY_THEME_CLASS)})}catch(_){}`;

/** Turns the theme on / off on <html> and updates the hint. */
export function applyAgencyTheme(on: boolean) {
	document.documentElement.classList.toggle(AGENCY_THEME_CLASS, on);
	try { if (on) localStorage.setItem(AGENCY_THEME_HINT, "1"); else localStorage.removeItem(AGENCY_THEME_HINT); } catch { /* storage blocked */ }
}
