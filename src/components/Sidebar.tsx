// Desktop navigation: a left sidebar (an icon rail on mid-size screens). Phones keep the top bar and
// the bottom tabs (App.tsx). The highlight slides between items instead of jumping.
// Styles: src/styles/core.css ("sidebar").
import { useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Icon, type IconName } from "./Icon";
import { PloChip } from "./PloChip";
import { UserMenu } from "./UserMenu";
import { APP_DOWNLOAD, IS_IOS, onAppLink } from "../lib/androidApp";

export interface NavItem {
  to: string;
  label: string;
  /** label in the phone bottom bar */
  short: string;
  icon: IconName;
  /** extra path prefixes that light this item up (the learning pages all belong to Learn) */
  also?: string[];
}

export function isActive(item: NavItem, path: string) {
  if (item.to === "/") return path === "/";
  return [item.to, ...(item.also ?? [])].some((p) => path === p || path.startsWith(p + "/"));
}

export function Sidebar({ items }: { items: NavItem[] }) {
  const { pathname } = useLocation();
  const { profile } = useAuth();
  const listRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);
  const activeIndex = items.findIndex((n) => isActive(n, pathname));

  // the sliding highlight follows the current page
  useLayoutEffect(() => {
    const list = listRef.current;
    const el = list?.querySelectorAll<HTMLElement>(".side-link")[activeIndex];
    if (!list || !el) return setPill(null);
    const place = () => setPill({ top: el.offsetTop, height: el.offsetHeight });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(list);
    return () => ro.disconnect();
  }, [activeIndex]);

  return (
    <aside className="sidebar" aria-label="Main">
      <Link to="/" className="side-logo" aria-label="PeakChess home">
        <span className="side-logo-mark">
          <Icon name="coach" size={30} />
        </span>
        <span className="side-logo-text">PeakChess</span>
      </Link>

      <nav className="side-nav" ref={listRef}>
        {pill && <span className="side-glide" style={{ transform: `translateY(${pill.top}px)`, height: pill.height }} aria-hidden />}
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} className={`side-link ${isActive(n, pathname) ? "active" : ""}`} title={n.label} end={n.to === "/"}>
            <Icon name={n.icon} size={21} />
            <span className="side-label">{n.label}</span>
          </NavLink>
        ))}
        {/* after the pages (the sliding highlight counts .side-link from the top, so this stays last) */}
        {!IS_IOS && (
          <a href={APP_DOWNLOAD} className="side-link side-app" title="Get the Android app" onClick={onAppLink}>
            <Icon name="download" size={21} />
            <span className="side-label">Android app</span>
          </a>
        )}
      </nav>

      <div className="side-foot">
        {profile && (
          <Link to="/profile" className="side-plo" title={`Your PLO is ${Math.round(profile.plo)}`}>
            <PloChip plo={profile.plo} size="small" />
          </Link>
        )}
        <UserMenu placement="up" />
      </div>
    </aside>
  );
}
