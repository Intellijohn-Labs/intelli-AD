import type { ReactNode } from "react";

/**
 * Agency / Partner panel only: the `agency-theme` class re-points the colour scales to Deep Navy #0A2472 + Golden Amber #FFBA08
 * (see app/globals.css). Nothing outside /agency/* is affected.
 */
export default function AgencyLayout({ children }: { children: ReactNode }) {
	return <div className="agency-theme">{children}</div>;
}
