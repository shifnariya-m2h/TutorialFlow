import { NavLink, Outlet, useLocation } from "react-router-dom";

export function Layout() {
  const { pathname } = useLocation();
  const inTutorials = ["/tutorials", "/record/", "/tutorial/"].some((prefix) => pathname.startsWith(prefix));

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="TutorialFlow home">
          <span className="brand-mark" aria-hidden="true">
            TF
          </span>
          <span>
            <strong>TutorialFlow</strong>
            <small>Narrated tutorials from a recording</small>
          </span>
        </NavLink>
        <nav aria-label="Main">
          <NavLink to="/tutorials" className={inTutorials ? "active" : ""} aria-current={inTutorials ? "page" : undefined}>
            Tutorials
          </NavLink>
          <NavLink to="/how-it-works">How it works</NavLink>
          <NavLink to="/settings">Settings</NavLink>
        </nav>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
