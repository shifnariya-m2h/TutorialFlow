import { useState } from "react";
import { Link } from "react-router-dom";
import { useNewTutorial } from "../hooks/useNewTutorial";

const FEATURES = [
  {
    title: "Record any website",
    text: "Use the site as you normally would. TutorialFlow captures the page and your clicks, never what you type.",
  },
  {
    title: "Script written for you",
    text: "Each click becomes a step with a line of narration. Change any word before the video is made.",
  },
  {
    title: "Natural voice",
    text: "Six English voices, made on your computer. Change one line and only that line is recorded again.",
  },
  {
    title: "Smooth cursor and subtitles",
    text: "A clean cursor glides to every click, and each step gets its own subtitle.",
  },
];

const FLOW = ["Record", "Generate Script", "Edit", "Create Video"];

/** Picture of a finished tutorial: page, gliding cursor, step subtitle and the spoken line. */
function DemoFrame() {
  return (
    <div className="demo" aria-hidden="true">
      <div className="demo-bar">
        <span />
        <span />
        <span />
        <div className="demo-url">your-website.com/login</div>
      </div>
      <div className="demo-page">
        <div className="demo-card">
          <div className="demo-title" />
          <div className="demo-input" />
          <div className="demo-input" />
          <div className="demo-button">Sign in</div>
        </div>
        <svg className="demo-cursor" width="22" height="26" viewBox="0 0 22 26">
          <path d="M2 2 L2 21 L7 16.5 L10.5 24 L14 22.5 L10.5 15 L17 15 Z" fill="#fff" stroke="#15202e" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
        <div className="demo-subtitle">Step 2: Click Sign in</div>
      </div>
      <div className="demo-voice">
        <span className="demo-wave">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        “Next, click Sign in. The home page opens.”
      </div>
    </div>
  );
}

export function LandingPage() {
  const [error, setError] = useState<string | null>(null);
  const { start, creating } = useNewTutorial(setError);

  return (
    <section className="landing">
      <div className="landing-hero">
        <div>
          <p className="eyebrow">Tutorial videos without editing</p>
          <h1>Record a task once. Get a narrated tutorial video.</h1>
          <p className="lede">
            TutorialFlow watches you use any website, writes the script, then adds a natural voice, a smooth cursor and step
            subtitles. You get an MP4 ready to share.
          </p>
          {error ? (
            <p className="banner error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="controls">
            <button className="primary large" onClick={() => void start()} disabled={creating}>
              {creating ? "Creating…" : "Create a tutorial"}
            </button>
            <Link className="button large" to="/how-it-works">
              How it works
            </Link>
          </div>
          <p className="note small">Runs on your computer. No account needed.</p>
        </div>
        <DemoFrame />
      </div>

      <ul className="feature-grid">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="panel">
            <h2>{feature.title}</h2>
            <p>{feature.text}</p>
          </li>
        ))}
      </ul>

      <div className="panel landing-flow">
        <h2>Four steps</h2>
        <ol>
          {FLOW.map((step, i) => (
            <li key={step}>
              <span className="how-number">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <Link to="/how-it-works">Read the short guide</Link>
      </div>

      <div className="landing-cta">
        <h2>Ready to make your first tutorial?</h2>
        <div className="controls">
          <button className="primary large" onClick={() => void start()} disabled={creating}>
            Create a tutorial
          </button>
          <Link className="button large" to="/tutorials">
            See your tutorials
          </Link>
        </div>
      </div>
    </section>
  );
}
