import { Film, History, LogIn, LogOut, Moon, Sun } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { useTheme } from "../theme/ThemeContext.jsx";

export default function SiteHeader({ onLogin }) {
  const { user, logout, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="site-header">
      <Link aria-label="MoodReel home" className="brand" to="/">
        <span className="brand-mark"><Film size={19} strokeWidth={2.2} /></span>
        <span>mood<span className="brand-accent">reel</span></span>
      </Link>

      <nav aria-label="Main navigation" className="header-nav">
        <NavLink className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`} to="/">
          Discover
        </NavLink>
        {user && (
          <NavLink className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`} to="/history">
            <History size={15} /> History
          </NavLink>
        )}
      </nav>

      <div className="header-actions">
        <button
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          className="icon-button theme-toggle"
          onClick={toggleTheme}
          type="button"
        >
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        {!loading && (
          user ? (
            <div className="user-menu">
              <span className="user-email">{user.email}</span>
              <button aria-label="Sign out" className="icon-button" onClick={logout} type="button">
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <button className="sign-in-button" onClick={onLogin} type="button">
              <LogIn size={15} /> Sign in
            </button>
          )
        )}
      </div>
    </header>
  );
}
